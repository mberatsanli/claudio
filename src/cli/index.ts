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
