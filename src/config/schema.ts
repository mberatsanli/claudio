import { z } from "zod";

export const ElevenLabsCfg = z.object({
  apiKey: z.string().min(1, "elevenlabs.apiKey is required"),
  voiceId: z.string().min(1),
  model: z.string().default("eleven_turbo_v2_5"),
});

export const SystemCfg = z.object({
  voice: z.string().default("Yelda"),
});

export const ConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    provider: z.enum(["elevenlabs", "system"]),
    streamingMode: z.enum(["stop", "live"]).default("stop"),
    providers: z.object({
      elevenlabs: ElevenLabsCfg,
      system: SystemCfg,
    }),
    cache: z.object({
      enabled: z.boolean().default(true),
      maxSizeMb: z.number().int().positive().default(500),
    }),
    queue: z.object({
      interruptOnNewPrompt: z.boolean().default(true),
    }),
    filter: z.object({
      minLength: z.number().int().nonnegative().default(3),
      maxLength: z.number().int().positive().default(1000),
    }),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    if (cfg.provider !== "elevenlabs") return;
    if (/^\$[A-Z_][A-Z0-9_]*$/.test(cfg.providers.elevenlabs.apiKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["providers", "elevenlabs", "apiKey"],
        message: "elevenlabs.apiKey: env var not set (literal $VAR after interpolation)",
      });
    }
  });

export type Config = z.infer<typeof ConfigSchema>;

export function defaultConfig(): Config {
  return {
    enabled: true,
    provider: "elevenlabs",
    streamingMode: "stop",
    providers: {
      elevenlabs: {
        apiKey: "PLACEHOLDER",
        voiceId: "21m00Tcm4TlvDq8ikWAM",
        model: "eleven_turbo_v2_5",
      },
      system: { voice: "Yelda" },
    },
    cache: { enabled: true, maxSizeMb: 500 },
    queue: { interruptOnNewPrompt: true },
    filter: { minLength: 3, maxLength: 1000 },
  };
}
