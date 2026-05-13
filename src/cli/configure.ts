import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as p from "@clack/prompts";
import { playStream } from "../audio/player";
import { defaultConfigDir, loadConfig } from "../config/load";
import { type Config, defaultConfig } from "../config/schema";
import { makeProvider } from "../providers/factory";

interface VoiceChoice {
  id: string;
  label: string;
  locale: string;
}

const LANG_NAMES: Record<string, string> = {
  ar: "Arabic",
  cs: "Czech",
  da: "Danish",
  de: "German",
  el: "Greek",
  en: "English",
  es: "Spanish",
  fi: "Finnish",
  fr: "French",
  he: "Hebrew",
  hi: "Hindi",
  hu: "Hungarian",
  id: "Indonesian",
  it: "Italian",
  ja: "Japanese",
  ko: "Korean",
  nl: "Dutch",
  no: "Norwegian",
  pl: "Polish",
  pt: "Portuguese",
  ro: "Romanian",
  ru: "Russian",
  sk: "Slovak",
  sv: "Swedish",
  th: "Thai",
  tr: "Turkish",
  uk: "Ukrainian",
  vi: "Vietnamese",
  zh: "Chinese",
};

function langKey(locale: string): string {
  if (!locale) return "unknown";
  return locale.replace("-", "_").split("_")[0]?.toLowerCase() ?? "unknown";
}

function langDisplay(locale: string): string {
  const key = langKey(locale);
  return LANG_NAMES[key] ?? key.toUpperCase();
}

function listSystemVoices(): VoiceChoice[] {
  const out = spawnSync("say", ["-v", "?"], { encoding: "utf8" });
  if (out.status !== 0) return [];
  const lines = out.stdout.split("\n").filter((l) => l.trim().length > 0);
  const voices: VoiceChoice[] = [];
  for (const line of lines) {
    const match = line.match(/^(\S+(?:\s\S+)*?)\s{2,}(\S+)\s*#/);
    if (!match) continue;
    const name = match[1]?.trim();
    const locale = match[2]?.trim();
    if (!name || !locale) continue;
    voices.push({ id: name, label: `${name} (${locale})`, locale });
  }
  return voices;
}

async function listElevenLabsVoices(config: Config): Promise<VoiceChoice[]> {
  const cfg = config.providers.elevenlabs;
  if (!cfg.apiKey || cfg.apiKey.startsWith("$")) return [];
  const { provider } = makeProvider({ ...config, provider: "elevenlabs" });
  try {
    const voices = await provider.listVoices();
    return voices.map((v) => ({
      id: v.id,
      label: `${v.name}${v.language ? ` (${v.language})` : ""}`,
      locale: v.language ?? "",
    }));
  } catch {
    return [];
  }
}

function saveConfig(dir: string, config: Config): void {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "config.json");
  let existing: Record<string, unknown> = {};
  if (existsSync(path)) {
    try {
      existing = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      // overwrite if unreadable
    }
  }
  const merged = { ...existing, ...config };
  writeFileSync(path, `${JSON.stringify(merged, null, 2)}\n`);
}

async function previewVoice(config: Config): Promise<void> {
  const s = p.spinner();
  s.start("Synthesizing preview...");
  try {
    const { provider, voiceId } = makeProvider(config);
    const stream = provider.synthesize("Merhaba, bu bir test cümlesi.", { voiceId });
    const handle = await playStream(stream, { extension: provider.format });
    await handle.done;
    await handle.cleanup();
    s.stop("Preview played");
  } catch (err) {
    s.stop(`Preview failed: ${(err as Error).message}`);
  }
}

async function changeProvider(config: Config): Promise<Config> {
  const choice = await p.select<"elevenlabs" | "system">({
    message: "Select provider",
    initialValue: config.provider,
    options: [
      { value: "system", label: "system — macOS say, offline, free" },
      { value: "elevenlabs", label: "elevenlabs — neural, requires API key" },
    ],
  });
  if (p.isCancel(choice)) return config;
  return { ...config, provider: choice };
}

async function changeStreamingMode(config: Config): Promise<Config> {
  const choice = await p.select<"stop" | "live">({
    message: "Select streaming mode",
    initialValue: config.streamingMode,
    options: [
      {
        value: "stop",
        label: "stop — speak at end of turn only (conservative)",
      },
      {
        value: "live",
        label: "live — also speak between tool calls (more responsive)",
      },
    ],
  });
  if (p.isCancel(choice)) return config;
  return { ...config, streamingMode: choice };
}

