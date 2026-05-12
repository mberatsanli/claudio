export interface SpeakBlock {
  text: string;
  start: number;
  end: number;
}

const RE = /<speak>([\s\S]*?)<\/speak>/g;

export function extractSpeakBlocks(input: string): SpeakBlock[] {
  const out: SpeakBlock[] = [];
  for (const m of input.matchAll(RE)) {
    const text = (m[1] ?? "").trim();
    if (text.length === 0) continue;
    out.push({ text, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}
