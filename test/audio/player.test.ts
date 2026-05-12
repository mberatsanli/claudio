import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

  test("await handle.done waits for child to actually exit (detached + ref kept)", async () => {
    // Regression: previously `child.unref()` was called which let Bun's
    // event loop tear down before the child's close event fired, so
    // `await handle.done` returned almost immediately even though afplay
    // was still playing. We use a tiny shell script that sleeps for 1s
    // regardless of args — done must take at least that long.
    const start = Date.now();
    const handle = await playStream(fake(), { command: sleeperScript, detached: true });
    await handle.done;
    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(800);
    await handle.cleanup();
  });
});

let sleeperScript: string;
beforeAll(() => {
  sleeperScript = join(tmpdir(), `cs-sleeper-${process.pid}.sh`);
  writeFileSync(sleeperScript, "#!/bin/bash\nsleep 1\n");
  chmodSync(sleeperScript, 0o755);
});
afterAll(() => {
  try {
    unlinkSync(sleeperScript);
  } catch {
    // ignore
  }
});
