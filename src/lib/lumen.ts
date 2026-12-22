export const modes = ["Auto", "Quick", "Detailed", "Learn", "Code"] as const;
export type LumenMode = typeof modes[number];
export const modeGuidance: Record<LumenMode, string> = {
  Auto: "Adapt depth, format, and tone to the user's request.",
  Quick: "Answer directly and concisely. Include only essential context.",
  Detailed: "Give a thorough, structured answer with relevant nuance and examples.",
  Learn: "Teach step by step in plain language. Check assumptions and use examples.",
  Code: "Prioritize correct, maintainable code, clear explanations, edge cases, and formatting.",
};
export type LibraryItem = { id: string; kind: "response" | "prompt"; text: string; createdAt: number };
export function readLibrary(raw: string | null): LibraryItem[] {
  try { const parsed: unknown = JSON.parse(raw || "[]"); return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.id === "string" && typeof x.text === "string" && ["response","prompt"].includes(x.kind)) : []; } catch { return []; }
}
export function searchLibrary(items: LibraryItem[], query: string) { return items.filter(x => x.text.toLowerCase().includes(query.trim().toLowerCase())); }
export function temporaryFiltered<T extends { temporary?: boolean }>(items: T[]) { return items.filter(x => !x.temporary); }
