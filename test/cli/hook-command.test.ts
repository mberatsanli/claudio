import { describe, expect, test } from "bun:test";
import { $ } from "bun";

describe("hook subcommand", () => {
  test("unknown hook subcommand exits 2", async () => {
    const proc = await $`bun run src/cli/index.ts hook nope`.quiet().nothrow();
    expect(proc.exitCode).toBe(2);
  });

  test("stop with empty stdin returns 0 (never blocks)", async () => {
    const proc = await $`echo "" | bun run src/cli/index.ts hook stop`
      .env({ ...process.env, HOME: "/nonexistent-cs-hook-h" })
      .quiet()
      .nothrow();
    expect(proc.exitCode).toBe(0);
  });

  test("stop with malformed JSON returns 0 (silent fail)", async () => {
    const proc = await $`echo "not json" | bun run src/cli/index.ts hook stop`
      .env({ ...process.env, HOME: "/nonexistent-cs-hook-h" })
      .quiet()
      .nothrow();
    expect(proc.exitCode).toBe(0);
  });

  test("generic `hook` (no subcommand) accepted", async () => {
    const proc = await $`echo "" | bun run src/cli/index.ts hook`
      .env({ ...process.env, HOME: "/nonexistent-cs-hook-h" })
      .quiet()
      .nothrow();
    expect(proc.exitCode).toBe(0);
  });

  test("post-tool subcommand accepted", async () => {
    const proc = await $`echo "" | bun run src/cli/index.ts hook post-tool`
      .env({ ...process.env, HOME: "/nonexistent-cs-hook-h" })
      .quiet()
      .nothrow();
    expect(proc.exitCode).toBe(0);
  });
});
