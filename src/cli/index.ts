#!/usr/bin/env bun
import pkg from "../../package.json" with { type: "json" };
import { defaultConfigDir, loadConfig } from "../config/load";
import { runTestCommand } from "./test";

const USAGE = `Usage: claude-speak <command> [options]

Commands:
  test "<text>"   Synthesize and play text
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
    const config = loadConfig({ dir: defaultConfigDir(), env: process.env });
    return runTestCommand(text, { config });
  }
  console.error(USAGE);
  console.error(`\nUnknown command: ${cmd}`);
  return 1;
}

process.exit(await main(process.argv.slice(2)));
