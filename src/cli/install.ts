import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

export function installHook(opts: InstallOpts): void {
  const claudeDir = join(opts.home, ".claude");
  const speakDir = join(claudeDir, "claude-speak");
  mkdirSync(claudeDir, { recursive: true });
  mkdirSync(speakDir, { recursive: true });

  const settingsPath = join(claudeDir, "settings.json");
  const settings: Settings = existsSync(settingsPath)
    ? JSON.parse(readFileSync(settingsPath, "utf8"))
    : {};
  if (!settings.hooks) settings.hooks = {};
  const stopList = settings.hooks.Stop ?? [];
  const alreadyInstalled = stopList.some((entry) =>
    entry.hooks.some((h) => h.command === opts.command),
  );
  if (!alreadyInstalled) {
    stopList.push({ hooks: [{ type: "command", command: opts.command }] });
    settings.hooks.Stop = stopList;
    writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
  }

  const configPath = join(speakDir, "config.json");
  if (!existsSync(configPath)) {
    writeFileSync(configPath, `${JSON.stringify(CONFIG_TEMPLATE, null, 2)}\n`);
  }
}

export function runInstallCommand(home = process.env.HOME ?? ""): number {
  if (!home) {
    console.error("install: HOME not set");
    return 1;
  }
  try {
    installHook({ home, command: "claude-speak hook stop" });
  } catch (err) {
    console.error("install: failed:", (err as Error).message);
    return 1;
  }
  console.log(`Installed Stop hook into ${join(home, ".claude", "settings.json")}`);
  console.log(`Config template at ${join(home, ".claude", "claude-speak", "config.json")}`);
  console.log("");
  console.log("Next: set ELEVENLABS_API_KEY in your environment, then restart Claude Code.");
  return 0;
}
