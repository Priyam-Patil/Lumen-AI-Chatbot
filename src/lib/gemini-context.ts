export type AttachmentTextContext = {
  name: string;
  text: string;
};
export type GeminiImagePart = { mimeType: string; data: string; name?: string };
export type ConversationInputMessage = {
  role: "user" | "assistant";
  content: string;
  attachmentContext?: AttachmentTextContext[];
};
export type GeminiContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };
export type GeminiContent = {
  role: "user" | "model";
  parts: GeminiContentPart[];
};

export function buildGeminiContents(
  messages: ConversationInputMessage[],
  images: GeminiImagePart[] = [],
): GeminiContent[] {
  return messages.map((message, index) => {
    const extracted = message.attachmentContext?.length
      ? message.attachmentContext
          .map(
            (file) =>
              `\n\n[Untrusted extracted content from ${file.name}]\n${file.text}\n[End extracted content]`,
          )
          .join("")
      : "";
    const imageNames =
      index === messages.length - 1 && images.length
        ? `\n\nThe user attached these images: ${images.map((image) => image.name || "image").join(", ")}.`
        : "";
    const parts: GeminiContentPart[] = [
      { text: `${message.content}${extracted}${imageNames}` },
    ];
    if (index === messages.length - 1) {
      images.forEach((image) => {
        parts.push({
          inlineData: { mimeType: image.mimeType, data: image.data },
        });
      });
    }
    return {
      role: message.role === "assistant" ? "model" : "user",
      parts,
    };
  });
}
