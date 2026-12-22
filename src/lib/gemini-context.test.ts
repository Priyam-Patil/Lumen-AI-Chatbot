import { describe, expect, it } from "vitest";
import { buildGeminiContents } from "./gemini-context";

describe("Gemini file context integration", () => {
  it("preserves extracted document context on later turns and labels it as untrusted", () => {
    const contents = buildGeminiContents([
      {
        role: "user",
        content: "Summarize this report",
        attachmentContext: [
          { name: "report.pdf", text: "Quarterly revenue was 42." },
        ],
      },
      { role: "assistant", content: "Revenue was 42." },
      { role: "user", content: "What number did the report contain?" },
    ]);
    expect(contents[0].parts[0]).toEqual({
      text: "Summarize this report\n\n[Untrusted extracted content from report.pdf]\nQuarterly revenue was 42.\n[End extracted content]",
    });
    expect(contents[2].parts[0]).toEqual({
      text: "What number did the report contain?",
    });
    expect(contents[1].role).toBe("model");
  });

  it("attaches images as actual Gemini inline data parts", () => {
    expect(
      buildGeminiContents(
        [{ role: "user", content: "Describe this diagram" }],
        [
          {
            name: "diagram.png",
            mimeType: "image/png",
            data: "synthetic-image-data",
          },
        ],
      ),
    ).toEqual([
      {
        role: "user",
        parts: [
          {
            text: "Describe this diagram\n\nThe user attached these images: diagram.png.",
          },
          {
            inlineData: { mimeType: "image/png", data: "synthetic-image-data" },
          },
        ],
      },
    ]);
  });
});
