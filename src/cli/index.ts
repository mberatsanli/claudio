#!/usr/bin/env bun
import pkg from "../../package.json" with { type: "json" };
import { defaultConfigDir, loadConfig } from "../config/load";
import type { Config } from "../config/schema";
import { runConfigureCommand } from "./configure";
import { runHookSubcommand } from "./hook";
import { runInstallCommand } from "./install";
import { runStopCommand } from "./stop";
import { runTestCommand } from "./test";
import { runMuteCommand, runUnmuteCommand } from "./toggle";

const USAGE = `Usage: claudio <command> [options]

Commands:
  test "<text>"   Synthesize and play text
  hook            Run as Claude Code hook (reads stdin)
  install         Add Stop + PostToolUse hooks to ~/.claude/settings.json
  configure       Interactive TUI to change provider/voice/streaming
  stop            Stop currently-playing claudio audio (one-shot)
  mute            Disable all future audio (sets enabled=false)
  unmute          Re-enable audio (sets enabled=true)
  --version       Print version
  --help          Print this help`;

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  if (cmd === "--version" || cmd === "-v") {
    console.log(pkg.version);
    return 0;
  }
  if (cmd === "--help" || cmd === "-h" || cmd === undefined) {
    console.log(USAGE);
    return 0;
  }
  if (cmd === "test") {
    const text = rest.join(" ");
    if (!text || text.trim().length === 0) {
      console.error("test: text is required");
      console.error(`\n${USAGE}`);
      return 2;
    }
    let config: Config;
    try {
      config = loadConfig({ dir: defaultConfigDir(), env: process.env });
    } catch (err) {
      console.error("config error:", (err as Error).message);
      return 1;
    }
    return runTestCommand(text, { config });
  }
  if (cmd === "hook") {
    const sub = rest[0] ?? "";
    return runHookSubcommand(sub);
  }
  if (cmd === "install") return runInstallCommand();
  if (cmd === "stop") return runStopCommand();
  if (cmd === "mute") return runMuteCommand();
  if (cmd === "unmute") return runUnmuteCommand();
  if (cmd === "configure") return runConfigureCommand();
  console.error(USAGE);
  console.error(`\nUnknown command: ${cmd}`);
  return 1;
}

process.exit(await main(process.argv.slice(2)));
