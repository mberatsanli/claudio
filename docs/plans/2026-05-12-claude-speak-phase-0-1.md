# claude-speak Phase 0 + 1 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Get from empty repo to a working `claude-speak test "merhaba"` command that synthesizes speech via ElevenLabs and plays it. No hooks, no daemon yet — just the core building blocks behind a CLI smoke test.

**Architecture:** Bun + TypeScript, single binary CLI. Layered: `config` → `providers` → `audio` → `cli`. Parser is independent (no I/O). ElevenLabs uses streaming HTTP; audio plays via `afplay` (macOS). Tests use Bun's built-in runner; HTTP mocked at fetch level.

**Tech Stack:** Bun (runtime + test + bundler), TypeScript (strict), Zod (schema), Biome (lint+format). No other runtime deps in Phase 0–1.

**Reference design:** `docs/plans/2026-05-12-claude-speak-design.md`

---

## Phase 0 — Scaffold

### Task 0.1: Initialize package and tooling

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `biome.json`
- Create: `.gitignore`
- Create: `bun.lock` (auto-generated)

**Step 1: Write `package.json`**

```json
{
  "name": "claude-speak",
  "version": "0.0.1",
  "description": "Spoken summaries for Claude Code, marked inline by Claude itself",
  "type": "module",
  "bin": { "claude-speak": "./bin/claude-speak" },
  "scripts": {
    "build": "bun build src/cli/index.ts --target=bun --outfile=dist/cli.js",
    "test": "bun test",
    "lint": "biome check .",
    "format": "biome format --write ."
  },
  "engines": { "bun": ">=1.1.0" },
  "devDependencies": {
    "@biomejs/biome": "^1.9.0",
    "@types/bun": "latest",
    "typescript": "^5.6.0"
  },
  "dependencies": {
    "zod": "^3.23.0"
  }
}
```

**Step 2: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "types": ["bun-types"],
    "lib": ["ESNext"],
    "resolveJsonModule": true,
    "allowImportingTsExtensions": true,
    "noEmit": true
  },
  "include": ["src/**/*", "test/**/*", "bin/**/*"]
}
```

**Step 3: Write `biome.json`**

```json
{
  "$schema": "https://biomejs.dev/schemas/1.9.0/schema.json",
  "formatter": { "enabled": true, "indentStyle": "space", "indentWidth": 2, "lineWidth": 100 },
  "linter": { "enabled": true, "rules": { "recommended": true } },
  "javascript": { "formatter": { "quoteStyle": "double", "semicolons": "always" } }
}
```

**Step 4: Write `.gitignore`**

```
node_modules/
dist/
*.log
.DS_Store
.env
.env.*
!.env.example
bun.lock
~/.claude/claude-speak/
```

**Step 5: Install deps**

Run: `bun install`
Expected: dependencies installed, `bun.lock` generated.

**Step 6: Commit**

```bash
git add package.json tsconfig.json biome.json .gitignore
git commit -m "chore: scaffold bun + ts + biome"
```

---

### Task 0.2: CLI entrypoint that exits 0

**Files:**
- Create: `bin/claude-speak` (shebang)
- Create: `src/cli/index.ts`
- Create: `test/cli/smoke.test.ts`

**Step 1: Write the failing test**

`test/cli/smoke.test.ts`:
```ts
import { describe, expect, test } from "bun:test";
import { $ } from "bun";

