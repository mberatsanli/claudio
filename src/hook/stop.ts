import type { Logger } from "../util/log";
import { sanitizeForSpeech } from "../util/sanitize";
import { extractSpeakBlocks } from "./parser";
import type { StopHookPayload } from "./payload";
import type { AssistantEntry } from "./transcript";

export interface PlayedHandle {
  file: string;
  done: Promise<number>;
  cleanup: () => Promise<void>;
}

export interface StopHookDeps {
  readTranscript: (path: string) => AssistantEntry | null | Promise<AssistantEntry | null>;
  synthesize: (text: string) => AsyncIterable<Uint8Array>;
  play: (stream: AsyncIterable<Uint8Array>) => Promise<PlayedHandle>;
  getLastPlayedUuid: (sessionId: string) => string | null;
  setLastPlayedUuid: (sessionId: string, uuid: string) => void;
  log: Logger;
  sleep?: (ms: number) => Promise<void>;
}

export interface RunStopHookOpts {
  payload: StopHookPayload;
  deps: StopHookDeps;
}

const TRANSCRIPT_RETRY_ATTEMPTS = 5;
const TRANSCRIPT_RETRY_DELAY_MS = 200;
const TRANSCRIPT_STABILITY_CHECKS = 3;
const TRANSCRIPT_STABILITY_DELAY_MS = 150;

function isFreshEntry(entry: AssistantEntry | null, lastSpoken: string | null): boolean {
  return entry !== null && entry.uuid !== lastSpoken;
}

export async function runStopHook({ payload, deps }: RunStopHookOpts): Promise<number> {
  const sleep = deps.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const lastSpoken = deps.getLastPlayedUuid(payload.session_id);

  let entry = await deps.readTranscript(payload.transcript_path);
  for (let i = 1; !isFreshEntry(entry, lastSpoken) && i < TRANSCRIPT_RETRY_ATTEMPTS; i++) {
    await sleep(TRANSCRIPT_RETRY_DELAY_MS);
    entry = await deps.readTranscript(payload.transcript_path);
  }
  if (!entry) {
    deps.log.debug("no assistant message after retries", {
      transcript_path: payload.transcript_path,
    });
    return 0;
  }
  if (entry.uuid === lastSpoken) {
    deps.log.debug("transcript still stale (uuid unchanged)", {
      session_id: payload.session_id,
      uuid: entry.uuid,
    });
    return 0;
  }

  for (let i = 0; i < TRANSCRIPT_STABILITY_CHECKS; i++) {
    await sleep(TRANSCRIPT_STABILITY_DELAY_MS);
    const newer = await deps.readTranscript(payload.transcript_path);
    if (!newer || newer.uuid === entry.uuid) break;
    entry = newer;
  }

  deps.setLastPlayedUuid(payload.session_id, entry.uuid);

  const blocks = extractSpeakBlocks(entry.text);
  if (blocks.length === 0) {
    deps.log.debug("no speak blocks", { session_id: payload.session_id, uuid: entry.uuid });
    return 0;
  }
  for (const block of blocks) {
    const clean = sanitizeForSpeech(block.text);
    if (clean.length === 0) {
      deps.log.debug("speak block empty after sanitize", { text: block.text.slice(0, 80) });
      continue;
    }
    try {
      const stream = deps.synthesize(clean);
      const handle = await deps.play(stream);
      try {
        await handle.done;
      } finally {
        await handle.cleanup();
      }
    } catch (err) {
      deps.log.error("speak block failed", {
        message: (err as Error).message,
        text: clean.slice(0, 80),
      });
    }
  }
  return 0;
}
