import type {
  Message,
  MessageAttachmentContext,
  SavedAttachment,
} from "@/lib/chat";

const PREFIX = "\u001eLUMEN_MESSAGE_V1\u001e";

type StoredEnvelope = {
  version: 1;
  content: string;
  attachments: SavedAttachment[];
  attachmentContext: MessageAttachmentContext[];
};

export function serializeMessageContent(message: Message) {
  if (!message.attachments?.length && !message.attachmentContext?.length) {
    return message.content;
  }
  const envelope: StoredEnvelope = {
    version: 1,
    content: message.content,
    attachments: (message.attachments ?? []).map(
      ({ name, mimeType, size, kind }) => ({
        name,
        mimeType,
        size,
        kind,
      }),
    ),
    attachmentContext: (message.attachmentContext ?? []).map(
      ({ name, mimeType, text }) => ({
        name,
        mimeType,
        text,
      }),
    ),
  };
  return `${PREFIX}${JSON.stringify(envelope)}`;
}

export function deserializeMessageContent(value: string) {
  if (!value.startsWith(PREFIX)) return { content: value };
  try {
    const parsed = JSON.parse(
      value.slice(PREFIX.length),
    ) as Partial<StoredEnvelope>;
    if (parsed.version !== 1 || typeof parsed.content !== "string") {
      return { content: value };
    }
    return {
      content: parsed.content,
      attachments: Array.isArray(parsed.attachments) ? parsed.attachments : [],
      attachmentContext: Array.isArray(parsed.attachmentContext)
        ? parsed.attachmentContext
        : [],
    };
  } catch {
    return { content: value };
  }
}
