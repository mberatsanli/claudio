import { describe, expect, test } from "bun:test";
import { StopHookPayload } from "../../src/hook/payload";

describe("StopHookPayload", () => {
  test("accepts the minimum required shape", () => {
    const p = StopHookPayload.parse({
      session_id: "abc",
      transcript_path: "/tmp/t.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    expect(p.session_id).toBe("abc");
    expect(p.transcript_path).toBe("/tmp/t.jsonl");
  });

  test("rejects wrong hook_event_name", () => {
    expect(() =>
      StopHookPayload.parse({
        session_id: "x",
        transcript_path: "/tmp/t",
        hook_event_name: "PreToolUse",
        stop_hook_active: false,
      }),
    ).toThrow();
  });

  test("accepts extra unknown keys (passthrough)", () => {
    const p = StopHookPayload.parse({
      session_id: "x",
      transcript_path: "/tmp/t",
      hook_event_name: "Stop",
      stop_hook_active: false,
      future_field: "ignored",
    });
    expect((p as Record<string, unknown>).future_field).toBe("ignored");
  });

  test("rejects missing required keys", () => {
    expect(() => StopHookPayload.parse({ session_id: "x" })).toThrow();
  });
});
