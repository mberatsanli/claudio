# claude-speak Phase 2 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Install a Stop hook into `~/.claude/settings.json` so that after every Claude Code turn, claude-speak reads the transcript, extracts `<speak>` blocks from the last assistant message, synthesizes them via ElevenLabs, and plays them through a detached `afplay` so Claude's UI doesn't block.

**Architecture:** Single binary (`claude-speak`) gains two subcommands. `claude-speak hook stop` reads Claude Code's Stop-hook JSON payload from stdin, finds `transcript_path`, scans the JSONL transcript for the last assistant message, runs the Phase 1 parser, and for each speak block kicks off a synth → temp file → `spawn(afplay, …, {detached: true, stdio: "ignore"}); unref()`. The hook process exits in <300ms once spawns are detached; audio finishes playing in the background. `claude-speak install` non-destructively merges the hook entry into `~/.claude/settings.json` and writes a starter `~/.claude/claude-speak/config.json` if missing.

**Tech Stack:** Bun + TS strict, zod (already in deps). No new runtime deps. Phase 4 will replace the detached-spawn pattern with a proper daemon for queuing and interruption — Phase 2 deliberately ships the simpler approach so a real user can dogfood TTS today.

**Reference:** `docs/plans/2026-05-12-claude-speak-design.md` (overall design), `docs/plans/2026-05-12-claude-speak-phase-0-1.md` (Phase 1 outputs we depend on).

**Out of scope for Phase 2** (per design doc): daemon, queue, interrupt on `UserPromptSubmit`, system-`say` fallback, cache, `init` wizard, multi-session isolation. All come in later phases.

---

## Phase 2 — Hook integration

### Task 2.1: Claude Code Stop-hook payload schema

**Files:**
- Create: `src/hook/payload.ts`
- Create: `test/hook/payload.test.ts`

**Step 1: Capture the real payload shape**

Per Claude Code docs, the Stop hook receives JSON on stdin with at least:
- `session_id: string`
- `transcript_path: string` (absolute path to JSONL transcript)
- `hook_event_name: "Stop"`
- `stop_hook_active: boolean`

