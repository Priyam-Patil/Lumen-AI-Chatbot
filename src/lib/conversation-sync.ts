import type { Conversation } from "./chat";

type ResponseLike = Pick<Response, "ok">;
type Sender = () => Promise<ResponseLike>;

/** Serializes writes per conversation and invalidates queued work across sessions. */
export class ConversationSyncQueue {
  private generation = 0;
  private readonly pending = new Map<string, Promise<void>>();
  private readonly pendingSignatures = new Map<string, string>();
  private readonly blocked = new Set<string>();
  private readonly saved = new Map<string, string>();

  reset() {
    this.generation += 1;
    this.pending.clear();
    this.pendingSignatures.clear();
    this.blocked.clear();
    this.saved.clear();
  }

  async save(conversation: Conversation, send: Sender) {
    if (conversation.temporary || !conversation.messages.length || this.blocked.has(conversation.id)) return;
    const generation = this.generation;
    const signature = JSON.stringify(conversation);
    if (this.saved.get(conversation.id) === signature) return;
    if (this.pendingSignatures.get(conversation.id) === signature) return this.pending.get(conversation.id);
    const previous = this.pending.get(conversation.id);
    const task = (previous || Promise.resolve()).catch(() => undefined).then(async () => {
      if (generation !== this.generation || this.blocked.has(conversation.id)) return;
      const response = await send();
      if (!response.ok) throw new Error("Conversation sync failed.");
      if (generation === this.generation && !this.blocked.has(conversation.id)) this.saved.set(conversation.id, signature);
    });
    this.pending.set(conversation.id, task);
    this.pendingSignatures.set(conversation.id, signature);
    try { await task; } finally {
      if (this.pending.get(conversation.id) === task) {
        this.pending.delete(conversation.id);
        this.pendingSignatures.delete(conversation.id);
      }
    }
  }

  async remove(id: string, send: Sender) {
    this.blocked.add(id);
    const generation = this.generation;
    try {
      await this.pending.get(id)?.catch(() => undefined);
      if (generation !== this.generation) return false;
      const response = await send();
      if (!response.ok) throw new Error("Conversation deletion failed.");
      this.saved.delete(id);
      return true;
    } catch (error) {
      if (generation === this.generation) this.blocked.delete(id);
      throw error;
    }
  }
}
