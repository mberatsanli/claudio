import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defaultConfigDir } from "../config/load";

function setEnabled(home: string, value: boolean): void {
  const dir = join(home, ".claude", "claudio");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "config.json");
  let raw: Record<string, unknown> = {};
  if (existsSync(path)) {
    try {
      raw = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      // overwrite if unreadable
    }
  }
  raw.enabled = value;
  writeFileSync(path, `${JSON.stringify(raw, null, 2)}\n`);
}

export function runMuteCommand(home = process.env.HOME ?? ""): number {
  if (!home) {
    console.error("mute: HOME not set");
    return 1;
  }
  setEnabled(home, false);
  console.log("claudio muted. Hooks will short-circuit; no audio until `claudio unmute`.");
  return 0;
}

export function runUnmuteCommand(home = process.env.HOME ?? ""): number {
  if (!home) {
    console.error("unmute: HOME not set");
    return 1;
  }
  setEnabled(home, true);
  console.log("claudio unmuted. Audio active.");
  return 0;
}

export function isEnabled(home = process.env.HOME ?? ""): boolean {
  const path = join(defaultConfigDir(home), "config.json");
  if (!existsSync(path)) return true;
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    return raw.enabled !== false;
  } catch {
    return true;
  }
}
