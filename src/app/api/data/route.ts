import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/auth";
import { serializeMessageContent } from "@/lib/message-storage";
import type { Message } from "@/lib/chat";
export const runtime = "nodejs";
export async function GET() {
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  const [conversations, bookmarks, settings] = await Promise.all([
    s
      .from("conversations")
      .select("id,title,pinned,updated_at,messages(id,role,content,created_at)")
      .order("updated_at", { ascending: false }),
    s
      .from("bookmarks")
      .select("id,kind,content,created_at")
      .order("created_at", { ascending: false }),
    s
      .from("user_settings")
      .select("theme,instructions")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  if (conversations.error || bookmarks.error || settings.error)
    return NextResponse.json(
      {
        error:
          "Account data is unavailable. Apply the Lumen database migration.",
      },
      { status: 503 },
    );
  return NextResponse.json({
    conversations: conversations.data,
    bookmarks: bookmarks.data,
    settings: settings.data,
  });
}
export async function PUT(request: Request) {
  if (!sameOrigin(request))
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  if (Number(request.headers.get("content-length") || 0) > 4_400_000)
    return NextResponse.json(
      { error: "Account update is too large." },
      { status: 413 },
    );
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (body.type === "settings") {
    if (
      !["light", "dark", "system"].includes(body.theme) ||
      typeof body.instructions !== "string" ||
      body.instructions.length > 2000
    )
      return NextResponse.json(
        { error: "Invalid preferences." },
        { status: 400 },
      );
    const { error } = await s.from("user_settings").upsert({
      user_id: user.id,
      theme: body.theme,
      instructions: body.instructions,
    });
    if (error)
      return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  if (body.type === "bookmark") {
    if (
      !["prompt", "response"].includes(body.kind) ||
      typeof body.content !== "string" ||
      body.content.length > 12000
    )
      return NextResponse.json({ error: "Invalid bookmark." }, { status: 400 });
    const { data, error } = await s
      .from("bookmarks")
      .insert({ user_id: user.id, kind: body.kind, content: body.content })
      .select("id,kind,content,created_at")
      .single();
    if (error)
      return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ bookmark: data });
  }
  if (body.type === "conversation") {
    const c = body.conversation;
    if (
      !c ||
      typeof c.id !== "string" ||
      c.id.length > 64 ||
      typeof c.title !== "string" ||
      c.title.length > 120 ||
      !Array.isArray(c.messages) ||
      c.messages.length > 60
    )
      return NextResponse.json(
        { error: "Invalid conversation." },
        { status: 400 },
      );
    if (
      c.messages.some((m: unknown) => {
        if (!m || typeof m !== "object") return true;
        const message = m as Record<string, unknown>;
        if (
          typeof message.id !== "string" ||
          !["user", "assistant"].includes(String(message.role)) ||
          typeof message.content !== "string" ||
          message.content.length > 12000
        )
          return true;
        if (
          message.attachments !== undefined &&
          (!Array.isArray(message.attachments) ||
            message.attachments.length > 3 ||
            message.attachments.some((file: unknown) => {
              if (!file || typeof file !== "object") return true;
              const attachment = file as Record<string, unknown>;
              return (
                typeof attachment.name !== "string" ||
                attachment.name.length > 160 ||
                typeof attachment.mimeType !== "string" ||
                !["image", "document"].includes(String(attachment.kind)) ||
                typeof attachment.size !== "number" ||
                attachment.size < 0 ||
                attachment.size > 2 * 1024 * 1024
              );
            }))
        )
          return true;
        if (message.attachmentContext !== undefined) {
          if (
            !Array.isArray(message.attachmentContext) ||
            message.attachmentContext.length > 3
          )
            return true;
          const text = message.attachmentContext.reduce(
            (total: number, file: unknown) => {
              if (!file || typeof file !== "object")
                return Number.MAX_SAFE_INTEGER;
              const context = file as Record<string, unknown>;
              if (
                typeof context.name !== "string" ||
                context.name.length > 160 ||
                typeof context.mimeType !== "string" ||
                typeof context.text !== "string" ||
                context.text.length > 14_000
              )
                return Number.MAX_SAFE_INTEGER;
              return total + context.text.length;
            },
            0,
          );
          if (text > 42000) return true;
        }
        return false;
      })
    )
      return NextResponse.json(
        { error: "Conversation contains an invalid or oversized message." },
        { status: 400 },
      );
    const { data, error } = await s
      .from("conversations")
      .upsert({
        id: c.id,
        user_id: user.id,
        title: c.title,
        pinned: Boolean(c.pinned),
        updated_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error || !data)
      return NextResponse.json(
        { error: error?.message || "Save failed." },
        { status: 400 },
      );
    const rows = c.messages.map(
      (m: {
        id: string;
        role: string;
        content: string;
        createdAt: number;
        attachments?: unknown;
        attachmentContext?: unknown;
      }) => ({
        id: m.id,
        conversation_id: data.id,
        user_id: user.id,
        role: m.role,
        content: serializeMessageContent(m as Message),
        created_at: new Date(m.createdAt || Date.now()).toISOString(),
      }),
    );
    if (rows.length) {
      const { error: messageError } = await s
        .from("messages")
        .upsert(rows, { onConflict: "id" });
      if (messageError)
        return NextResponse.json(
          { error: messageError.message },
          { status: 400 },
        );
      const ids = rows.map((m: { id: string }) => m.id);
      const existing = await s
        .from("messages")
        .select("id")
        .eq("conversation_id", data.id);
      const stale = (existing.data || [])
        .map((m: { id: string }) => m.id)
        .filter((id: string) => !ids.includes(id));
      if (stale.length)
        await s
          .from("messages")
          .delete()
          .eq("conversation_id", data.id)
          .in("id", stale);
    } else await s.from("messages").delete().eq("conversation_id", data.id);
    return NextResponse.json({ id: data.id });
  }
  return NextResponse.json(
    { error: "Unknown data operation." },
    { status: 400 },
  );
}
export async function DELETE(request: Request) {
  if (!sameOrigin(request))
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (body.type === "bookmark" && typeof body.id === "string") {
    const { error } = await s
      .from("bookmarks")
      .delete()
      .eq("id", body.id)
      .eq("user_id", user.id);
    if (error)
      return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  if (body.type === "conversation" && typeof body.id === "string") {
    const { error } = await s
      .from("conversations")
      .delete()
      .eq("id", body.id)
      .eq("user_id", user.id);
    if (error)
      return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json(
    { error: "Invalid delete request." },
    { status: 400 },
  );
}
