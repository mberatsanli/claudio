import { afterEach, describe, expect, mock, test } from "bun:test";
import { ElevenLabsProvider } from "../../src/providers/elevenlabs";

const ORIG_FETCH = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = ORIG_FETCH;
});

function streamResponse(chunks: Uint8Array[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(ch);
      c.close();
    },
  });
  return new Response(stream, { status });
}

describe("ElevenLabsProvider", () => {
  test("streams audio chunks from /stream endpoint", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = mock(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return streamResponse([new Uint8Array([1, 2]), new Uint8Array([3, 4])]);
    }) as unknown as typeof fetch;

    const p = new ElevenLabsProvider({ apiKey: "sk_test", model: "eleven_turbo_v2_5" });
    const chunks: Uint8Array[] = [];
    for await (const c of p.synthesize("merhaba", { voiceId: "v1" })) chunks.push(c);

    expect(chunks.length).toBe(2);
    expect(chunks[0]).toEqual(new Uint8Array([1, 2]));
    expect(calls[0]?.url).toContain("/v1/text-to-speech/v1/stream");
    expect((calls[0]?.init?.headers as Record<string, string>)["xi-api-key"]).toBe("sk_test");
    const body = JSON.parse(calls[0]?.init?.body as string);
    expect(body.text).toBe("merhaba");
    expect(body.model_id).toBe("eleven_turbo_v2_5");
  });

  test("throws ProviderError on non-2xx", async () => {
    globalThis.fetch = mock(
      async () => new Response("bad", { status: 401 }),
    ) as unknown as typeof fetch;
    const p = new ElevenLabsProvider({ apiKey: "x", model: "eleven_turbo_v2_5" });
    const iter = p.synthesize("hi", { voiceId: "v" });
    await expect(
      (async () => {
        for await (const _ of iter) {
          // drain
        }
      })(),
    ).rejects.toThrow(/401/);
  });

  test("listVoices returns parsed voices", async () => {
    globalThis.fetch = mock(
      async () =>
        new Response(
          JSON.stringify({
            voices: [{ voice_id: "v1", name: "Rachel", labels: { language: "en" } }],
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        ),
    ) as unknown as typeof fetch;

    const p = new ElevenLabsProvider({ apiKey: "x", model: "m" });
    const voices = await p.listVoices();
    expect(voices).toEqual([{ id: "v1", name: "Rachel", language: "en" }]);
  });
});
