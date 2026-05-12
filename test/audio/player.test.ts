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

  test("non-dryRun with detached: true sets detached flag (mocks afplay)", async () => {
    // Use a fast no-op command so the test doesn't try to play audio
    const handle = await playStream(fake(), { command: "true", detached: true });
    expect(handle.detached).toBe(true);
    await handle.done; // /usr/bin/true exits 0 quickly
    await handle.cleanup();
  });
});
