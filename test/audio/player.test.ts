import { describe, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { playStream } from "../../src/audio/player";

async function* fake(): AsyncIterable<Uint8Array> {
  yield new Uint8Array([0xff, 0xfb, 0x90, 0x44]);
  yield new Uint8Array([0x00, 0x00, 0x00, 0x00]);
}

describe("playStream", () => {
  test("writes a temp file and returns its path", async () => {
    const handle = await playStream(fake(), { dryRun: true });
    expect(existsSync(handle.file)).toBe(true);
    expect(statSync(handle.file).size).toBe(8);
    await handle.cleanup();
    expect(existsSync(handle.file)).toBe(false);
  });

  test("dryRun does not spawn afplay", async () => {
    const handle = await playStream(fake(), { dryRun: true });
    expect(handle.pid).toBeUndefined();
    await handle.cleanup();
  });
});
