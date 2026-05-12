import { describe, expect, mock, test } from "bun:test";
import { runStopHook } from "../../src/hook/stop";

function fakeStream(bytes: number[]): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new Uint8Array(bytes);
  })();
}

function noopLog() {
  return { debug() {}, info() {}, warn() {}, error() {} };
}

describe("runStopHook", () => {
  test("returns 0 when no assistant message", async () => {
    const synth = mock(() => fakeStream([1]));
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    const code = await runStopHook({
      payload: {
        session_id: "s",
        transcript_path: "/tmp/missing",
        hook_event_name: "Stop",
        stop_hook_active: false,
      },
      deps: {
        readTranscript: () => null,
        synthesize: synth as never,
        play: play as never,
        log: noopLog(),
      },
    });
    expect(code).toBe(0);
    expect(synth).not.toHaveBeenCalled();
  });

  test("returns 0 when no speak blocks present", async () => {
    const synth = mock(() => fakeStream([1]));
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    const code = await runStopHook({
      payload: {
        session_id: "s",
        transcript_path: "/tmp/t",
        hook_event_name: "Stop",
        stop_hook_active: false,
      },
      deps: {
        readTranscript: () => "plain text without any markers",
        synthesize: synth as never,
        play: play as never,
        log: noopLog(),
      },
    });
    expect(code).toBe(0);
    expect(synth).not.toHaveBeenCalled();
  });

  test("synthesizes and plays each speak block", async () => {
    const synth = mock(() => fakeStream([0]));
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    const code = await runStopHook({
      payload: {
        session_id: "s",
        transcript_path: "/tmp/t",
        hook_event_name: "Stop",
        stop_hook_active: false,
      },
      deps: {
        readTranscript: () => "before <speak>one</speak> mid <speak>two</speak> tail",
        synthesize: synth as never,
        play: play as never,
        log: noopLog(),
      },
    });
    expect(code).toBe(0);
    expect(synth).toHaveBeenCalledTimes(2);
    expect(play).toHaveBeenCalledTimes(2);
  });

  test("returns 0 even when synth throws (silent fail logs)", async () => {
    const synth = mock(() => {
      throw new Error("upstream 500");
    });
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    let errorCalled = 0;
    const code = await runStopHook({
      payload: {
        session_id: "s",
        transcript_path: "/tmp/t",
        hook_event_name: "Stop",
        stop_hook_active: false,
      },
      deps: {
        readTranscript: () => "<speak>boom</speak>",
        synthesize: synth as never,
        play: play as never,
        log: {
          debug() {},
          info() {},
          warn() {},
          error() {
            errorCalled += 1;
          },
        },
      },
    });
    expect(code).toBe(0);
    expect(errorCalled).toBe(1);
  });
});
