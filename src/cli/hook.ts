import { join } from "node:path";
import { playStream } from "../audio/player";
import { defaultConfigDir, loadConfig } from "../config/load";
import { HookPayload } from "../hook/payload";
import {
  clearPlaybackPid,
  getLastPlayedUuid,
  killPriorPlayback,
  recordPlaybackPid,
  setLastPlayedUuid,
} from "../hook/state";
import { runStopHook } from "../hook/stop";
import { readLastAssistantMessage } from "../hook/transcript";
import { makeProvider } from "../providers/factory";
import { createLogger } from "../util/log";

async function readStdin(): Promise<string> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of Bun.stdin.stream()) chunks.push(chunk);
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function runHookSubcommand(name: string): Promise<number> {
  if (name !== "" && name !== "stop" && name !== "post-tool" && name !== "speak") {
    console.error(`unknown hook: ${name}`);
    return 2;
  }
  const dir = defaultConfigDir();
  const stateDir = join(dir, "state");
  const log = createLogger({ file: join(dir, "log") });
  try {
    const raw = (await readStdin()).trim();
    if (raw.length === 0) {
      log.debug("empty stdin, nothing to do");
      return 0;
    }
    const payload = HookPayload.parse(JSON.parse(raw));
    const config = loadConfig({ dir, env: process.env });

    if (!config.enabled) {
      log.debug("disabled in config", { event: payload.hook_event_name });
      return 0;
    }
    if (config.streamingMode === "stop" && payload.hook_event_name === "PostToolUse") {
      return 0;
    }

    const { provider, voiceId } = makeProvider(config);
    killPriorPlayback(stateDir, payload.session_id);

    return await runStopHook({
      payload,
      deps: {
        readTranscript: readLastAssistantMessage,
        synthesize: (text) => provider.synthesize(text, { voiceId }),
        play: async (stream) => {
          const handle = await playStream(stream, {
            detached: true,
            extension: provider.format,
          });
          if (handle.pid !== undefined) {
            recordPlaybackPid(stateDir, payload.session_id, handle.pid);
          }
          const wrappedDone = handle.done.then((code) => {
            clearPlaybackPid(stateDir, payload.session_id);
            return code;
          });
          return { file: handle.file, done: wrappedDone, cleanup: handle.cleanup };
        },
        getLastPlayedUuid: (sid) => getLastPlayedUuid(stateDir, sid),
        setLastPlayedUuid: (sid, uuid) => setLastPlayedUuid(stateDir, sid, uuid),
        log,
      },
    });
  } catch (err) {
    log.error("hook failed", { message: (err as Error).message });
    return 0; // never block Claude
  }
}
