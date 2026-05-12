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
  try {
    mkdirSync(dirname(opts.file), { recursive: true });
  } catch {
    // never throw from logger construction; appendFileSync below will silently no-op
  }
  const write = (level: Level, msg: string, ctx?: Record<string, unknown>) => {
    const { ts: _ts, level: _level, msg: _msg, ...safe } = ctx ?? {};
    const ts = new Date().toISOString();
    let line: string;
    try {
      line = JSON.stringify({ ts, level, msg, ...safe });
    } catch {
      line = JSON.stringify({ ts, level, msg, log_serialize_failed: true });
    }
    try {
      appendFileSync(opts.file, `${line}\n`);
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
