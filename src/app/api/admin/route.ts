import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sameOrigin } from "@/lib/auth";

export const runtime = "nodejs";

async function adminOnly() {
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  const { data: profile, error } = await session.from("profiles").select("role,suspended").eq("id", user.id).maybeSingle();
  if (error || profile?.role !== "admin" || profile.suspended) return { error: NextResponse.json({ error: "Admin access required." }, { status: 403 }) };
  return { userId: user.id, admin: createAdminClient() };
}

export async function GET() {
  const auth = await adminOnly();
  if ("error" in auth) return auth.error;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [{ data: users, error: usersError }, { data: global, error: globalError }, { data: limits, error: limitsError }] = await Promise.all([
    auth.admin.from("profiles").select("id,email,role,suspended,created_at").order("created_at", { ascending: false }).limit(500),
    auth.admin.from("usage_limits").select("daily_limit").eq("scope", "application").maybeSingle(),
    auth.admin.from("user_usage_limits").select("user_id,daily_limit"),
  ]);
  if (usersError || globalError || limitsError) return NextResponse.json({ error: "Admin metrics are unavailable. Confirm the usage limits migration is applied." }, { status: 503 });
  const events: Array<{user_id:string;created_at:string}> = [];
  for (let offset = 0; offset < 100000; offset += 1000) {
    const { data, error } = await auth.admin.from("usage_events").select("user_id,created_at").gte("created_at", since).order("created_at", { ascending: false }).range(offset, offset + 999);
    if (error) return NextResponse.json({ error: "Admin usage metrics are unavailable." }, { status: 503 });
    events.push(...(data || []));
    if ((data?.length || 0) < 1000) break;
  }
  const countByUser = new Map<string, number>();
  for (const event of events || []) countByUser.set(event.user_id, (countByUser.get(event.user_id) || 0) + 1);
  const limitsByUser = new Map((limits || []).map((limit) => [limit.user_id, limit.daily_limit]));
  return NextResponse.json({
    users: (users || []).map((user) => ({ ...user, requestsLast24Hours: countByUser.get(user.id) || 0, dailyLimit: limitsByUser.get(user.id) || 100 })),
    usageLast24Hours: events?.length ?? 0,
    globalLimit: global?.daily_limit ?? 1000,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const auth = await adminOnly();
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const data = body as { action?: unknown; userId?: unknown; suspended?: unknown; dailyLimit?: unknown; scope?: unknown };

  if (data.action === "suspend") {
    if (typeof data.userId !== "string" || typeof data.suspended !== "boolean") return NextResponse.json({ error: "Invalid account update." }, { status: 400 });
    if (data.userId === auth.userId) return NextResponse.json({ error: "You cannot suspend your own admin account." }, { status: 400 });
    const { data: target, error: targetError } = await auth.admin.from("profiles").select("role").eq("id", data.userId).maybeSingle();
    if (targetError || !target || target.role === "admin") return NextResponse.json({ error: "Only regular user accounts can be suspended here." }, { status: 403 });
    const { error } = await auth.admin.from("profiles").update({ suspended: data.suspended }).eq("id", data.userId).eq("role", "user");
    return error ? NextResponse.json({ error: "Could not update account." }, { status: 400 }) : NextResponse.json({ ok: true });
  }

  if (data.action === "quota") {
    if (!Number.isSafeInteger(data.dailyLimit) || (data.dailyLimit as number) < 1 || (data.dailyLimit as number) > 100000) return NextResponse.json({ error: "Daily limit must be an integer from 1 to 100000." }, { status: 400 });
    const dailyLimit = data.dailyLimit as number;
    if (data.scope === "application") {
      const { error } = await auth.admin.from("usage_limits").upsert({ scope: "application", daily_limit: dailyLimit, updated_at: new Date().toISOString() }, { onConflict: "scope" });
      return error ? NextResponse.json({ error: "Could not update application quota." }, { status: 400 }) : NextResponse.json({ ok: true });
    }
    if (data.scope === "user" && typeof data.userId === "string") {
      const { data: target, error: targetError } = await auth.admin.from("profiles").select("id,role").eq("id", data.userId).maybeSingle();
      if (targetError || !target || target.role !== "user") return NextResponse.json({ error: "Per-user quotas can be assigned only to regular user accounts." }, { status: 400 });
      const { error } = await auth.admin.from("user_usage_limits").upsert({ user_id: data.userId, daily_limit: dailyLimit, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      return error ? NextResponse.json({ error: "Could not update account quota." }, { status: 400 }) : NextResponse.json({ ok: true });
    }
  }
  return NextResponse.json({ error: "Invalid admin action." }, { status: 400 });
}
