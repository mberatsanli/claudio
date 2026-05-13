import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runMuteCommand, runUnmuteCommand } from "../../src/cli/toggle";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "cs-toggle-"));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

function readConfig(): Record<string, unknown> {
  return JSON.parse(readFileSync(join(home, ".claude", "claudio", "config.json"), "utf8"));
}

describe("mute / unmute", () => {
  test("mute creates config and sets enabled=false when none exists", () => {
    expect(runMuteCommand(home)).toBe(0);
    expect(readConfig().enabled).toBe(false);
  });

  test("unmute creates config and sets enabled=true when none exists", () => {
    expect(runUnmuteCommand(home)).toBe(0);
    expect(readConfig().enabled).toBe(true);
  });

  test("mute preserves other fields in an existing config", () => {
    mkdirSync(join(home, ".claude", "claudio"), { recursive: true });
    writeFileSync(
      join(home, ".claude", "claudio", "config.json"),
      JSON.stringify({
        enabled: true,
        provider: "system",
        providers: { system: { voice: "Yelda" } },
        customUserField: "kept",
      }),
    );
    runMuteCommand(home);
    const cfg = readConfig();
    expect(cfg.enabled).toBe(false);
    expect(cfg.provider).toBe("system");
    expect(cfg.customUserField).toBe("kept");
  });

  test("mute then unmute is idempotent and round-trips", () => {
    runMuteCommand(home);
    expect(readConfig().enabled).toBe(false);
    runUnmuteCommand(home);
    expect(readConfig().enabled).toBe(true);
    runUnmuteCommand(home);
    expect(readConfig().enabled).toBe(true);
  });

  test("mute survives a malformed config by overwriting", () => {
    mkdirSync(join(home, ".claude", "claudio"), { recursive: true });
    writeFileSync(join(home, ".claude", "claudio", "config.json"), "not json at all");
    expect(runMuteCommand(home)).toBe(0);
    expect(readConfig().enabled).toBe(false);
  });

  test("returns non-zero exit when HOME is empty", () => {
    expect(runMuteCommand("")).toBe(1);
    expect(runUnmuteCommand("")).toBe(1);
  });
});
