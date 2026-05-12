# claude-speak — Design

**Status:** Approved for implementation
**Date:** 2026-05-12

## Goal

A Claude Code companion that speaks aloud — but only the parts Claude marks
for speech, not the entire transcript. Claude is responsible for deciding what
is worth hearing (summaries, key results, status), and the system plays it
through a pluggable TTS provider. Auto-active on every Claude Code session
after a one-time install.

## How Claude marks speech

Inline `<speak>...</speak>` blocks inside the assistant message.

```
Reading the file… 3 functions defined, all small.
<speak>Okudum, üç fonksiyon var, hepsi kısa.</speak>
```

The user still sees the full message; only the tagged region is spoken.
Multiple blocks per message allowed — queued in order.

Rejected alternatives:
- Bash `speak "..."` command → permission prompts every turn
- MCP tool → heaviest setup, no real benefit over inline tags

## Flow

```
User prompt
  → UserPromptSubmit hook → daemon: INTERRUPT(sessionId)
  → Claude responds, embedding <speak> blocks
  → PostToolUse hooks fire between tools → daemon: SPEAK(block)
  → Stop hook at end of turn → daemon: SPEAK(remaining blocks)
  → Daemon: synth (streaming) → cache → play, sequential per session
```

PostToolUse + Stop together give a streaming-like feel — blocks written
mid-turn play as soon as a tool boundary appears, not only at the end.

## Components

### Hook entrypoints (`src/hook/`)
- `stop.ts` — reads transcript, extracts last assistant message's unplayed `<speak>` blocks, sends to daemon
- `post-tool.ts` — same, but fires between tool calls for streaming feel
- `user-prompt.ts` — sends INTERRUPT to daemon (new prompt = old audio is stale)
- `parser.ts` — pulls `<speak>` blocks; tracks "last played offset" per session to avoid replays

Hooks must exit fast (~5ms target). They only send IPC; daemon does the work.

### Daemon (`src/daemon/`)
Long-running process, started by launchd on login.

- Unix socket at `~/.claude/claude-speak/sock`
- Per-session FIFO queue (sessionId from Claude Code hook payload)
- One child `afplay` (macOS) at a time per session
- INTERRUPT clears that session's queue and kills its current player
- New sessions get independent queues — multiple Claude windows don't interfere

IPC schema (zod-validated):
```ts
type Msg =
  | { type: "SPEAK"; sessionId: string; text: string; voiceId?: string }
  | { type: "INTERRUPT"; sessionId: string }
  | { type: "MUTE" } | { type: "UNMUTE" }
  | { type: "STATUS" }
```

Fallback when daemon is absent: hook does sync synth + background `afplay &`.
Works, but no interrupt or queue. `claude-speak init` installs the daemon
properly via launchd.

### Provider interface (`src/providers/base.ts`)
```ts
interface TTSProvider {
  id: string
  synthesize(text: string, opts: SynthOpts): AsyncIterable<Uint8Array>
  listVoices(): Promise<Voice[]>
  validateConfig(cfg: unknown): Result
}
```

`AsyncIterable<Uint8Array>` so streaming providers (ElevenLabs) can start
playback on first chunk (~300ms) instead of waiting for full audio.

**ElevenLabs first:** `/v1/text-to-speech/{voice_id}/stream`, model
`eleven_turbo_v2_5` (Turkish support, low latency), output `mp3_44100_128`.

**System fallback:** macOS `say` command. Works offline, free, terrible quality.
Used when no API key or provider errors out.

Future providers: OpenAI, Cartesia, Deepgram — same interface, drop-in.

### Cache (`src/cache/disk.ts`)
Hash `(text + voiceId + providerId + model)` → mp3 file in
`~/.claude/claude-speak/cache/`. LRU eviction at configurable size cap.

ElevenLabs is metered; repeated identical summaries should not re-bill.

### Config (`src/config/`)
File: `~/.claude/claude-speak/config.json`. Zod schema. Env var interpolation
for secrets (`"$ELEVENLABS_API_KEY"` resolved at load time, never written
plaintext). Env vars override config; project-local `.envrc` can swap voice.

```jsonc
{
  "enabled": true,
  "provider": "elevenlabs",
  "providers": {
    "elevenlabs": {
      "apiKey": "$ELEVENLABS_API_KEY",
      "voiceId": "21m00Tcm4TlvDq8ikWAM",
      "model": "eleven_turbo_v2_5"
    },
    "system": { "voice": "Yelda" }
  },
  "cache": { "enabled": true, "maxSizeMb": 500 },
  "queue": { "interruptOnNewPrompt": true },
  "filter": { "minLength": 3, "maxLength": 1000 }
}
```

### CLI (`bin/claude-speak`)
- `init` — wizard: prompts for ElevenLabs key, picks voice, writes config,
  installs hooks into `~/.claude/settings.json`, installs launchd plist
- `config [get|set] <key> [value]`
- `voices` — lists current provider's voices
- `test "<text>"` — synth + play one shot, for sanity checks
- `stop` — daemon INTERRUPT (current session, all sessions with `--all`)
- `mute` / `unmute`
- `status` — daemon health, queue depth per session
- `logs` — tail `~/.claude/claude-speak/log`

## Runtime choice: Bun

Hooks fire every turn. Node cold start is ~150ms; Bun is ~30ms. The delta
is felt — Bun. Pure TypeScript, no transpile step in dev.

## Failure policy

TTS errors **never** block Claude. All failures swallow + log. Worst case:
silence. Daemon crash: hooks degrade to sync fallback. Provider down: try
configured `fallback` provider chain, then system `say`, then silence.

## Phase plan

| Phase | Goal | Done when |
|---|---|---|
| 0 | Bun + TS scaffold, lint, test runner | `bun test` green on empty suite, CLI exits 0 |
| 1 | Parser + ElevenLabs provider (no hooks, no daemon) | `claude-speak test "merhaba"` plays audio |
| 2 | Stop hook + sync playback | `<speak>` in real Claude session reads aloud |
| 3 | Cache + system fallback | Repeat plays instantly; no API key → `say` works |
| 4 | Daemon + queue + interrupt | New prompt cuts audio; multi-block sequential |
| 5 | `init` wizard + launchd plist | Fresh machine: one command → fully working |
| 6 | Multi-session, mute, status CLI | Two Claude windows independent; mute toggles silence |

MVP is Phase 2. After that the user can dogfood; remaining phases are polish.

## Out of scope (for now)

- Windows / Linux support (macOS-first)
- Voice cloning, SSML, emotion tags
- Web UI / settings GUI
- Per-project config files (env vars cover this)
- Hotkey mute (faz 2 idea)
- Keychain-backed API keys (faz 2 idea)
