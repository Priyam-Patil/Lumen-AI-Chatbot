import { describe, expect, it } from "vitest";
import { readConversations, titleFrom } from "./chat";
describe("conversation helpers",()=>{it("creates concise titles",()=>expect(titleFrom("  Explain the moon phases  ")).toBe("Explain the moon phases"));it("truncates long titles",()=>expect(titleFrom("a".repeat(40))).toHaveLength(37));it("safely restores valid storage",()=>expect(readConversations("[{\"id\":\"1\",\"title\":\"Hi\",\"messages\":[]}]" )).toHaveLength(1));it("recovers from malformed storage",()=>expect(readConversations("{" )).toEqual([]));});
