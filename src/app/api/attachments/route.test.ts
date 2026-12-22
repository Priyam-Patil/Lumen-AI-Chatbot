import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  authorized: vi.fn(),
  sameOrigin: vi.fn(),
}));

vi.mock("@/lib/auth", () => auth);

import { POST } from "./route";

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/attachments", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("attachment upload API", () => {
  beforeEach(() => {
    auth.authorized.mockReset().mockResolvedValue(true);
    auth.sameOrigin.mockReset().mockReturnValue(true);
  });

  it("requires a same-origin authenticated session", async () => {
    auth.sameOrigin.mockReturnValue(false);
    const crossOrigin = await POST(request({ attachments: [] }));
    expect(crossOrigin.status).toBe(403);

    auth.sameOrigin.mockReturnValue(true);
    auth.authorized.mockResolvedValue(false);
    const anonymous = await POST(request({ attachments: [] }));
    expect(anonymous.status).toBe(401);
  });

  it("extracts authenticated text while returning no uploaded bytes", async () => {
    const data = Buffer.from("Synthetic report text.").toString("base64");
    const response = await POST(
      request({
        attachments: [
          { name: "report.txt", mimeType: "text/plain", data },
        ],
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      attachments: [
        {
          name: "report.txt",
          mimeType: "text/plain",
          size: Buffer.from(data, "base64").length,
          kind: "document",
          text: "Synthetic report text.",
        },
      ],
    });
  });

  it("rejects requests beyond the server-side body limit", async () => {
    const response = await POST(
      request({}, { "content-length": "5000000" }),
    );
    expect(response.status).toBe(413);
  });
});
