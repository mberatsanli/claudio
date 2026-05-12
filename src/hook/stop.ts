import type { Logger } from "../util/log";
import { extractSpeakBlocks } from "./parser";
import type { StopHookPayload } from "./payload";

export interface PlayedHandle {
  file: string;
  done: Promise<number>;
  cleanup: () => Promise<void>;
}

export interface StopHookDeps {
  readTranscript: (path: string) => string | null;
  synthesize: (text: string) => AsyncIterable<Uint8Array>;
  play: (stream: AsyncIterable<Uint8Array>) => Promise<PlayedHandle>;
  log: Logger;
}

export interface RunStopHookOpts {
  payload: StopHookPayload;
  deps: StopHookDeps;
}

export async function runStopHook({ payload, deps }: RunStopHookOpts): Promise<number> {
  const message = deps.readTranscript(payload.transcript_path);
  if (!message) {
    deps.log.debug("no assistant message", { transcript_path: payload.transcript_path });
    return 0;
  }
  const blocks = extractSpeakBlocks(message);
  if (blocks.length === 0) {
    deps.log.debug("no speak blocks", { session_id: payload.session_id });
    return 0;
  }
  for (const block of blocks) {
    try {
      const stream = deps.synthesize(block.text);
      const handle = await deps.play(stream);
      void handle.done.then(() => handle.cleanup()).catch(() => {});
    } catch (err) {
      deps.log.error("speak block failed", {
        message: (err as Error).message,
        text: block.text.slice(0, 80),
      });
    }
  }
  return 0;
}
