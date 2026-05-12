import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger } from "../../src/util/log";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cs-log-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("logger", () => {
  test("writes structured json lines", () => {
    const log = createLogger({ file: join(dir, "log") });
    log.info("hello", { foo: 1 });
    log.error("oops", { code: "E_BAD" });
    const lines = readFileSync(join(dir, "log"), "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    const first = JSON.parse(lines[0] ?? "");
    expect(first.level).toBe("info");
    expect(first.msg).toBe("hello");
    expect(first.foo).toBe(1);
    expect(typeof first.ts).toBe("string");
  });

  test("ctx cannot clobber structural fields", () => {
    const log = createLogger({ file: join(dir, "log") });
    log.info("real message", {
      ts: "FAKE_TS",
      level: "warn",
      msg: "FAKE_MSG",
      extra: 42,
    } as unknown as Record<string, unknown>);
    const entry = JSON.parse(readFileSync(join(dir, "log"), "utf8").trim());
    expect(entry.level).toBe("info");
    expect(entry.msg).toBe("real message");
    expect(entry.ts).not.toBe("FAKE_TS");
    expect(entry.extra).toBe(42);
  });

  test("does not throw on circular ctx", () => {
    const log = createLogger({ file: join(dir, "log") });
    const circ: Record<string, unknown> = { name: "loop" };
    circ.self = circ;
    expect(() => log.info("hello", circ)).not.toThrow();
    const entry = JSON.parse(readFileSync(join(dir, "log"), "utf8").trim());
    expect(entry.level).toBe("info");
    expect(entry.msg).toBe("hello");
    expect(entry.log_serialize_failed).toBe(true);
  });

  test("does not throw when log dir cannot be created", () => {
    expect(() => createLogger({ file: "/nonexistent-readonly-root-cs/log" })).not.toThrow();
  });
});
