import { describe, expect, it } from "vitest";
import {
  deserializeMessageContent,
  serializeMessageContent,
} from "./message-storage";

describe("attachment message persistence", () => {
  it("stores extracted document context and metadata but never raw attachment data", () => {
    const message = {
      id: "message-a",
      role: "user" as const,
      content: "Summarize this file",
      createdAt: 100,
      attachments: [
        {
          name: "report.pdf",
          mimeType: "application/pdf",
          size: 1024,
          kind: "document" as const,
        },
      ],
      attachmentContext: [
        {
          name: "report.pdf",
          mimeType: "application/pdf",
          text: "Quarterly revenue was 42.",
        },
      ],
    };
    const stored = serializeMessageContent(message);
    expect(stored).not.toContain("data:");
    expect(stored).not.toContain("raw-base64-payload");
    expect(deserializeMessageContent(stored)).toEqual({
      content: message.content,
      attachments: message.attachments,
      attachmentContext: message.attachmentContext,
    });
  });

  it("preserves ordinary legacy message content without an envelope", () => {
    expect(
      serializeMessageContent({
        id: "1",
        role: "user",
        content: "Hello",
        createdAt: 1,
      }),
    ).toBe("Hello");
    expect(deserializeMessageContent("Hello")).toEqual({ content: "Hello" });
  });
});
