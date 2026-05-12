import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installHook } from "../../src/cli/install";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "cs-home-"));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

describe("installHook", () => {
  test("creates settings.json with stop hook entry", () => {
    installHook({ home, command: "claude-speak hook stop" });
    const settings = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(settings.hooks.Stop).toHaveLength(1);
    expect(settings.hooks.Stop[0].hooks[0].command).toBe("claude-speak hook stop");
  });

  test("preserves existing unrelated hooks", () => {
    mkdirSync(join(home, ".claude"), { recursive: true });
    writeFileSync(
      join(home, ".claude", "settings.json"),
      JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "other" }] }] },
      }),
    );
    installHook({ home, command: "claude-speak hook stop" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(out.hooks.PreToolUse[0].hooks[0].command).toBe("other");
    expect(out.hooks.Stop).toHaveLength(1);
  });

  test("does not duplicate the hook on second run", () => {
    installHook({ home, command: "claude-speak hook stop" });
    installHook({ home, command: "claude-speak hook stop" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(out.hooks.Stop).toHaveLength(1);
  });

  test("writes config.json template if missing", () => {
    installHook({ home, command: "claude-speak hook stop" });
    expect(existsSync(join(home, ".claude", "claude-speak", "config.json"))).toBe(true);
  });

  test("does not overwrite existing config.json", () => {
    installHook({ home, command: "claude-speak hook stop" });
    const cfgPath = join(home, ".claude", "claude-speak", "config.json");
    writeFileSync(cfgPath, JSON.stringify({ user: "edited" }));
    installHook({ home, command: "claude-speak hook stop" });
    expect(JSON.parse(readFileSync(cfgPath, "utf8")).user).toBe("edited");
  });

  test("preserves other top-level settings keys", () => {
    mkdirSync(join(home, ".claude"), { recursive: true });
    writeFileSync(
      join(home, ".claude", "settings.json"),
      JSON.stringify({ theme: "dark", model: "claude-opus-4-7" }),
    );
    installHook({ home, command: "claude-speak hook stop" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(out.theme).toBe("dark");
    expect(out.model).toBe("claude-opus-4-7");
    expect(out.hooks.Stop).toHaveLength(1);
  });

  test("registers Stop AND PostToolUse hooks when using new generic command", () => {
    installHook({ home, command: "claude-speak hook" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(out.hooks.Stop[0].hooks[0].command).toBe("claude-speak hook");
    expect(out.hooks.PostToolUse[0].hooks[0].command).toBe("claude-speak hook");
  });

  test("migration: replaces stale `hook stop` with `hook` and adds PostToolUse", () => {
    mkdirSync(join(home, ".claude"), { recursive: true });
    writeFileSync(
      join(home, ".claude", "settings.json"),
      JSON.stringify({
        hooks: {
          Stop: [{ hooks: [{ type: "command", command: "claude-speak hook stop" }] }],
        },
      }),
    );
    installHook({ home, command: "claude-speak hook" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const stopCommands = out.hooks.Stop.flatMap((e: { hooks: { command: string }[] }) =>
      e.hooks.map((h) => h.command),
    );
    expect(stopCommands).toContain("claude-speak hook");
    expect(stopCommands).not.toContain("claude-speak hook stop");
    expect(out.hooks.PostToolUse[0].hooks[0].command).toBe("claude-speak hook");
  });

  test("preserves non-claude-speak entries during migration", () => {
    mkdirSync(join(home, ".claude"), { recursive: true });
    writeFileSync(
      join(home, ".claude", "settings.json"),
      JSON.stringify({
        hooks: {
          Stop: [
            { hooks: [{ type: "command", command: "claude-speak hook stop" }] },
            { hooks: [{ type: "command", command: "other-tool" }] },
          ],
        },
      }),
    );
    installHook({ home, command: "claude-speak hook" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const stopCommands = out.hooks.Stop.flatMap((e: { hooks: { command: string }[] }) =>
      e.hooks.map((h) => h.command),
    );
    expect(stopCommands).toContain("other-tool");
    expect(stopCommands).toContain("claude-speak hook");
    expect(stopCommands).not.toContain("claude-speak hook stop");
  });
});
