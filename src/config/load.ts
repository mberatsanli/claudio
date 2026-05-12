import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Config, ConfigSchema, defaultConfig } from "./schema";

function interpolate(value: unknown, env: NodeJS.ProcessEnv): unknown {
  if (typeof value === "string" && value.startsWith("$")) {
    const key = value.slice(1);
    return env[key] ?? value;
  }
  if (Array.isArray(value)) return value.map((v) => interpolate(v, env));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = interpolate(v, env);
    return out;
  }
  return value;
}

function resolveConfigPath(dir: string): string {
  const primary = join(dir, "config.json");
  if (existsSync(primary)) return primary;
  const parent = dirname(dir);
  for (const legacy of LEGACY_CONFIG_DIR_NAMES) {
    const candidate = join(parent, legacy, "config.json");
    if (existsSync(candidate)) return candidate;
  }
  return primary;
}

export function loadConfig(opts: { dir: string; env: NodeJS.ProcessEnv }): Config {
  const path = resolveConfigPath(opts.dir);
  let raw: unknown;
  if (existsSync(path)) {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } else {
    const d = defaultConfig();
    raw = {
      ...d,
      providers: {
        ...d.providers,
        elevenlabs: { ...d.providers.elevenlabs, apiKey: "$ELEVENLABS_API_KEY" },
      },
    };
  }
  const interpolated = interpolate(raw, opts.env);
  return ConfigSchema.parse(interpolated);
}

export const CONFIG_DIR_NAME = "claudio";
export const LEGACY_CONFIG_DIR_NAMES = ["claude-speak"];

export function defaultConfigDir(home = process.env.HOME ?? ""): string {
  return join(home, ".claude", CONFIG_DIR_NAME);
}

export function legacyConfigDirs(home = process.env.HOME ?? ""): string[] {
  return LEGACY_CONFIG_DIR_NAMES.map((n) => join(home, ".claude", n));
}