The schema must accept extra fields (Claude Code may add them; we don't want to break on a new key). Use zod `.passthrough()` (NOT `.strict()` — opposite of the config schema, because the SENDER is upstream).

**Step 2: Write the failing test**

`test/hook/payload.test.ts`:
```ts
import { describe, expect, test } from "bun:test";
import { StopHookPayload } from "../../src/hook/payload";

describe("StopHookPayload", () => {
  test("accepts the minimum required shape", () => {
    const p = StopHookPayload.parse({
      session_id: "abc",
      transcript_path: "/tmp/t.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    expect(p.session_id).toBe("abc");
    expect(p.transcript_path).toBe("/tmp/t.jsonl");
  });

  test("rejects wrong hook_event_name", () => {
    expect(() =>
      StopHookPayload.parse({
        session_id: "x",
        transcript_path: "/tmp/t",
        hook_event_name: "PreToolUse",
        stop_hook_active: false,
      }),
    ).toThrow();
  });

  test("accepts extra unknown keys (passthrough)", () => {
    const p = StopHookPayload.parse({
      session_id: "x",
      transcript_path: "/tmp/t",
      hook_event_name: "Stop",
      stop_hook_active: false,
      future_field: "ignored",
    });
    expect((p as Record<string, unknown>).future_field).toBe("ignored");
  });

  test("rejects missing required keys", () => {
    expect(() => StopHookPayload.parse({ session_id: "x" })).toThrow();
  });
});
```

**Step 3: Run test to verify it fails**
Run: `bun test test/hook/payload.test.ts`
Expected: FAIL — module not found.

**Step 4: Implement**

`src/hook/payload.ts`:
```ts
import { z } from "zod";

export const StopHookPayload = z
  .object({
    session_id: z.string().min(1),
    transcript_path: z.string().min(1),
    hook_event_name: z.literal("Stop"),
    stop_hook_active: z.boolean(),
  })
  .passthrough();

export type StopHookPayload = z.infer<typeof StopHookPayload>;
```

**Step 5: Run test to verify it passes**
Run: `bun test test/hook/payload.test.ts` → 4 pass.

**Step 6: Commit**
```
git add src/hook/payload.ts test/hook/payload.test.ts
git commit -m "feat(hook): stop-hook payload schema"
```

---

### Task 2.2: Transcript reader

**Files:**
- Create: `src/hook/transcript.ts`
- Create: `test/hook/transcript.test.ts`

Claude Code transcripts are JSONL — one JSON object per line. Each line has a `type` field; assistant turns have `type: "assistant"` and a `message` field whose shape is `{role: "assistant", content: Array<{type: "text", text: string} | …>}`. We want the most recent assistant message's concatenated text content (only `type: "text"` parts — ignore tool_use, etc.).

**Step 1: Write the failing tests**

`test/hook/transcript.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readLastAssistantMessage } from "../../src/hook/transcript";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-tx-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeTranscript(lines: object[]): string {
  const path = join(dir, "t.jsonl");
  writeFileSync(path, lines.map((l) => JSON.stringify(l)).join("\n"));
  return path;
}

describe("readLastAssistantMessage", () => {
  test("returns null when file empty", () => {
    const path = makeTranscript([]);
    expect(readLastAssistantMessage(path)).toBeNull();
  });

  test("returns last assistant text content", () => {
    const path = makeTranscript([
      { type: "user", message: { role: "user", content: "hi" } },
      {
        type: "assistant",
        message: { role: "assistant", content: [{ type: "text", text: "hello there" }] },
      },
    ]);
    expect(readLastAssistantMessage(path)).toBe("hello there");
  });

  test("concatenates multiple text parts", () => {
    const path = makeTranscript([
      {
        type: "assistant",
        message: {
          role: "assistant",
          content: [
            { type: "text", text: "part one. " },
            { type: "tool_use", id: "x", name: "Bash", input: {} },
            { type: "text", text: "part two." },
          ],
        },
      },
    ]);
    expect(readLastAssistantMessage(path)).toBe("part one. part two.");
  });

  test("ignores user and system entries when picking last", () => {
    const path = makeTranscript([
      {
        type: "assistant",
        message: { role: "assistant", content: [{ type: "text", text: "first" }] },
      },
      { type: "user", message: { role: "user", content: "follow-up" } },
    ]);
    expect(readLastAssistantMessage(path)).toBe("first");
  });

  test("returns null when no assistant messages", () => {
    const path = makeTranscript([{ type: "user", message: { role: "user", content: "hi" } }]);
    expect(readLastAssistantMessage(path)).toBeNull();
  });

  test("returns null when file does not exist", () => {
    expect(readLastAssistantMessage(join(dir, "missing.jsonl"))).toBeNull();
  });

  test("skips malformed lines silently", () => {
    const path = join(dir, "t.jsonl");
    writeFileSync(
      path,
      [
        "not json at all",
        JSON.stringify({
          type: "assistant",
          message: { role: "assistant", content: [{ type: "text", text: "ok" }] },
        }),
      ].join("\n"),
    );
    expect(readLastAssistantMessage(path)).toBe("ok");
  });
});
```

**Step 2: Run test to verify it fails**
Run: `bun test test/hook/transcript.test.ts` → FAIL (module not found)

**Step 3: Implement**

`src/hook/transcript.ts`:
```ts
import { existsSync, readFileSync } from "node:fs";

interface AssistantContent {
  type: string;
  text?: string;
}

interface TranscriptLine {
  type?: string;
  message?: {
    role?: string;
    content?: AssistantContent[] | string;
  };
}

export function readLastAssistantMessage(path: string): string | null {
  if (!existsSync(path)) return null;
  const raw = readFileSync(path, "utf8");
  const lines = raw.split("\n").filter((l) => l.length > 0);
  let last: string | null = null;
  for (const line of lines) {
    let parsed: TranscriptLine;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (parsed.type !== "assistant") continue;
    const content = parsed.message?.content;
    if (typeof content === "string") {
      last = content;
      continue;
    }
    if (Array.isArray(content)) {
      const text = content
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text ?? "")
        .join("");
      if (text.length > 0) last = text;
    }
  }
  return last;
}
```

**Step 4: Run test to verify it passes** → 7 pass.

**Step 5: Commit**
```
git add src/hook/transcript.ts test/hook/transcript.test.ts
git commit -m "feat(hook): transcript reader for last assistant message"
```

---

### Task 2.3: Stop-hook orchestrator (sync synth + detached play)

**Files:**
- Create: `src/hook/stop.ts`
- Create: `test/hook/stop.test.ts`

The orchestrator's job: given a parsed payload + injected dependencies (provider, player, parser, transcriptReader, logger), it must:
1. Read the last assistant message.
2. Extract `<speak>` blocks.
3. For each block: synth via provider, write to temp file, play detached.
4. Return an exit code (0 always — TTS errors are logged, never block Claude).

Dependency injection makes it testable without real I/O.

**Step 1: Write the failing tests**

`test/hook/stop.test.ts`:
```ts
import { describe, expect, mock, test } from "bun:test";
import { runStopHook } from "../../src/hook/stop";

function fakeStream(bytes: number[]): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new Uint8Array(bytes);
  })();
}

describe("runStopHook", () => {
  test("returns 0 when no assistant message", async () => {
    const synth = mock(() => fakeStream([1]));
    const play = mock(async () => ({ file: "/tmp/x", done: Promise.resolve(0), cleanup: async () => {} }));
    const code = await runStopHook({
      payload: { session_id: "s", transcript_path: "/tmp/missing", hook_event_name: "Stop", stop_hook_active: false },
      deps: {
        readTranscript: () => null,
        synthesize: synth as never,
        play: play as never,
        log: { debug() {}, info() {}, warn() {}, error() {} },
      },
    });
    expect(code).toBe(0);
    expect(synth).not.toHaveBeenCalled();
  });

  test("synthesizes and plays each speak block", async () => {
    const synth = mock(() => fakeStream([0]));
    const play = mock(async () => ({ file: "/tmp/x", done: Promise.resolve(0), cleanup: async () => {} }));
    const code = await runStopHook({
      payload: { session_id: "s", transcript_path: "/tmp/t", hook_event_name: "Stop", stop_hook_active: false },
      deps: {
        readTranscript: () => "before <speak>one</speak> mid <speak>two</speak> tail",
        synthesize: synth as never,
        play: play as never,
        log: { debug() {}, info() {}, warn() {}, error() {} },
      },
    });
    expect(code).toBe(0);
    expect(synth).toHaveBeenCalledTimes(2);
    expect(play).toHaveBeenCalledTimes(2);
  });

  test("returns 0 even when synth throws (silent fail)", async () => {
    const synth = mock(() => {
      throw new Error("upstream 500");
    });
    const play = mock(async () => ({ file: "/tmp/x", done: Promise.resolve(0), cleanup: async () => {} }));
    let logged = false;
    const code = await runStopHook({
      payload: { session_id: "s", transcript_path: "/tmp/t", hook_event_name: "Stop", stop_hook_active: false },
      deps: {
        readTranscript: () => "<speak>boom</speak>",
        synthesize: synth as never,
        play: play as never,
        log: {
          debug() {}, info() {}, warn() {},
          error() { logged = true; },
        },
      },
    });
    expect(code).toBe(0);
    expect(logged).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails** → 3 fail (module not found).

**Step 3: Implement**

`src/hook/stop.ts`:
```ts
import type { Logger } from "../util/log";
import { extractSpeakBlocks } from "./parser";
import type { StopHookPayload } from "./payload";

export interface StopHookDeps {
  readTranscript: (path: string) => string | null;
  synthesize: (text: string) => AsyncIterable<Uint8Array>;
  play: (stream: AsyncIterable<Uint8Array>) => Promise<{ file: string; done: Promise<number>; cleanup: () => Promise<void> }>;
  log: Logger;
}

export interface RunStopHookOpts {
  payload: StopHookPayload;
  deps: StopHookDeps;
}

export async function runStopHook({ payload, deps }: RunStopHookOpts): Promise<number> {
  const message = deps.readTranscript(payload.transcript_path);
  if (!message) {
    deps.log.debug("no assistant message", { transcript_path: payload.transcript_path });
    return 0;
  }
  const blocks = extractSpeakBlocks(message);
  if (blocks.length === 0) {
    deps.log.debug("no speak blocks", { session_id: payload.session_id });
    return 0;
  }
  for (const block of blocks) {
    try {
      const stream = deps.synthesize(block.text);
      const handle = await deps.play(stream);
      void handle.done.then(() => handle.cleanup()).catch(() => {});
    } catch (err) {
      deps.log.error("speak block failed", { message: (err as Error).message, text: block.text.slice(0, 80) });
    }
  }
  return 0;
}
```

**Step 4: Run test to verify it passes** → 3 pass.

**Step 5: Commit**
```
git add src/hook/stop.ts test/hook/stop.test.ts
git commit -m "feat(hook): stop-hook orchestrator with silent-fail policy"
```

---

### Task 2.4: Wire `claude-speak hook stop` subcommand

**Files:**
- Modify: `src/cli/index.ts`
- Create: `src/cli/hook.ts`
- Create: `test/cli/hook-command.test.ts`

`src/cli/hook.ts` exposes `runHookSubcommand(name: string)`. For "stop" it reads stdin to EOF, parses via `StopHookPayload`, builds the real deps (ElevenLabsProvider, playStream with detached: true via a new player option, file transcript reader), calls `runStopHook`, and returns 0.

**Important player change:** the existing `playStream` does `spawn(afplay, [file], {stdio: "ignore"})` — but it's not detached, so when the hook process exits, the OS may kill afplay too on some shells. Add a `detached?: boolean` opt that does `spawn(..., { detached: true, stdio: "ignore" }); child.unref();`. Update `src/audio/player.ts` accordingly with a one-test addition.

**Step 1: Add `detached` option to player** — modify `src/audio/player.ts`, add a test that asserts a returned `handle.detached === true` when the option is set. Implementation:
```ts
const child = spawn(cmd, [file], {
  stdio: "ignore",
  detached: opts.detached === true,
});
if (opts.detached) child.unref();
```

**Step 2: Implement `src/cli/hook.ts`**

```ts
import { createLogger } from "../util/log";
import { defaultConfigDir, loadConfig } from "../config/load";
import { ElevenLabsProvider } from "../providers/elevenlabs";
import { playStream } from "../audio/player";
import { runStopHook } from "../hook/stop";
import { StopHookPayload } from "../hook/payload";
import { readLastAssistantMessage } from "../hook/transcript";
import { join } from "node:path";

async function readStdin(): Promise<string> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of Bun.stdin.stream()) chunks.push(chunk);
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function runHookSubcommand(name: string): Promise<number> {
  if (name !== "stop") {
    console.error(`unknown hook: ${name}`);
    return 2;
  }
  const log = createLogger({ file: join(defaultConfigDir(), "log") });
  try {
    const raw = await readStdin();
    const payload = StopHookPayload.parse(JSON.parse(raw));
    const config = loadConfig({ dir: defaultConfigDir(), env: process.env });
    const provCfg = config.providers.elevenlabs;
    const provider = new ElevenLabsProvider({ apiKey: provCfg.apiKey, model: provCfg.model });
    return await runStopHook({
      payload,
      deps: {
        readTranscript: readLastAssistantMessage,
        synthesize: (text) => provider.synthesize(text, { voiceId: provCfg.voiceId }),
        play: (stream) => playStream(stream, { detached: true }),
        log,
      },
    });
  } catch (err) {
    log.error("hook stop failed", { message: (err as Error).message });
    return 0; // never block Claude
  }
}
```

**Step 3: Modify `src/cli/index.ts`** — add `hook` routing:
```ts
if (cmd === "hook") {
  const sub = rest[0] ?? "";
  return runHookSubcommand(sub);
}
```

**Step 4: Test**

`test/cli/hook-command.test.ts`:
```ts
import { describe, expect, test } from "bun:test";
import { $ } from "bun";