describe("cli smoke", () => {
  test("prints version and exits 0", async () => {
    const proc = await $`bun run src/cli/index.ts --version`.quiet().nothrow();
    expect(proc.exitCode).toBe(0);
    expect(proc.stdout.toString()).toContain("0.0.1");
  });

  test("unknown command exits non-zero with help", async () => {
    const proc = await $`bun run src/cli/index.ts wat`.quiet().nothrow();
    expect(proc.exitCode).not.toBe(0);
    expect(proc.stderr.toString().toLowerCase()).toContain("usage");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test test/cli/smoke.test.ts`
Expected: FAIL — `src/cli/index.ts` does not exist.

**Step 3: Write minimal CLI**

`src/cli/index.ts`:
```ts
#!/usr/bin/env bun
import pkg from "../../package.json" with { type: "json" };

const USAGE = `Usage: claude-speak <command> [options]

Commands:
  test "<text>"   Synthesize and play text (Phase 1)
  --version       Print version
  --help          Print this help`;

function main(argv: string[]): number {
  const [cmd] = argv;
  if (cmd === "--version" || cmd === "-v") {
    console.log(pkg.version);
    return 0;
  }
  if (cmd === "--help" || cmd === "-h" || cmd === undefined) {
    console.log(USAGE);
    return 0;
  }
  console.error(USAGE);
  console.error(`\nUnknown command: ${cmd}`);
  return 1;
}

process.exit(main(process.argv.slice(2)));
```

`bin/claude-speak`:
```bash
#!/usr/bin/env bun
import("../src/cli/index.ts");
```

Make executable:
Run: `chmod +x bin/claude-speak`

**Step 4: Run test to verify it passes**

Run: `bun test test/cli/smoke.test.ts`
Expected: 2 pass.

**Step 5: Commit**

```bash
git add bin/ src/cli/index.ts test/cli/smoke.test.ts
git commit -m "feat(cli): version + help, smoke tests"
```

---

### Task 0.3: Logger utility

**Files:**
- Create: `src/util/log.ts`
- Create: `test/util/log.test.ts`

**Step 1: Write the failing test**

`test/util/log.test.ts`:
```ts
import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createLogger } from "../../src/util/log";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "cs-log-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe("logger", () => {
  test("writes structured json lines", () => {
    const log = createLogger({ file: join(dir, "log") });
    log.info("hello", { foo: 1 });
    log.error("oops", { code: "E_BAD" });
    const lines = readFileSync(join(dir, "log"), "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    const first = JSON.parse(lines[0]!);
    expect(first.level).toBe("info");
    expect(first.msg).toBe("hello");
    expect(first.foo).toBe(1);
    expect(typeof first.ts).toBe("string");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test test/util/log.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement logger**

`src/util/log.ts`:
```ts
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

type Level = "debug" | "info" | "warn" | "error";

export interface Logger {
  debug(msg: string, ctx?: Record<string, unknown>): void;
  info(msg: string, ctx?: Record<string, unknown>): void;
  warn(msg: string, ctx?: Record<string, unknown>): void;
  error(msg: string, ctx?: Record<string, unknown>): void;
}

export function createLogger(opts: { file: string }): Logger {
  mkdirSync(dirname(opts.file), { recursive: true });
  const write = (level: Level, msg: string, ctx?: Record<string, unknown>) => {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...ctx });
    try {
      appendFileSync(opts.file, line + "\n");
    } catch {
      // never throw from logger
    }
  };
  return {
    debug: (m, c) => write("debug", m, c),
    info: (m, c) => write("info", m, c),
    warn: (m, c) => write("warn", m, c),
    error: (m, c) => write("error", m, c),
  };
}
```

**Step 4: Run test to verify it passes**

Run: `bun test test/util/log.test.ts`
Expected: 1 pass.

**Step 5: Commit**

```bash
git add src/util/log.ts test/util/log.test.ts
git commit -m "feat(util): structured json logger"
```

---

## Phase 1 — Parser, Config, ElevenLabs, Audio, `test` command

### Task 1.1: `<speak>` block parser

**Files:**
- Create: `src/hook/parser.ts`
- Create: `test/hook/parser.test.ts`

**Step 1: Write the failing tests**

`test/hook/parser.test.ts`:
```ts
import { describe, expect, test } from "bun:test";
import { extractSpeakBlocks } from "../../src/hook/parser";

describe("extractSpeakBlocks", () => {
  test("returns empty for plain text", () => {
    expect(extractSpeakBlocks("hello world")).toEqual([]);
  });

  test("extracts one block", () => {
    const r = extractSpeakBlocks("before <speak>say this</speak> after");
    expect(r).toEqual([{ text: "say this", start: 7, end: 31 }]);
  });

  test("extracts multiple blocks in order", () => {
    const r = extractSpeakBlocks("<speak>a</speak> mid <speak>b</speak>");
    expect(r.map((b) => b.text)).toEqual(["a", "b"]);
  });

  test("trims whitespace inside blocks", () => {
    expect(extractSpeakBlocks("<speak>   hi  </speak>")[0]?.text).toBe("hi");
  });

  test("handles multiline content", () => {
    const r = extractSpeakBlocks("<speak>line one\nline two</speak>");
    expect(r[0]?.text).toBe("line one\nline two");
  });

  test("ignores malformed tags", () => {
    expect(extractSpeakBlocks("<speak>unclosed")).toEqual([]);
    expect(extractSpeakBlocks("</speak>orphan")).toEqual([]);
  });

  test("ignores nested speak (greedy outer match)", () => {
    const r = extractSpeakBlocks("<speak>outer <speak>inner</speak> tail</speak>");
    expect(r).toHaveLength(1);
    expect(r[0]?.text).toBe("outer <speak>inner");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test test/hook/parser.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement parser**

`src/hook/parser.ts`:
```ts
export interface SpeakBlock {
  text: string;
  start: number;
  end: number;
}

const RE = /<speak>([\s\S]*?)<\/speak>/g;

export function extractSpeakBlocks(input: string): SpeakBlock[] {
  const out: SpeakBlock[] = [];
  for (const m of input.matchAll(RE)) {
    const text = (m[1] ?? "").trim();
    if (text.length === 0) continue;
    out.push({ text, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}
```

**Step 4: Run test to verify it passes**

Run: `bun test test/hook/parser.test.ts`
Expected: 7 pass.

**Step 5: Commit**

```bash
git add src/hook/parser.ts test/hook/parser.test.ts
git commit -m "feat(parser): extract <speak> blocks"
```

---

### Task 1.2: Config schema (zod)

**Files:**
- Create: `src/config/schema.ts`
- Create: `test/config/schema.test.ts`

**Step 1: Write the failing tests**

`test/config/schema.test.ts`:
```ts
import { describe, expect, test } from "bun:test";
import { ConfigSchema, defaultConfig } from "../../src/config/schema";

describe("ConfigSchema", () => {
  test("default config validates", () => {
    expect(() => ConfigSchema.parse(defaultConfig())).not.toThrow();
  });

  test("requires elevenlabs apiKey when provider=elevenlabs", () => {
    const cfg = defaultConfig();
    cfg.providers.elevenlabs.apiKey = "";
    expect(() => ConfigSchema.parse(cfg)).toThrow();
  });

  test("rejects unknown provider id", () => {
    expect(() =>
      ConfigSchema.parse({ ...defaultConfig(), provider: "nope" as never })
    ).toThrow();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test test/config/schema.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement schema**

`src/config/schema.ts`:
```ts
import { z } from "zod";

export const ElevenLabsCfg = z.object({
  apiKey: z.string().min(1, "elevenlabs.apiKey is required"),
  voiceId: z.string().min(1),
  model: z.string().default("eleven_turbo_v2_5"),
});

export const SystemCfg = z.object({
  voice: z.string().default("Yelda"),
});

export const ConfigSchema = z.object({
  enabled: z.boolean().default(true),
  provider: z.enum(["elevenlabs", "system"]),
  providers: z.object({
    elevenlabs: ElevenLabsCfg,
    system: SystemCfg,
  }),
  cache: z.object({
    enabled: z.boolean().default(true),
    maxSizeMb: z.number().int().positive().default(500),
  }),
  queue: z.object({
    interruptOnNewPrompt: z.boolean().default(true),
  }),
  filter: z.object({
    minLength: z.number().int().nonnegative().default(3),
    maxLength: z.number().int().positive().default(1000),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

export function defaultConfig(): Config {
  return {
    enabled: true,
    provider: "elevenlabs",
    providers: {
      elevenlabs: { apiKey: "PLACEHOLDER", voiceId: "21m00Tcm4TlvDq8ikWAM", model: "eleven_turbo_v2_5" },
      system: { voice: "Yelda" },
    },
    cache: { enabled: true, maxSizeMb: 500 },
    queue: { interruptOnNewPrompt: true },
    filter: { minLength: 3, maxLength: 1000 },
  };
}
```

**Step 4: Run test to verify it passes**

Run: `bun test test/config/schema.test.ts`
Expected: 3 pass.

**Step 5: Commit**

```bash
git add src/config/schema.ts test/config/schema.test.ts
git commit -m "feat(config): zod schema + defaults"
```

---

### Task 1.3: Config loader with env interpolation

**Files:**
- Create: `src/config/load.ts`
- Create: `test/config/load.test.ts`

**Step 1: Write the failing tests**

`test/config/load.test.ts`:
```ts
import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../../src/config/load";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "cs-cfg-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); delete process.env.ELEVENLABS_API_KEY; });

describe("loadConfig", () => {
  test("returns defaults when file missing (with env apiKey)", () => {
    process.env.ELEVENLABS_API_KEY = "sk_test_123";
    const cfg = loadConfig({ dir, env: process.env });
    expect(cfg.provider).toBe("elevenlabs");
    expect(cfg.providers.elevenlabs.apiKey).toBe("sk_test_123");
  });

  test("interpolates $VAR from env", () => {
    process.env.ELEVENLABS_API_KEY = "sk_real";
    writeFileSync(join(dir, "config.json"), JSON.stringify({
      enabled: true, provider: "elevenlabs",
      providers: {
        elevenlabs: { apiKey: "$ELEVENLABS_API_KEY", voiceId: "v1", model: "eleven_turbo_v2_5" },
        system: { voice: "Yelda" },
      },
      cache: { enabled: true, maxSizeMb: 500 },
      queue: { interruptOnNewPrompt: true },
      filter: { minLength: 3, maxLength: 1000 },
    }));
    const cfg = loadConfig({ dir, env: process.env });
    expect(cfg.providers.elevenlabs.apiKey).toBe("sk_real");
  });

  test("throws on invalid config", () => {
    writeFileSync(join(dir, "config.json"), JSON.stringify({ provider: "nope" }));
    expect(() => loadConfig({ dir, env: {} })).toThrow();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test test/config/load.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement loader**

`src/config/load.ts`:
```ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ConfigSchema, defaultConfig, type Config } from "./schema";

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

export function loadConfig(opts: { dir: string; env: NodeJS.ProcessEnv }): Config {
  const path = join(opts.dir, "config.json");
  const raw = existsSync(path)
    ? JSON.parse(readFileSync(path, "utf8"))
    : { ...defaultConfig(), providers: { ...defaultConfig().providers,
        elevenlabs: { ...defaultConfig().providers.elevenlabs, apiKey: "$ELEVENLABS_API_KEY" } } };
  const interpolated = interpolate(raw, opts.env);
  return ConfigSchema.parse(interpolated);
}

export function defaultConfigDir(home = process.env.HOME ?? ""): string {
  return join(home, ".claude", "claude-speak");
}
```

**Step 4: Run test to verify it passes**

Run: `bun test test/config/load.test.ts`
Expected: 3 pass.

**Step 5: Commit**

```bash
git add src/config/load.ts test/config/load.test.ts
git commit -m "feat(config): file loader with env interpolation"
```

---

### Task 1.4: Provider interface

**Files:**
- Create: `src/providers/base.ts`

**Step 1: Define interface (no test — pure types)**

`src/providers/base.ts`:
```ts
export interface Voice {
  id: string;
  name: string;
  language?: string;
}

export interface SynthOpts {
  voiceId: string;
  model?: string;
}

export interface TTSProvider {
  readonly id: string;
  synthesize(text: string, opts: SynthOpts): AsyncIterable<Uint8Array>;
  listVoices(): Promise<Voice[]>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = "ProviderError";
  }
}
```

**Step 2: Commit**

```bash
git add src/providers/base.ts
git commit -m "feat(providers): base interface"
```

---

### Task 1.5: ElevenLabs provider (streaming)

**Files:**
- Create: `src/providers/elevenlabs.ts`
- Create: `test/providers/elevenlabs.test.ts`

**Step 1: Write the failing tests**

`test/providers/elevenlabs.test.ts`:
```ts
import { describe, expect, test, beforeEach, afterEach, mock } from "bun:test";
import { ElevenLabsProvider } from "../../src/providers/elevenlabs";

const ORIG_FETCH = globalThis.fetch;
afterEach(() => { globalThis.fetch = ORIG_FETCH; });

function streamResponse(chunks: Uint8Array[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(c) { for (const ch of chunks) c.enqueue(ch); c.close(); },
  });
  return new Response(stream, { status });
}

describe("ElevenLabsProvider", () => {
  test("streams audio chunks from /stream endpoint", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = mock(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return streamResponse([new Uint8Array([1, 2]), new Uint8Array([3, 4])]);
    }) as typeof fetch;

    const p = new ElevenLabsProvider({ apiKey: "sk_test", model: "eleven_turbo_v2_5" });
    const chunks: Uint8Array[] = [];
    for await (const c of p.synthesize("merhaba", { voiceId: "v1" })) chunks.push(c);

    expect(chunks.length).toBe(2);
    expect(chunks[0]).toEqual(new Uint8Array([1, 2]));
    expect(calls[0]?.url).toContain("/v1/text-to-speech/v1/stream");
    expect((calls[0]?.init?.headers as Record<string, string>)["xi-api-key"]).toBe("sk_test");
    const body = JSON.parse(calls[0]?.init?.body as string);
    expect(body.text).toBe("merhaba");
    expect(body.model_id).toBe("eleven_turbo_v2_5");
  });

  test("throws ProviderError on non-2xx", async () => {
    globalThis.fetch = mock(async () => new Response("bad", { status: 401 })) as typeof fetch;
    const p = new ElevenLabsProvider({ apiKey: "x", model: "eleven_turbo_v2_5" });
    const iter = p.synthesize("hi", { voiceId: "v" });
    await expect((async () => { for await (const _ of iter) {} })()).rejects.toThrow(/401/);
  });

  test("listVoices returns parsed voices", async () => {
    globalThis.fetch = mock(async () => new Response(JSON.stringify({
      voices: [{ voice_id: "v1", name: "Rachel", labels: { language: "en" } }],
    }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

    const p = new ElevenLabsProvider({ apiKey: "x", model: "m" });
    const voices = await p.listVoices();
    expect(voices).toEqual([{ id: "v1", name: "Rachel", language: "en" }]);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test test/providers/elevenlabs.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement provider**

`src/providers/elevenlabs.ts`:
```ts
import { ProviderError, type SynthOpts, type TTSProvider, type Voice } from "./base";

export interface ElevenLabsOpts {
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export class ElevenLabsProvider implements TTSProvider {
  readonly id = "elevenlabs";
  private readonly baseUrl: string;

  constructor(private readonly opts: ElevenLabsOpts) {
    this.baseUrl = opts.baseUrl ?? "https://api.elevenlabs.io";
  }

  async *synthesize(text: string, opts: SynthOpts): AsyncIterable<Uint8Array> {
    const url = `${this.baseUrl}/v1/text-to-speech/${opts.voiceId}/stream?output_format=mp3_44100_128`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": this.opts.apiKey,
        "content-type": "application/json",
        accept: "audio/mpeg",
      },
      body: JSON.stringify({ text, model_id: opts.model ?? this.opts.model }),
    });
    if (!res.ok) throw new ProviderError(`ElevenLabs ${res.status}: ${await res.text()}`);
    if (!res.body) throw new ProviderError("ElevenLabs: empty response body");
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) yield value;
    }
  }

  async listVoices(): Promise<Voice[]> {
    const res = await fetch(`${this.baseUrl}/v1/voices`, {
      headers: { "xi-api-key": this.opts.apiKey },
    });
    if (!res.ok) throw new ProviderError(`ElevenLabs voices ${res.status}`);
    const data = (await res.json()) as { voices: Array<{ voice_id: string; name: string; labels?: { language?: string } }> };
    return data.voices.map((v) => ({ id: v.voice_id, name: v.name, language: v.labels?.language }));
  }
}
```

**Step 4: Run test to verify it passes**

Run: `bun test test/providers/elevenlabs.test.ts`
Expected: 3 pass.

**Step 5: Commit**

```bash
git add src/providers/elevenlabs.ts test/providers/elevenlabs.test.ts
git commit -m "feat(providers): elevenlabs streaming"
```

---

### Task 1.6: Audio player (afplay wrapper, async iterable input)

**Files:**
- Create: `src/audio/player.ts`
- Create: `test/audio/player.test.ts`

The player accepts an `AsyncIterable<Uint8Array>`, writes chunks to a temp `.mp3`, and spawns `afplay`. We test with a fake iterable; we don't actually verify audio output (manual test in 1.8).

**Step 1: Write the failing test**

`test/audio/player.test.ts`:
```ts
import { describe, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { playStream } from "../../src/audio/player";

async function* fake(): AsyncIterable<Uint8Array> {
  yield new Uint8Array([0xff, 0xfb, 0x90, 0x44]); // mp3-ish header bytes
  yield new Uint8Array([0x00, 0x00, 0x00, 0x00]);
}

describe("playStream", () => {
  test("writes a temp file and returns its path", async () => {
    const handle = await playStream(fake(), { dryRun: true });
    expect(existsSync(handle.file)).toBe(true);
    expect(statSync(handle.file).size).toBe(8);
    await handle.cleanup();
    expect(existsSync(handle.file)).toBe(false);
  });

  test("dryRun does not spawn afplay", async () => {
    const handle = await playStream(fake(), { dryRun: true });
    expect(handle.pid).toBeUndefined();
    await handle.cleanup();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test test/audio/player.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement player**

`src/audio/player.ts`:
```ts
import { spawn } from "node:child_process";
import { createWriteStream, unlinkSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface PlayHandle {
  file: string;
  pid?: number;
  done: Promise<number>;       // exit code (or 0 in dryRun)
  cleanup(): Promise<void>;
}

export interface PlayOpts {
  dryRun?: boolean;            // skip afplay (for tests)
  command?: string;            // override player binary
}

export async function playStream(
  stream: AsyncIterable<Uint8Array>,
  opts: PlayOpts = {},
): Promise<PlayHandle> {
  const dir = mkdtempSync(join(tmpdir(), "cs-audio-"));
  const file = join(dir, "out.mp3");
  await Bun.write(file, async function* () {
    for await (const chunk of stream) yield chunk;
  }());

  if (opts.dryRun) {
    return {
      file,
      done: Promise.resolve(0),
      cleanup: async () => { try { unlinkSync(file); } catch {} },
    };
  }

  const cmd = opts.command ?? "afplay";
  const child = spawn(cmd, [file], { stdio: "ignore" });
  const done = new Promise<number>((resolve) => {
    child.on("close", (code) => resolve(code ?? 0));
  });
  return {
    file,
    pid: child.pid,
    done,
    cleanup: async () => {
      try { child.kill(); } catch {}
      try { unlinkSync(file); } catch {}
    },
  };
}
```

Note: `Bun.write` accepts an async generator returning chunks — writes them sequentially. Confirmed by Bun docs.

**Step 4: Run test to verify it passes**

Run: `bun test test/audio/player.test.ts`
Expected: 2 pass.

**Step 5: Commit**

```bash
git add src/audio/player.ts test/audio/player.test.ts
git commit -m "feat(audio): mp3 player wrapping afplay"
```

---

### Task 1.7: `claude-speak test "<text>"` command

**Files:**
- Modify: `src/cli/index.ts` (add command routing)
- Create: `src/cli/test.ts`
- Create: `test/cli/test-command.test.ts`

**Step 1: Write the failing test**

`test/cli/test-command.test.ts`:
```ts
import { describe, expect, test, afterEach } from "bun:test";
import { runTestCommand } from "../../src/cli/test";

const ORIG = globalThis.fetch;
afterEach(() => { globalThis.fetch = ORIG; });

describe("test command", () => {
  test("synthesizes and plays (dryRun)", async () => {
    globalThis.fetch = (async () =>
      new Response(new ReadableStream({
        start(c) { c.enqueue(new Uint8Array([1, 2, 3])); c.close(); },
      }))) as typeof fetch;

    const code = await runTestCommand("merhaba", {
      dryRun: true,
      config: {
        provider: "elevenlabs",
        providers: {
          elevenlabs: { apiKey: "x", voiceId: "v1", model: "eleven_turbo_v2_5" },
          system: { voice: "Yelda" },
        },
        enabled: true,
        cache: { enabled: false, maxSizeMb: 1 },
        queue: { interruptOnNewPrompt: true },
        filter: { minLength: 1, maxLength: 1000 },
      },
    });
    expect(code).toBe(0);
  });

  test("returns non-zero when text empty", async () => {
    const code = await runTestCommand("", { dryRun: true } as never);
    expect(code).not.toBe(0);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test test/cli/test-command.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement command**

`src/cli/test.ts`:
```ts
import type { Config } from "../config/schema";
import { ElevenLabsProvider } from "../providers/elevenlabs";
import { playStream } from "../audio/player";

export interface TestOpts {
  config: Config;
  dryRun?: boolean;
}

export async function runTestCommand(text: string, opts: TestOpts): Promise<number> {
  if (!text || text.trim().length === 0) {
    console.error("test: text is required");
    return 2;
  }
  const provCfg = opts.config.providers.elevenlabs;
  const provider = new ElevenLabsProvider({ apiKey: provCfg.apiKey, model: provCfg.model });
  try {
    const stream = provider.synthesize(text, { voiceId: provCfg.voiceId });
    const handle = await playStream(stream, { dryRun: opts.dryRun });
    await handle.done;
    await handle.cleanup();
    return 0;
  } catch (err) {
    console.error("test failed:", (err as Error).message);
    return 1;
  }
}
```

**Step 4: Wire into CLI**

Modify `src/cli/index.ts` — replace the `main` function:
```ts
#!/usr/bin/env bun
import pkg from "../../package.json" with { type: "json" };
import { loadConfig, defaultConfigDir } from "../config/load";
import { runTestCommand } from "./test";

const USAGE = `Usage: claude-speak <command> [options]

Commands:
  test "<text>"   Synthesize and play text
  --version       Print version
  --help          Print this help`;

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  if (cmd === "--version" || cmd === "-v") { console.log(pkg.version); return 0; }
  if (cmd === "--help" || cmd === "-h" || cmd === undefined) { console.log(USAGE); return 0; }
  if (cmd === "test") {
    const text = rest.join(" ");
    const config = loadConfig({ dir: defaultConfigDir(), env: process.env });
    return runTestCommand(text, { config });
  }
  console.error(USAGE);
  console.error(`\nUnknown command: ${cmd}`);
  return 1;
}

process.exit(await main(process.argv.slice(2)));
```

**Step 5: Run all tests**

Run: `bun test`
Expected: all green.

**Step 6: Commit**

```bash
git add src/cli/index.ts src/cli/test.ts test/cli/test-command.test.ts
git commit -m "feat(cli): test command synth+play pipeline"
```

---

### Task 1.8: Manual end-to-end smoke

**Files:** none (manual)

**Step 1: Set env**

```bash
export ELEVENLABS_API_KEY=<real key>
```

**Step 2: Run**

```bash
bun run src/cli/index.ts test "Merhaba, ben Claude. Bu bir test."
```

Expected: ~1–2s after invocation, voice plays through speakers. Exit code 0.

**Step 3: Verify error path**

```bash
unset ELEVENLABS_API_KEY
bun run src/cli/index.ts test "hi"
```

Expected: non-zero exit, error mentions config validation (apiKey required).

**Step 4: Commit nothing** (manual verification only). If issues, fix and add regression tests before continuing.

---

## Phase exit checklist

Before declaring Phase 1 done:

- [ ] `bun test` — all green
- [ ] `bun run biome check .` — clean
- [ ] `bunx tsc --noEmit` — no type errors
- [ ] Manual smoke (Task 1.8) — audible voice
- [ ] No `.env` or API keys committed (`git log -p | grep -i sk_` returns nothing)
- [ ] Files match the design layout from `2026-05-12-claude-speak-design.md`

## What Phase 1 deliberately omits

These are deferred to later phases per the design:

- Hooks (Stop / PostToolUse / UserPromptSubmit) → Phase 2
- Cache → Phase 3
- System (`say`) fallback → Phase 3
- Daemon + queue + interrupt → Phase 4
- `init` wizard, launchd plist → Phase 5
- Multi-session, mute, status → Phase 6

Do not pull these forward unless explicitly approved.
