import { afterEach, describe, expect, test } from "bun:test";
import { runTestCommand } from "../../src/cli/test";

const ORIG = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = ORIG;
});

describe("test command", () => {
  test("synthesizes and plays (dryRun)", async () => {
    globalThis.fetch = (async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array([1, 2, 3]));
            c.close();
          },
        }),
      )) as unknown as typeof fetch;

    const code = await runTestCommand("merhaba", {
      dryRun: true,
      config: {
        provider: "elevenlabs",
        streamingMode: "stop",
        providers: {
          elevenlabs: { apiKey: "x", voiceId: "v1", model: "eleven_turbo_v2_5" },
          system: { voice: "Yelda" },
        },
        enabled: true,
        cache: { enabled: false, maxSizeMb: 1 },
        queue: { interruptOnNewPrompt: true },
        filter: { minLength: 1, maxLength: 1000 },
      },
    });
    expect(code).toBe(0);
  });

  test("returns non-zero when text empty", async () => {
    const code = await runTestCommand("", { dryRun: true } as never);
    expect(code).not.toBe(0);
  });
});
