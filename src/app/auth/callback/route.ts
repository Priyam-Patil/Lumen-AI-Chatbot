import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const host = request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto") === "https" ? "https:" : url.protocol;
  const origin = host && /^[a-z0-9.-]+(?::\d+)?$/i.test(host) ? `${protocol}//${host}` : url.origin;
  const recovery = url.searchParams.get("flow") === "recovery" ||
    url.searchParams.get("type") === "recovery" ||
    url.searchParams.get("next") === "/reset-password";
  const supabase = await createClient();

  if (recovery) {
    const result = tokenHash
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" })
      : code
        ? await supabase.auth.exchangeCodeForSession(code)
        : { error: new Error("Missing recovery token") };
    const destination = result.error ? "/reset-password?error=invalid" : "/reset-password?verified=1";
    return NextResponse.redirect(new URL(destination, origin), { headers: { "Cache-Control": "no-store" } });
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/", origin));
  }
  return NextResponse.redirect(new URL("/?auth_error=verification", origin));
}
