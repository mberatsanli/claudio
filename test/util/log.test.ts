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
});
