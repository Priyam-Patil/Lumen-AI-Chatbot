import { describe, expect, it } from "vitest";
import { modeGuidance, modes, readLibrary, searchLibrary, temporaryFiltered } from "./lumen";
describe("Lumen features",()=>{
  it("has guidance for every mode",()=>expect(modes.every(mode=>modeGuidance[mode].length>20)).toBe(true));
  it("recovers saved items and searches without case sensitivity",()=>{const items=readLibrary('[{"id":"1","kind":"prompt","text":"Learn algebra","createdAt":1},{"id":"2","kind":"response","text":"Write code","createdAt":2}]');expect(searchLibrary(items,"ALGEBRA")).toHaveLength(1);expect(readLibrary("broken")).toEqual([])});
  it("keeps temporary chats out of persisted history",()=>expect(temporaryFiltered([{id:1,temporary:true},{id:2,pinned:true}])).toEqual([{id:2,pinned:true}]));
});
