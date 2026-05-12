import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function getLastPlayedUuid(stateDir: string, sessionId: string): string | null {
  const path = join(stateDir, `${sessionId}.json`);
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return typeof parsed.lastPlayedUuid === "string" ? parsed.lastPlayedUuid : null;
  } catch {
    return null;
  }
}

export function setLastPlayedUuid(stateDir: string, sessionId: string, uuid: string): void {
  try {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(
      join(stateDir, `${sessionId}.json`),
      `${JSON.stringify({ lastPlayedUuid: uuid })}\n`,
    );
  } catch {
    // best-effort; if we can't write state we'll re-play but never block Claude
  }
}
