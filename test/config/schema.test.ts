import { describe, expect, test } from "bun:test";
import { ConfigSchema, defaultConfig } from "../../src/config/schema";

describe("ConfigSchema", () => {
  test("default config validates", () => {
    expect(() => ConfigSchema.parse(defaultConfig())).not.toThrow();
  });

  test("requires elevenlabs apiKey when provider=elevenlabs", () => {
    const cfg = defaultConfig();
    cfg.providers.elevenlabs.apiKey = "";
    expect(() => ConfigSchema.parse(cfg)).toThrow();
  });

  test("rejects unknown provider id", () => {
    expect(() => ConfigSchema.parse({ ...defaultConfig(), provider: "nope" as never })).toThrow();
  });

  test("rejects unknown top-level keys", () => {
    expect(() =>
      ConfigSchema.parse({ ...defaultConfig(), enabld: true } as unknown as Record<
        string,
        unknown
      >),
    ).toThrow();
  });

  test("rejects literal $VAR apiKey when provider=elevenlabs", () => {
    const cfg = defaultConfig();
    cfg.providers.elevenlabs.apiKey = "$ELEVENLABS_API_KEY";
    expect(() => ConfigSchema.parse(cfg)).toThrow(/env var not set/);
  });

  test("permits literal $VAR apiKey when provider=system", () => {
    const cfg = defaultConfig();
    cfg.provider = "system";
    cfg.providers.elevenlabs.apiKey = "$ELEVENLABS_API_KEY";
    expect(() => ConfigSchema.parse(cfg)).not.toThrow();
  });
});
