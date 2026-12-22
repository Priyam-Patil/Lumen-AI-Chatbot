import { describe, expect, it, vi } from "vitest";
import { ConversationSyncQueue } from "./conversation-sync";
import type { Conversation } from "./chat";

const conversation: Conversation = { id: "chat-1", title: "A chat", pinned: false, updatedAt: 1, messages: [{ id: "m1", role: "user", content: "hi", createdAt: 1 }] };

describe("ConversationSyncQueue", () => {
  it("avoids duplicate saves for the same snapshot", async () => {
    const queue = new ConversationSyncQueue();
    let finish!: (value: { ok: boolean }) => void;
    const send = vi.fn(() => new Promise<{ ok: boolean }>((resolve) => { finish = resolve; }));
    const first = queue.save(conversation, send);
    const duplicate = queue.save(conversation, send);
    await Promise.resolve();
    await Promise.resolve();
    finish({ ok: true });
    await Promise.all([first, duplicate]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("waits for an active save before deleting and blocks later saves", async () => {
    const queue = new ConversationSyncQueue();
    let finishSave!: (value: { ok: boolean }) => void;
    const save = queue.save(conversation, () => new Promise((resolve) => { finishSave = resolve; }));
    await Promise.resolve();
    await Promise.resolve();
    const deleted: string[] = [];
    const remove = queue.remove(conversation.id, async () => { deleted.push("delete"); return { ok: true }; });
    finishSave({ ok: true });
    await Promise.all([save, remove]);
    const laterSave = vi.fn(async () => ({ ok: true }));
    await queue.save(conversation, laterSave);
    expect(deleted).toEqual(["delete"]);
    expect(laterSave).not.toHaveBeenCalled();
  });

  it("invalidates queued writes after account switching", async () => {
    const queue = new ConversationSyncQueue();
    let finishSave!: (value: { ok: boolean }) => void;
    const first = queue.save(conversation, () => new Promise((resolve) => { finishSave = resolve; }));
    await Promise.resolve();
    await Promise.resolve();
    const secondSend = vi.fn(async () => ({ ok: true }));
    const second = queue.save({ ...conversation, updatedAt: 2 }, secondSend);
    queue.reset();
    finishSave({ ok: true });
    await Promise.all([first, second]);
    expect(secondSend).not.toHaveBeenCalled();
  });
});
