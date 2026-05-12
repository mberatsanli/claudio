import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as p from "@clack/prompts";
import { playStream } from "../audio/player";
import { defaultConfigDir, loadConfig } from "../config/load";
import { type Config, defaultConfig } from "../config/schema";
import { makeProvider } from "../providers/factory";

interface VoiceChoice {
  id: string;
  label: string;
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
    voices.push({ id: name, label: `${name} (${locale})` });
  }
  voices.sort((a, b) => {
    const aIsTr = a.label.includes("tr_TR");
    const bIsTr = b.label.includes("tr_TR");
    if (aIsTr !== bIsTr) return aIsTr ? -1 : 1;
    return a.label.localeCompare(b.label);
  });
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
    }));
  } catch {
    return [];
  }
}

function saveConfig(dir: string, config: Config): void {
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

async function changeVoice(config: Config): Promise<Config> {
  const s = p.spinner();
  s.start(`Loading ${config.provider} voices...`);
  const voices =
    config.provider === "system" ? listSystemVoices() : await listElevenLabsVoices(config);
  s.stop(`Found ${voices.length} voice${voices.length === 1 ? "" : "s"}`);

  if (voices.length === 0) {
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

  const choice = await p.select<string>({
    message: "Select voice",
    initialValue: currentId,
    options: voices.map((v) => ({ value: v.id, label: v.label })),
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

  p.intro("claude-speak configure");
  let dirty = false;

  while (true) {
    const provLabel = config.provider;
    const voice =
      config.provider === "system"
        ? config.providers.system.voice
        : config.providers.elevenlabs.voiceId;
    p.note(`provider: ${provLabel}\nvoice:    ${voice}`, "current");

    const action = await p.select<string>({
      message: "What now?",
      options: [
        { value: "voice", label: "Change voice" },
        { value: "provider", label: "Change provider" },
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
