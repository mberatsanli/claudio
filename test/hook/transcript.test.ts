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

  test("returns last assistant entry with text + uuid", () => {
    const path = makeTranscript([
      { type: "user", message: { role: "user", content: "hi" } },
      {
        type: "assistant",
        uuid: "u-1",
        message: { role: "assistant", content: [{ type: "text", text: "hello there" }] },
      },
    ]);
    expect(readLastAssistantMessage(path)).toEqual({ text: "hello there", uuid: "u-1" });
  });

  test("concatenates multiple text parts", () => {
    const path = makeTranscript([
      {
        type: "assistant",
        uuid: "u-2",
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
    expect(readLastAssistantMessage(path)).toEqual({ text: "part one. part two.", uuid: "u-2" });
  });

  test("ignores user and system entries when picking last", () => {
    const path = makeTranscript([
      {
        type: "assistant",
        uuid: "u-3",
        message: { role: "assistant", content: [{ type: "text", text: "first" }] },
      },
      { type: "user", message: { role: "user", content: "follow-up" } },
    ]);
    expect(readLastAssistantMessage(path)).toEqual({ text: "first", uuid: "u-3" });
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
          uuid: "u-4",
          message: { role: "assistant", content: [{ type: "text", text: "ok" }] },
        }),
      ].join("\n"),
    );
    expect(readLastAssistantMessage(path)).toEqual({ text: "ok", uuid: "u-4" });
  });

  test("skips assistant entries missing uuid", () => {
    const path = makeTranscript([
      {
        type: "assistant",
        message: { role: "assistant", content: [{ type: "text", text: "no-uuid" }] },
      },
    ]);
    expect(readLastAssistantMessage(path)).toBeNull();
  });

  test("returns the LATEST assistant uuid when multiple turns exist", () => {
    const path = makeTranscript([
      {
        type: "assistant",
        uuid: "u-a",
        message: { role: "assistant", content: [{ type: "text", text: "older" }] },
      },
      { type: "user", message: { role: "user", content: "?" } },
      {
        type: "assistant",
        uuid: "u-b",
        message: { role: "assistant", content: [{ type: "text", text: "newer" }] },
      },
    ]);
    expect(readLastAssistantMessage(path)).toEqual({ text: "newer", uuid: "u-b" });
  });
});
