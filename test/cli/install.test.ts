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
  test("creates settings.json with Stop AND PostToolUse hook entries", () => {
    installHook({ home, command: "claudio hook" });
    const settings = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(settings.hooks.Stop[0].hooks[0].command).toBe("claudio hook");
    expect(settings.hooks.PostToolUse[0].hooks[0].command).toBe("claudio hook");
  });

  test("preserves existing unrelated hooks", () => {
    mkdirSync(join(home, ".claude"), { recursive: true });
    writeFileSync(
      join(home, ".claude", "settings.json"),
      JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "other" }] }] },
      }),
    );
    installHook({ home, command: "claudio hook" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(out.hooks.PreToolUse[0].hooks[0].command).toBe("other");
    expect(out.hooks.Stop[0].hooks[0].command).toBe("claudio hook");
  });

  test("does not duplicate the hook on second run", () => {
    installHook({ home, command: "claudio hook" });
    installHook({ home, command: "claudio hook" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(out.hooks.Stop).toHaveLength(1);
    expect(out.hooks.PostToolUse).toHaveLength(1);
  });

  test("writes config.json template if missing", () => {
    installHook({ home, command: "claudio hook" });
    expect(existsSync(join(home, ".claude", "claudio", "config.json"))).toBe(true);
  });

  test("does not overwrite existing config.json", () => {
    installHook({ home, command: "claudio hook" });
    const cfgPath = join(home, ".claude", "claudio", "config.json");
    writeFileSync(cfgPath, JSON.stringify({ user: "edited" }));
    installHook({ home, command: "claudio hook" });
    expect(JSON.parse(readFileSync(cfgPath, "utf8")).user).toBe("edited");
  });

  test("preserves other top-level settings keys", () => {
    mkdirSync(join(home, ".claude"), { recursive: true });
    writeFileSync(
      join(home, ".claude", "settings.json"),
      JSON.stringify({ theme: "dark", model: "claude-opus-4-7" }),
    );
    installHook({ home, command: "claudio hook" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(out.theme).toBe("dark");
    expect(out.model).toBe("claude-opus-4-7");
    expect(out.hooks.Stop[0].hooks[0].command).toBe("claudio hook");
  });

  test("migration: prunes legacy `claude-speak hook` entries when installing claudio", () => {
    mkdirSync(join(home, ".claude"), { recursive: true });
    writeFileSync(
      join(home, ".claude", "settings.json"),
      JSON.stringify({
        hooks: {
          Stop: [{ hooks: [{ type: "command", command: "claude-speak hook stop" }] }],
        },
      }),
    );
    installHook({ home, command: "claudio hook" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const stopCommands = out.hooks.Stop.flatMap((e: { hooks: { command: string }[] }) =>
      e.hooks.map((h) => h.command),
    );
    expect(stopCommands).toContain("claudio hook");
    expect(stopCommands).not.toContain("claude-speak hook stop");
    expect(out.hooks.PostToolUse[0].hooks[0].command).toBe("claudio hook");
  });

  test("preserves non-managed entries during migration", () => {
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
    installHook({ home, command: "claudio hook" });
    const out = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const stopCommands = out.hooks.Stop.flatMap((e: { hooks: { command: string }[] }) =>
      e.hooks.map((h) => h.command),
    );
    expect(stopCommands).toContain("other-tool");
    expect(stopCommands).toContain("claudio hook");
    expect(stopCommands).not.toContain("claude-speak hook stop");
  });

  test("migration: copies legacy ~/.claude/claude-speak/ to ~/.claude/claudio/", () => {
    const legacy = join(home, ".claude", "claude-speak");
    mkdirSync(legacy, { recursive: true });
    writeFileSync(
      join(legacy, "config.json"),
      JSON.stringify({ provider: "system", customField: "kept" }),
    );
    const result = installHook({ home, command: "claudio hook" });
    expect(result.migratedFrom).toBe(legacy);
    const newCfg = JSON.parse(
      readFileSync(join(home, ".claude", "claudio", "config.json"), "utf8"),
    );
    expect(newCfg.customField).toBe("kept");
    expect(newCfg.provider).toBe("system");
  });

  test("migration is a no-op when target dir already exists", () => {
    const legacy = join(home, ".claude", "claude-speak");
    const target = join(home, ".claude", "claudio");
    mkdirSync(legacy, { recursive: true });
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, "config.json"), JSON.stringify({ existing: true }));
    const result = installHook({ home, command: "claudio hook" });
    expect(result.migratedFrom).toBeNull();
    const cfg = JSON.parse(readFileSync(join(target, "config.json"), "utf8"));
    expect(cfg.existing).toBe(true);
  });
});
