import { existsSync, readFileSync } from "node:fs";

interface AssistantContent {
  type: string;
  text?: string;
}

interface TranscriptLine {
  type?: string;
  message?: {
    role?: string;
    content?: AssistantContent[] | string;
  };
}

export function readLastAssistantMessage(path: string): string | null {
  if (!existsSync(path)) return null;
  const raw = readFileSync(path, "utf8");
  const lines = raw.split("\n").filter((l) => l.length > 0);
  let last: string | null = null;
  for (const line of lines) {
    let parsed: TranscriptLine;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (parsed.type !== "assistant") continue;
    const content = parsed.message?.content;
    if (typeof content === "string") {
      last = content;
      continue;
    }
    if (Array.isArray(content)) {
      const text = content
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text ?? "")
        .join("");
      if (text.length > 0) last = text;
    }
  }
  return last;
}
