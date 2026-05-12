import { join } from "node:path";
import { playStream } from "../audio/player";
import { defaultConfigDir, loadConfig } from "../config/load";
import type { Config } from "../config/schema";
import { StopHookPayload } from "../hook/payload";
import { getLastPlayedUuid, setLastPlayedUuid } from "../hook/state";
import { runStopHook } from "../hook/stop";
import { readLastAssistantMessage } from "../hook/transcript";
import type { TTSProvider } from "../providers/base";
import { ElevenLabsProvider } from "../providers/elevenlabs";
import { SystemSayProvider } from "../providers/system";
import { createLogger } from "../util/log";

async function readStdin(): Promise<string> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of Bun.stdin.stream()) chunks.push(chunk);
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function makeProvider(config: Config): { provider: TTSProvider; voiceId: string } {
  if (config.provider === "system") {
    const voice = config.providers.system.voice;
    return { provider: new SystemSayProvider({ voice }), voiceId: voice };
  }
  const cfg = config.providers.elevenlabs;
  return {
    provider: new ElevenLabsProvider({ apiKey: cfg.apiKey, model: cfg.model }),
    voiceId: cfg.voiceId,
  };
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
    const { provider, voiceId } = makeProvider(config);
    return await runStopHook({
      payload,
      deps: {
        readTranscript: readLastAssistantMessage,
        synthesize: (text) => provider.synthesize(text, { voiceId }),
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
