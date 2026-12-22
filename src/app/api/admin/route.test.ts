import { beforeEach, describe, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
  sameOrigin: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: dependencies.createClient,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: dependencies.createAdminClient,
}));
vi.mock("@/lib/auth", () => ({ sameOrigin: dependencies.sameOrigin }));

import { GET, PATCH } from "./route";

function request(body: unknown) {
  return new Request("http://localhost/api/admin", {
    method: "PATCH",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });
}

function session(user: { id: string } | null, profile: unknown) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: profile, error: null })),
  };
  return {
    auth: { getUser: vi.fn(async () => ({ data: { user }, error: null })) },
    from: vi.fn(() => query),
  };
}

describe("admin API authorization", () => {
  beforeEach(() => {
    dependencies.createClient.mockReset();
    dependencies.createAdminClient.mockReset();
    dependencies.sameOrigin.mockReset().mockReturnValue(true);
  });

  it("rejects unauthenticated dashboard reads", async () => {
    dependencies.createClient.mockResolvedValue(session(null, null));
    const response = await GET();
    if (!response) throw new Error("Admin read returned no response.");
    expect(response.status).toBe(401);
    expect(dependencies.createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects regular users before privileged admin access", async () => {
    dependencies.createClient.mockResolvedValue(
      session({ id: "regular-user" }, { role: "user", suspended: false }),
    );
    const response = await PATCH(
      request({ action: "suspend", userId: "other-user", suspended: true }),
    );
    if (!response) throw new Error("Admin update returned no response.");
    expect(response.status).toBe(403);
    expect(dependencies.createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects suspended administrators before privileged access", async () => {
    dependencies.createClient.mockResolvedValue(
      session({ id: "suspended-admin" }, { role: "admin", suspended: true }),
    );
    const response = await GET();
    if (!response) throw new Error("Admin read returned no response.");
    expect(response.status).toBe(403);
    expect(dependencies.createAdminClient).not.toHaveBeenCalled();
  });
});
