import { beforeEach, describe, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({ createClient: vi.fn(), sameOrigin: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: dependencies.createClient }));
vi.mock("@/lib/auth", () => ({ sameOrigin: dependencies.sameOrigin }));

import { POST } from "./route";

function request(body: unknown) {
  return new Request("http://localhost/api/session", {
    method: "POST",
    headers: { origin: "http://localhost", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("password recovery API", () => {
  const getUser = vi.fn();
  const updateUser = vi.fn();
  const signOut = vi.fn();
  const resetPasswordForEmail = vi.fn();

  beforeEach(() => {
    dependencies.sameOrigin.mockReset().mockReturnValue(true);
    getUser.mockReset();
    updateUser.mockReset();
    signOut.mockReset();
    resetPasswordForEmail.mockReset();
    dependencies.createClient.mockResolvedValue({ auth: { getUser, updateUser, signOut, resetPasswordForEmail } });
  });

  it("rejects mismatched passwords before updating the account", async () => {
    const response = await POST(request({ action: "reset", password: "long-password-123", confirmPassword: "different-123" }));
    expect(response.status).toBe(400);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("requires a valid recovery session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const response = await POST(request({ action: "reset", password: "long-password-123", confirmPassword: "long-password-123" }));
    expect(response.status).toBe(401);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("updates the password and signs out for a fresh login", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "user" } } });
    updateUser.mockResolvedValue({ error: null });
    signOut.mockResolvedValue({ error: null });
    const response = await POST(request({ action: "reset", password: "long-password-123", confirmPassword: "long-password-123" }));
    expect(response.status).toBe(200);
    expect(updateUser).toHaveBeenCalledWith({ password: "long-password-123" });
    expect(signOut).toHaveBeenCalled();
  });

  it("sends recovery links to the current callback origin", async () => {
    resetPasswordForEmail.mockResolvedValue({ error: null });
    const response = await POST(new Request("http://localhost:3004/api/session", {
      method: "POST",
      headers: { origin: "http://127.0.0.1:3004", host: "127.0.0.1:3004", "content-type": "application/json" },
      body: JSON.stringify({ action: "recover", email: "test@example.com" }),
    }));
    expect(response.status).toBe(200);
    expect(resetPasswordForEmail).toHaveBeenCalledWith("test@example.com", {
      redirectTo: "http://127.0.0.1:3004/auth/callback?flow=recovery",
    });
  });
});
