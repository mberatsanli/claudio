import { join } from "node:path";
import { playStream } from "../audio/player";
import { defaultConfigDir, loadConfig } from "../config/load";
import { StopHookPayload } from "../hook/payload";
import { getLastPlayedUuid, setLastPlayedUuid } from "../hook/state";
import { runStopHook } from "../hook/stop";
import { readLastAssistantMessage } from "../hook/transcript";
import { ElevenLabsProvider } from "../providers/elevenlabs";
import { createLogger } from "../util/log";

async function readStdin(): Promise<string> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of Bun.stdin.stream()) chunks.push(chunk);
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function runHookSubcommand(name: string): Promise<number> {
  if (name !== "stop") {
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
    const payload = StopHookPayload.parse(JSON.parse(raw));
    const config = loadConfig({ dir, env: process.env });
    const provCfg = config.providers.elevenlabs;
    const provider = new ElevenLabsProvider({ apiKey: provCfg.apiKey, model: provCfg.model });
    return await runStopHook({
      payload,
      deps: {
        readTranscript: readLastAssistantMessage,
        synthesize: (text) => provider.synthesize(text, { voiceId: provCfg.voiceId }),
        play: (stream) => playStream(stream, { detached: true }),
        getLastPlayedUuid: (sid) => getLastPlayedUuid(stateDir, sid),
        setLastPlayedUuid: (sid, uuid) => setLastPlayedUuid(stateDir, sid, uuid),
        log,
      },
    });
  } catch (err) {
    log.error("hook stop failed", { message: (err as Error).message });
    return 0; // never block Claude
  }
}
