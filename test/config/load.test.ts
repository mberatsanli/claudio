import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../../src/config/load";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-cfg-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  Reflect.deleteProperty(process.env, "ELEVENLABS_API_KEY");
});

describe("loadConfig", () => {
  test("returns defaults when file missing (with env apiKey)", () => {
    process.env.ELEVENLABS_API_KEY = "sk_test_123";
    const cfg = loadConfig({ dir, env: process.env });
    expect(cfg.provider).toBe("elevenlabs");
    expect(cfg.providers.elevenlabs.apiKey).toBe("sk_test_123");
  });

  test("interpolates $VAR from env", () => {
    process.env.ELEVENLABS_API_KEY = "sk_real";
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({
        enabled: true,
        provider: "elevenlabs",
        providers: {
          elevenlabs: { apiKey: "$ELEVENLABS_API_KEY", voiceId: "v1", model: "eleven_turbo_v2_5" },
          system: { voice: "Yelda" },
        },
        cache: { enabled: true, maxSizeMb: 500 },
        queue: { interruptOnNewPrompt: true },
        filter: { minLength: 3, maxLength: 1000 },
      }),
    );
    const cfg = loadConfig({ dir, env: process.env });
    expect(cfg.providers.elevenlabs.apiKey).toBe("sk_real");
  });

  test("throws on invalid config", () => {
    writeFileSync(join(dir, "config.json"), JSON.stringify({ provider: "nope" }));
    expect(() => loadConfig({ dir, env: {} })).toThrow();
  });

  test("throws when $ELEVENLABS_API_KEY is unset (literal survives interpolation)", () => {
    expect(() => loadConfig({ dir, env: {} })).toThrow(/env var not set/i);
  });

  test("falls back to legacy ~/.claude/claude-speak/ when new dir is empty", () => {
    process.env.ELEVENLABS_API_KEY = "sk_legacy";
    // dir simulates ~/.claude/claudio (the new location, empty)
    // sibling claude-speak/ has the user's actual config
    const fakeHome = mkdtempSync(join(tmpdir(), "cs-home-"));
    const claudeDir = join(fakeHome, ".claude");
    const newDir = join(claudeDir, "claudio");
    const legacyDir = join(claudeDir, "claude-speak");
    mkdirSync(newDir, { recursive: true });
    mkdirSync(legacyDir, { recursive: true });
    writeFileSync(
      join(legacyDir, "config.json"),
      JSON.stringify({
        enabled: true,
        provider: "system",
        streamingMode: "live",
        providers: {
          elevenlabs: { apiKey: "$ELEVENLABS_API_KEY", voiceId: "v1", model: "eleven_turbo_v2_5" },
          system: { voice: "Cellou" },
        },
        cache: { enabled: true, maxSizeMb: 500 },
        queue: { interruptOnNewPrompt: true },
        filter: { minLength: 3, maxLength: 1000 },
      }),
    );

    const cfg = loadConfig({ dir: newDir, env: process.env });
    expect(cfg.provider).toBe("system");
    expect(cfg.providers.system.voice).toBe("Cellou");
    expect(cfg.streamingMode).toBe("live");

    rmSync(fakeHome, { recursive: true, force: true });
  });
});
