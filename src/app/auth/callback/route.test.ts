import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient }));

import { GET } from "./route";

describe("recovery callback", () => {
  const verifyOtp = vi.fn();
  const exchangeCodeForSession = vi.fn();

  beforeEach(() => {
    verifyOtp.mockReset();
    exchangeCodeForSession.mockReset();
    createClient.mockResolvedValue({ auth: { verifyOtp, exchangeCodeForSession } });
  });

  it("exchanges a recovery token hash and opens the reset form", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    const response = await GET(new Request("http://localhost/auth/callback?flow=recovery&type=recovery&token_hash=hash"));
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "hash", type: "recovery" });
    expect(response.headers.get("location")).toBe("http://localhost/reset-password?verified=1");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("opens an error page for expired or missing recovery tokens", async () => {
    verifyOtp.mockResolvedValue({ error: new Error("expired") });
    const expired = await GET(new Request("http://localhost/auth/callback?type=recovery&token_hash=old"));
    const missing = await GET(new Request("http://localhost/auth/callback?flow=recovery"));
    expect(expired.headers.get("location")).toBe("http://localhost/reset-password?error=invalid");
    expect(missing.headers.get("location")).toBe("http://localhost/reset-password?error=invalid");
  });

  it("keeps authorization-code recovery links working", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const response = await GET(new Request("http://localhost/auth/callback?flow=recovery&code=valid"));
    expect(exchangeCodeForSession).toHaveBeenCalledWith("valid");
    expect(response.headers.get("location")).toBe("http://localhost/reset-password?verified=1");
  });

  it("keeps the browser host when the framework request URL differs", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    const response = await GET(new Request("http://localhost:3004/auth/callback?type=recovery&token_hash=hash", {
      headers: { host: "127.0.0.1:3004" },
    }));
    expect(response.headers.get("location")).toBe("http://127.0.0.1:3004/reset-password?verified=1");
  });
});
