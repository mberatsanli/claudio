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

  test("test with no args exits 2 with friendly message", async () => {
    const proc = await $`bun run src/cli/index.ts test`.quiet().nothrow();
    expect(proc.exitCode).toBe(2);
    expect(proc.stderr.toString()).toContain("text is required");
  });

  test("test with missing api key exits 1 with clean config error", async () => {
    const proc = await $`bun run src/cli/index.ts test "hello"`
      .env({ ...process.env, ELEVENLABS_API_KEY: "", HOME: "/nonexistent-cs-test-home" })
      .quiet()
      .nothrow();
    expect(proc.exitCode).toBe(1);
    expect(proc.stderr.toString().toLowerCase()).toContain("config error");
  });
});
