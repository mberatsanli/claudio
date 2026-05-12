import { describe, expect, test } from "bun:test";
import { SystemSayProvider } from "../../src/providers/system";

describe("SystemSayProvider", () => {
  test("synthesizes short text via real `say` and yields AIFF bytes", async () => {
    const p = new SystemSayProvider({ voice: "Yelda" });
    const chunks: Uint8Array[] = [];
    for await (const c of p.synthesize("merhaba", { voiceId: "ignored" })) chunks.push(c);
    expect(chunks.length).toBeGreaterThan(0);
    const total = chunks.reduce((n, c) => n + c.byteLength, 0);
    expect(total).toBeGreaterThan(100);
    const first = chunks[0] ?? new Uint8Array();
    const header = String.fromCharCode(...first.slice(0, 4));
    expect(header).toBe("FORM");
  });

  test("throws ProviderError when command exits non-zero", async () => {
    const p = new SystemSayProvider({ voice: "Yelda", command: "false" });
    const iter = p.synthesize("hi", { voiceId: "ignored" });
    await expect(
      (async () => {
        for await (const _c of iter) {
          // drain
        }
      })(),
    ).rejects.toThrow(/system say failed/);
  });

  test("throws ProviderError when command not found", async () => {
    const p = new SystemSayProvider({ voice: "Yelda", command: "/nonexistent-binary-xyz" });
    const iter = p.synthesize("hi", { voiceId: "ignored" });
    await expect(
      (async () => {
        for await (const _c of iter) {
          // drain
        }
      })(),
    ).rejects.toThrow(/system say failed/);
  });

  test("listVoices returns a non-empty hardcoded set including Yelda", async () => {
    const p = new SystemSayProvider({ voice: "Yelda" });
    const voices = await p.listVoices();
    expect(voices.length).toBeGreaterThan(0);
    expect(voices.find((v) => v.id === "Yelda")).toBeDefined();
  });
});
