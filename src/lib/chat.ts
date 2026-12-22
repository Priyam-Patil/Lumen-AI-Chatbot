export type Role = "user" | "assistant";
export type SavedAttachment = {
  name: string;
  mimeType: string;
  size: number;
  kind: "image" | "document";
};
export type MessageAttachmentContext = {
  name: string;
  mimeType: string;
  text: string;
};
export type Message = {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  attachments?: SavedAttachment[];
  attachmentContext?: MessageAttachmentContext[];
};
export type Conversation = {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
  pinned?: boolean;
  temporary?: boolean;
};
export function titleFrom(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 36
    ? clean.slice(0, 36).trimEnd() + "…"
    : clean || "New conversation";
}
export function readConversations(raw: string | null): Conversation[] {
  if (!raw) return [];
  try {
    const val: unknown = JSON.parse(raw);
    return Array.isArray(val)
      ? (val.filter(
          (c) =>
            c &&
            typeof c.id === "string" &&
            typeof c.title === "string" &&
            Array.isArray(c.messages),
        ) as Conversation[])
      : [];
  } catch {
    return [];
  }
}
