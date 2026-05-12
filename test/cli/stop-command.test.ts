import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";

let stateDir: string;
let fakeHome: string;
beforeEach(() => {
  fakeHome = mkdtempSync(join(tmpdir(), "cs-stop-"));
  stateDir = join(fakeHome, ".claude", "claude-speak", "state");
});
afterEach(() => {
  rmSync(fakeHome, { recursive: true, force: true });
});

describe("stop command", () => {
  test("prints 'no active playback' when state dir missing", async () => {
    const proc = await $`bun run src/cli/index.ts stop`
      .env({ ...process.env, HOME: fakeHome })
      .quiet()
      .nothrow();
    expect(proc.exitCode).toBe(0);
    expect(proc.stdout.toString()).toContain("No active playback");
  });

  test("kills tracked PID and reports count", async () => {
    const sleeper = spawn("sleep", ["30"], { stdio: "ignore", detached: true });
    if (sleeper.pid === undefined) throw new Error("spawn failed");
    sleeper.unref();
    const exited = new Promise<void>((resolve) => {
      sleeper.on("exit", () => resolve());
    });
    // bootstrap a pidfile that points to our sleeper
    const fs = await import("node:fs/promises");
    await fs.mkdir(stateDir, { recursive: true });
    writeFileSync(join(stateDir, "session-a.playback.pid"), String(sleeper.pid));

    const proc = await $`bun run src/cli/index.ts stop`
      .env({ ...process.env, HOME: fakeHome })
      .quiet()
      .nothrow();

    expect(proc.exitCode).toBe(0);
    expect(proc.stdout.toString()).toContain("Stopped 1 playback");
    await Promise.race([
      exited,
      new Promise<void>((_, reject) =>
        setTimeout(() => reject(new Error("sleeper did not exit")), 1000),
      ),
    ]);
  });
});
