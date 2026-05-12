import { describe, expect, test } from "bun:test";
import { extractSpeakBlocks } from "../../src/hook/parser";

describe("extractSpeakBlocks", () => {
  test("returns empty for plain text", () => {
    expect(extractSpeakBlocks("hello world")).toEqual([]);
  });

  test("extracts one block", () => {
    const r = extractSpeakBlocks("before <speak>say this</speak> after");
    expect(r).toEqual([{ text: "say this", start: 7, end: 30 }]);
  });

  test("extracts multiple blocks in order", () => {
    const r = extractSpeakBlocks("<speak>a</speak> mid <speak>b</speak>");
    expect(r.map((b) => b.text)).toEqual(["a", "b"]);
  });

  test("trims whitespace inside blocks", () => {
    expect(extractSpeakBlocks("<speak>   hi  </speak>")[0]?.text).toBe("hi");
  });

  test("handles multiline content", () => {
    const r = extractSpeakBlocks("<speak>line one\nline two</speak>");
    expect(r[0]?.text).toBe("line one\nline two");
  });

  test("ignores malformed tags", () => {
    expect(extractSpeakBlocks("<speak>unclosed")).toEqual([]);
    expect(extractSpeakBlocks("</speak>orphan")).toEqual([]);
  });

  test("ignores nested speak (greedy outer match)", () => {
    const r = extractSpeakBlocks("<speak>outer <speak>inner</speak> tail</speak>");
    expect(r).toHaveLength(1);
    expect(r[0]?.text).toBe("outer <speak>inner");
  });
});
