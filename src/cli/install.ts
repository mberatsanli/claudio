import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_DIR_NAME, legacyConfigDirs } from "../config/load";

interface HookEntry {
  hooks: { type: "command"; command: string }[];
}

interface Settings {
  hooks?: Record<string, HookEntry[]>;
  [k: string]: unknown;
}

export interface InstallOpts {
  home: string;
  command: string;
}

const CONFIG_TEMPLATE = {
  enabled: true,
  provider: "elevenlabs",
  streamingMode: "stop",
  providers: {
    elevenlabs: {
      apiKey: "$ELEVENLABS_API_KEY",
      voiceId: "21m00Tcm4TlvDq8ikWAM",
      model: "eleven_turbo_v2_5",
    },
    system: { voice: "Yelda" },
  },
  cache: { enabled: true, maxSizeMb: 500 },
  queue: { interruptOnNewPrompt: true },
  filter: { minLength: 3, maxLength: 1000 },
};

function isManagedCommand(cmd: string): boolean {
  if (cmd === "claudio" || cmd.startsWith("claudio ")) return true;
  if (cmd === "claude-speak hook" || cmd.startsWith("claude-speak hook ")) return true;
  return false;
}

function pruneManaged(settings: Settings, keep: string): boolean {
  if (!settings.hooks) return false;
  let changed = false;
  for (const [event, list] of Object.entries(settings.hooks)) {
    const filtered = list
      .map((entry) => ({
        hooks: entry.hooks.filter((h) => !isManagedCommand(h.command) || h.command === keep),
      }))
      .filter((entry) => entry.hooks.length > 0);
    if (
      filtered.length !== list.length ||
      filtered.some((e, i) => e.hooks.length !== list[i]?.hooks.length)
    ) {
      changed = true;
      if (filtered.length === 0) delete settings.hooks[event];
      else settings.hooks[event] = filtered;
    }
  }
  return changed;
}

function addHookEntry(settings: Settings, event: string, command: string): boolean {
  if (!settings.hooks) settings.hooks = {};
  const list = settings.hooks[event] ?? [];
  const already = list.some((entry) => entry.hooks.some((h) => h.command === command));
  if (already) return false;
  list.push({ hooks: [{ type: "command", command }] });
  settings.hooks[event] = list;
  return true;
}

function migrateLegacyConfigDir(home: string): string | null {
  const target = join(home, ".claude", CONFIG_DIR_NAME);
  if (existsSync(target)) return null;
  for (const legacy of legacyConfigDirs(home)) {
    if (existsSync(legacy)) {
      cpSync(legacy, target, { recursive: true });
      return legacy;
    }
  }
  return null;
}

export function installHook(opts: InstallOpts): { migratedFrom: string | null } {
  const claudeDir = join(opts.home, ".claude");
  mkdirSync(claudeDir, { recursive: true });

  const migratedFrom = migrateLegacyConfigDir(opts.home);
  const configDir = join(claudeDir, CONFIG_DIR_NAME);
  mkdirSync(configDir, { recursive: true });

  const settingsPath = join(claudeDir, "settings.json");
  const settings: Settings = existsSync(settingsPath)
    ? JSON.parse(readFileSync(settingsPath, "utf8"))
    : {};

  const pruned = pruneManaged(settings, opts.command);
  const addedStop = addHookEntry(settings, "Stop", opts.command);
  const addedPost = addHookEntry(settings, "PostToolUse", opts.command);
  if (pruned || addedStop || addedPost) {
    writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
  }

  const configPath = join(configDir, "config.json");
  if (!existsSync(configPath)) {
    writeFileSync(configPath, `${JSON.stringify(CONFIG_TEMPLATE, null, 2)}\n`);
  }

  return { migratedFrom };
}

export function runInstallCommand(home = process.env.HOME ?? ""): number {
  if (!home) {
    console.error("install: HOME not set");
    return 1;
  }
  try {
    const result = installHook({ home, command: "claudio hook" });
    if (result.migratedFrom) {
      console.log(`Migrated config from ${result.migratedFrom}`);
    }
  } catch (err) {
    console.error("install: failed:", (err as Error).message);
    return 1;
  }
  console.log(`Installed hooks into ${join(home, ".claude", "settings.json")}`);
  console.log(`Config at ${join(home, ".claude", CONFIG_DIR_NAME, "config.json")}`);
  console.log("");
  console.log("Run `claudio configure` to pick provider/voice and streaming mode.");
  return 0;
}
