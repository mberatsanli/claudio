import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getLastPlayedUuid, setLastPlayedUuid } from "../../src/hook/state";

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