describe("hook subcommand", () => {
  test("unknown subcommand exits 2", async () => {
    const proc = await $`bun run src/cli/index.ts hook nope`.quiet().nothrow();
    expect(proc.exitCode).toBe(2);
  });

  test("stop with empty stdin returns 0 (never blocks)", async () => {
    const proc = await $`echo "" | bun run src/cli/index.ts hook stop`
      .env({ ...process.env, HOME: "/nonexistent-cs-hook" })
      .quiet()
      .nothrow();
    expect(proc.exitCode).toBe(0);
  });
});
```

**Step 5: Commit**
```
git add src/audio/player.ts src/cli/hook.ts src/cli/index.ts test/audio/player.test.ts test/cli/hook-command.test.ts
git commit -m "feat(cli): hook stop subcommand with detached playback"
```

---

### Task 2.5: `claude-speak install`

**Files:**
- Create: `src/cli/install.ts`
- Create: `test/cli/install.test.ts`
- Modify: `src/cli/index.ts`

`install` merges into `~/.claude/settings.json` (creating it if missing) under the `hooks.Stop` array. Non-destructive: preserves existing hooks, only adds ours if not already present. Also writes `~/.claude/claude-speak/config.json` template if missing.

Settings format expected by Claude Code (per docs):
```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "claude-speak hook stop" }
        ]
      }
    ]
  }
}
```

Implementation reads, parses (or starts from `{}`), ensures the path exists, dedupes by command string, writes back with 2-space indent.

**Step 1: Write tests**

`test/cli/install.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    writeFileSync(
      join(mkdtempSync(join(home, "_seed-")), "settings.json"),
      JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "other" }] }] } }),
    );
    // (simpler setup: write directly to ~/.claude/settings.json)
    const settingsPath = join(home, ".claude", "settings.json");
    // ensure .claude dir
    installHook({ home, command: "claude-speak hook stop" });
    // first install ran; now seed an unrelated PreToolUse and re-install
    const seeded = JSON.parse(readFileSync(settingsPath, "utf8"));
    seeded.hooks.PreToolUse = [{ hooks: [{ type: "command", command: "other" }] }];
    writeFileSync(settingsPath, JSON.stringify(seeded));
    installHook({ home, command: "claude-speak hook stop" });
    const out = JSON.parse(readFileSync(settingsPath, "utf8"));
    expect(out.hooks.PreToolUse[0].hooks[0].command).toBe("other");
    expect(out.hooks.Stop).toHaveLength(1); // not duplicated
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
});
```

**Step 2: Implement**

`src/cli/install.ts`:
```ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface HookEntry {
  hooks: { type: "command"; command: string }[];
}
interface Settings {
  hooks?: { Stop?: HookEntry[]; [k: string]: HookEntry[] | undefined };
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
  installHook({ home, command: "claude-speak hook stop" });
  console.log(`Installed Stop hook into ${join(home, ".claude", "settings.json")}`);
  console.log(`Config template at ${join(home, ".claude", "claude-speak", "config.json")}`);
  console.log("");
  console.log("Next: set ELEVENLABS_API_KEY in your environment, then restart Claude Code.");
  return 0;
}
```

**Step 3: Wire CLI route** in `src/cli/index.ts`:
```ts
if (cmd === "install") return runInstallCommand();
```

**Step 4: Update USAGE** in `src/cli/index.ts` to include both new commands.

**Step 5: Run all checks** → 40+ tests pass, biome + tsc clean.

**Step 6: Commit**
```
git add src/cli/install.ts src/cli/index.ts test/cli/install.test.ts
git commit -m "feat(cli): install command merges Stop hook + writes config template"
```

---

### Task 2.6: Manual end-to-end smoke (user-driven)

**Steps for the user:**
1. `bun run src/cli/index.ts install`
2. Verify `~/.claude/settings.json` got a Stop hook entry
3. Set `ELEVENLABS_API_KEY` in your shell
4. **Crucial:** the hook command `claude-speak hook stop` must be on PATH. Either:
   - `bun link` from this repo (registers `claude-speak` globally), OR
   - Manually edit settings.json to use `bun /Users/melih/Projects/claude-speak/bin/claude-speak hook stop` (absolute path)
5. Open a NEW Claude Code session
6. Ask Claude: "Embed `<speak>merhaba dünya</speak>` in your next reply for me to test the TTS hook."
7. Confirm: after Claude's reply ends, you hear "merhaba dünya" through speakers
8. Check log: `cat ~/.claude/claude-speak/log` — should have entries for any errors

If audio doesn't play but log shows successful synthesis, check that `afplay` is on PATH (`which afplay` → `/usr/bin/afplay`).

---

## Phase exit checklist

- [ ] `bun test` — all green (target: ~45 tests)
- [ ] `bun run biome check .` — clean
- [ ] `bunx tsc --noEmit` — clean
- [ ] Manual smoke (Task 2.6) — audible voice on `<speak>` block in a real Claude Code session
- [ ] `~/.claude/settings.json` was modified non-destructively
- [ ] `~/.claude/claude-speak/log` has hook activity entries

## Phase 2 deliberately omits (deferred to later)

- Daemon-backed queue and interruption (Phase 4)
- `UserPromptSubmit` hook for cancelling in-flight audio (Phase 4)
- System `say` fallback when ElevenLabs unavailable (Phase 3)
- Audio cache to deduplicate identical speak blocks (Phase 3)
- Voice/provider switching via env var per-project (Phase 6)
- launchd / persistence of daemon (Phase 5)
