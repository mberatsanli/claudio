import { describe, expect, test } from "bun:test";
import { sanitizeForSpeech } from "../../src/util/sanitize";

describe("sanitizeForSpeech", () => {
  test("strips html-style tags", () => {
    expect(sanitizeForSpeech("açı <b> kapatma </b> bitti")).toBe("açı kapatma bitti");
  });

  test("strips stray angle brackets in plain text", () => {
    expect(sanitizeForSpeech("a < b ve c > d")).toBe("a b ve c d");
  });

  test("unwraps inline backtick code", () => {
    expect(sanitizeForSpeech("fonksiyon `extractSpeakBlocks` çalıştı")).toBe(
      "fonksiyon extractSpeakBlocks çalıştı",
    );
  });

  test("drops triple-backtick code blocks entirely", () => {
    expect(sanitizeForSpeech("önce ```\nconst x = 1;\nconst y = 2;\n``` sonra devam")).toBe(
      "önce sonra devam",
    );
  });

  test("keeps markdown link text, drops url", () => {
    expect(sanitizeForSpeech("bak [şu dosya](https://example.com/foo) işine yarar")).toBe(
      "bak şu dosya işine yarar",
    );
  });

  test("strips bold and italic markers", () => {
    expect(sanitizeForSpeech("**önemli** bir *kelime*")).toBe("önemli bir kelime");
  });

  test("collapses whitespace", () => {
    expect(sanitizeForSpeech("çok    fazla\n\nboşluk  var")).toBe("çok fazla boşluk var");
  });

  test("returns empty string for purely markup input", () => {
    expect(sanitizeForSpeech("```code only```")).toBe("");
  });

  test("leaves plain text untouched", () => {
    expect(sanitizeForSpeech("merhaba dünya")).toBe("merhaba dünya");
  });
});
