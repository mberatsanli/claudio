import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  clearPlaybackPid,
  getLastPlayedUuid,
  killPriorPlayback,
  recordPlaybackPid,
  setLastPlayedUuid,
} from "../../src/hook/state";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-state-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("state", () => {
  test("getLastPlayedUuid returns null for unknown session", () => {
    expect(getLastPlayedUuid(dir, "session-x")).toBeNull();
  });

  test("setLastPlayedUuid then get round-trips", () => {
    setLastPlayedUuid(dir, "session-x", "uuid-1");
    expect(getLastPlayedUuid(dir, "session-x")).toBe("uuid-1");
  });

  test("setLastPlayedUuid creates state dir if missing", () => {
    const nested = join(dir, "deep", "nested", "state");
    setLastPlayedUuid(nested, "s", "u");
    expect(getLastPlayedUuid(nested, "s")).toBe("u");
  });

  test("overwrites previous uuid on subsequent set", () => {
    setLastPlayedUuid(dir, "s", "u-1");
    setLastPlayedUuid(dir, "s", "u-2");
    expect(getLastPlayedUuid(dir, "s")).toBe("u-2");
  });

  test("returns null on malformed state file", () => {
    writeFileSync(join(dir, "bad.json"), "not json");
    expect(getLastPlayedUuid(dir, "bad")).toBeNull();
  });

  test("returns null when lastPlayedUuid field missing", () => {
    writeFileSync(join(dir, "incomplete.json"), JSON.stringify({ other: "field" }));
    expect(getLastPlayedUuid(dir, "incomplete")).toBeNull();
  });

  test("sessions are independent", () => {
    setLastPlayedUuid(dir, "s1", "uuid-for-s1");
    setLastPlayedUuid(dir, "s2", "uuid-for-s2");
    expect(getLastPlayedUuid(dir, "s1")).toBe("uuid-for-s1");
    expect(getLastPlayedUuid(dir, "s2")).toBe("uuid-for-s2");
  });
});

describe("playback PID tracking", () => {
  test("recordPlaybackPid writes file, clearPlaybackPid removes it", () => {
    recordPlaybackPid(dir, "s", 12345);
    expect(existsSync(join(dir, "s.playback.pid"))).toBe(true);
    expect(readFileSync(join(dir, "s.playback.pid"), "utf8").trim()).toBe("12345");
    clearPlaybackPid(dir, "s");
    expect(existsSync(join(dir, "s.playback.pid"))).toBe(false);
  });

  test("killPriorPlayback no-ops when file missing", () => {
    expect(() => killPriorPlayback(dir, "no-such-session")).not.toThrow();
  });

  test("killPriorPlayback removes pid file even when process gone", () => {
    writeFileSync(join(dir, "s.playback.pid"), "999999");
    killPriorPlayback(dir, "s");
    expect(existsSync(join(dir, "s.playback.pid"))).toBe(false);
  });

  test("killPriorPlayback actually terminates a live process", async () => {
    const child = spawn("sleep", ["30"], { stdio: "ignore", detached: true });
    if (child.pid === undefined) throw new Error("spawn failed");
    child.unref();
    recordPlaybackPid(dir, "s", child.pid);

    const exited = new Promise<number>((resolve) => {
      child.on("exit", (code, signal) => resolve(signal ? 1 : (code ?? 0)));
    });

    killPriorPlayback(dir, "s");

    const result = await Promise.race([
      exited,
      new Promise<number>((_, reject) =>
        setTimeout(() => reject(new Error("process did not exit within 1s")), 1000),
      ),
    ]);
    expect(result).toBe(1);
    expect(existsSync(join(dir, "s.playback.pid"))).toBe(false);
  });
});
