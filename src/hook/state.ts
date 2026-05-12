import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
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

function pidFilePath(stateDir: string, sessionId: string): string {
  return join(stateDir, `${sessionId}.playback.pid`);
}

export function killPriorPlayback(stateDir: string, sessionId: string): void {
  const path = pidFilePath(stateDir, sessionId);
  if (!existsSync(path)) return;
  let pid = 0;
  try {
    pid = Number.parseInt(readFileSync(path, "utf8").trim(), 10);
  } catch {
    // ignore
  }
  if (pid > 0) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // process already gone
    }
  }
  try {
    unlinkSync(path);
  } catch {
    // ignore
  }
}

export function recordPlaybackPid(stateDir: string, sessionId: string, pid: number): void {
  try {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(pidFilePath(stateDir, sessionId), `${pid}\n`);
  } catch {
    // best-effort
  }
}

export function clearPlaybackPid(stateDir: string, sessionId: string): void {
  try {
    unlinkSync(pidFilePath(stateDir, sessionId));
  } catch {
    // ignore
  }
}
