import type { Config } from "../config/schema";
import type { TTSProvider } from "./base";
import { ElevenLabsProvider } from "./elevenlabs";
import { SystemSayProvider } from "./system";

export function makeProvider(config: Config): { provider: TTSProvider; voiceId: string } {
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
