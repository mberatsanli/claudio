import { playStream } from "../audio/player";
import type { Config } from "../config/schema";
import { ElevenLabsProvider } from "../providers/elevenlabs";

export interface TestOpts {
  config: Config;
  dryRun?: boolean;
}

export async function runTestCommand(text: string, opts: TestOpts): Promise<number> {
  if (!text || text.trim().length === 0) {
    console.error("test: text is required");
    return 2;
  }
  const provCfg = opts.config.providers.elevenlabs;
  const provider = new ElevenLabsProvider({ apiKey: provCfg.apiKey, model: provCfg.model });
  try {
    const stream = provider.synthesize(text, { voiceId: provCfg.voiceId });
    const handle = await playStream(stream, { dryRun: opts.dryRun });
    await handle.done;
    await handle.cleanup();
    return 0;
  } catch (err) {
    console.error("test failed:", (err as Error).message);
    return 1;
  }
}