async function changeVoice(config: Config): Promise<Config> {
  const s = p.spinner();
  s.start(`Loading ${config.provider} voices...`);
  const all =
    config.provider === "system" ? listSystemVoices() : await listElevenLabsVoices(config);
  s.stop(`Found ${all.length} voice${all.length === 1 ? "" : "s"}`);

  if (all.length === 0) {
    p.note(
      config.provider === "elevenlabs"
        ? "Could not fetch voices. Check ELEVENLABS_API_KEY."
        : "Could not enumerate `say` voices.",
      "voices unavailable",
    );
    return config;
  }

  const currentId =
    config.provider === "system"
      ? config.providers.system.voice
      : config.providers.elevenlabs.voiceId;

  let voices = all;
  const byLang = new Map<string, VoiceChoice[]>();
  for (const v of all) {
    const k = langKey(v.locale);
    const bucket = byLang.get(k);
    if (bucket) bucket.push(v);
    else byLang.set(k, [v]);
  }
  if (byLang.size > 1) {
    const currentLang = langKey(all.find((v) => v.id === currentId)?.locale ?? "");
    const langOptions = [...byLang.entries()]
      .map(([key, vs]) => ({
        value: key,
        label: `${langDisplay(key)} (${vs.length})${key === currentLang ? "  ← current" : ""}`,
      }))
      .sort((a, b) => {
        if (a.value === currentLang) return -1;
        if (b.value === currentLang) return 1;
        return a.label.localeCompare(b.label);
      });
    langOptions.unshift({ value: "__all__", label: `All languages (${all.length})` });

    const langChoice = await p.select<string>({
      message: "Select language",
      initialValue: currentLang || "__all__",
      options: langOptions,
      maxItems: 12,
    });
    if (p.isCancel(langChoice)) return config;
    if (langChoice !== "__all__") {
      voices = byLang.get(langChoice) ?? all;
    }
  }

  if (voices.length > 15) {
    const filter = await p.text({
      message: `Filter ${voices.length} voices (substring, blank = all)`,
      placeholder: "e.g. yelda, rachel",
    });
    if (p.isCancel(filter)) return config;
    const query = String(filter ?? "")
      .toLowerCase()
      .trim();
    if (query.length > 0) {
      const matched = voices.filter(
        (v) => v.label.toLowerCase().includes(query) || v.id.toLowerCase().includes(query),
      );
      if (matched.length === 0) {
        p.note(`No voices matched "${query}" — showing all`, "no matches");
      } else {
        voices = matched;
        p.note(`${matched.length} match${matched.length === 1 ? "" : "es"}`, "filtered");
      }
    }
  }

  const sorted = [...voices].sort((a, b) => {
    if (a.id === currentId) return -1;
    if (b.id === currentId) return 1;
    return 0;
  });

  const choice = await p.select<string>({
    message: "Select voice",
    initialValue: currentId,
    options: sorted.map((v) => ({
      value: v.id,
      label: v.id === currentId ? `${v.label}  ← current` : v.label,
    })),
    maxItems: 12,
  });
  if (p.isCancel(choice)) return config;

  if (config.provider === "system") {
    return { ...config, providers: { ...config.providers, system: { voice: choice } } };
  }
  return {
    ...config,
    providers: {
      ...config.providers,
      elevenlabs: { ...config.providers.elevenlabs, voiceId: choice },
    },
  };
}

export async function runConfigureCommand(): Promise<number> {
  const dir = defaultConfigDir();
  let config: Config;
  try {
    config = loadConfig({ dir, env: process.env });
  } catch {
    config = defaultConfig();
  }

  p.intro("claudio configure");
  let dirty = false;

  while (true) {
    const provLabel = config.provider;
    const voice =
      config.provider === "system"
        ? config.providers.system.voice
        : config.providers.elevenlabs.voiceId;
    p.note(
      `enabled:   ${config.enabled ? "yes" : "no (muted)"}\nprovider:  ${provLabel}\nvoice:     ${voice}\nstreaming: ${config.streamingMode}`,
      "current",
    );

    const action = await p.select<string>({
      message: "What now?",
      options: [
        { value: "voice", label: "Change voice" },
        { value: "provider", label: "Change provider" },
        { value: "streaming", label: "Change streaming mode (stop / live)" },
        {
          value: "enabled",
          label: config.enabled ? "Mute (disable audio)" : "Unmute (enable audio)",
        },
        { value: "preview", label: "Preview current voice" },
        { value: "save", label: dirty ? "Save and exit" : "Exit" },
      ],
    });
    if (p.isCancel(action)) {
      p.cancel("Cancelled");
      return 0;
    }
    if (action === "voice") {
      const next = await changeVoice(config);
      if (next !== config) {
        config = next;
        dirty = true;
      }
    } else if (action === "provider") {
      const next = await changeProvider(config);
      if (next !== config) {
        config = next;
        dirty = true;
      }
    } else if (action === "streaming") {
      const next = await changeStreamingMode(config);
      if (next !== config) {
        config = next;
        dirty = true;
      }
    } else if (action === "enabled") {
      config = { ...config, enabled: !config.enabled };
      dirty = true;
    } else if (action === "preview") {
      await previewVoice(config);
    } else {
      break;
    }
  }

  if (dirty) {
    saveConfig(dir, config);
    p.outro(`Saved to ${join(dir, "config.json")}`);
  } else {
    p.outro("No changes");
  }
  return 0;
}
