import { describe, expect, mock, test } from "bun:test";
import { runStopHook } from "../../src/hook/stop";
import type { AssistantEntry } from "../../src/hook/transcript";

function fakeStream(bytes: number[]): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new Uint8Array(bytes);
  })();
}

function noopLog() {
  return { debug() {}, info() {}, warn() {}, error() {} };
}

const instantSleep = async () => {};

function makeStateStore() {
  const store = new Map<string, string>();
  return {
    get: (sid: string) => store.get(sid) ?? null,
    set: (sid: string, uuid: string) => {
      store.set(sid, uuid);
    },
    store,
  };
}

function entry(text: string, uuid: string): AssistantEntry {
  return { text, uuid };
}

const basePayload = {
  session_id: "s",
  transcript_path: "/tmp/t",
  hook_event_name: "Stop" as const,
  stop_hook_active: false,
};

describe("runStopHook", () => {
  test("returns 0 when no assistant message", async () => {
    const synth = mock(() => fakeStream([1]));
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    const state = makeStateStore();
    const code = await runStopHook({
      payload: { ...basePayload, transcript_path: "/tmp/missing" },
      deps: {
        readTranscript: () => null,
        synthesize: synth as never,
        play: play as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: noopLog(),
        sleep: instantSleep,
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
    const state = makeStateStore();
    const code = await runStopHook({
      payload: basePayload,
      deps: {
        readTranscript: () => entry("plain text without markers", "u-1"),
        synthesize: synth as never,
        play: play as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: noopLog(),
        sleep: instantSleep,
      },
    });
    expect(code).toBe(0);
    expect(synth).not.toHaveBeenCalled();
    expect(state.store.get("s")).toBe("u-1");
  });

  test("synthesizes and plays each speak block", async () => {
    const synth = mock(() => fakeStream([0]));
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    const state = makeStateStore();
    const code = await runStopHook({
      payload: basePayload,
      deps: {
        readTranscript: () =>
          entry("before <speak>one</speak> mid <speak>two</speak> tail", "u-fresh"),
        synthesize: synth as never,
        play: play as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: noopLog(),
        sleep: instantSleep,
      },
    });
    expect(code).toBe(0);
    expect(synth).toHaveBeenCalledTimes(2);
    expect(play).toHaveBeenCalledTimes(2);
    expect(state.store.get("s")).toBe("u-fresh");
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
    const state = makeStateStore();
    let errorCalled = 0;
    const code = await runStopHook({
      payload: basePayload,
      deps: {
        readTranscript: () => entry("<speak>boom</speak>", "u-boom"),
        synthesize: synth as never,
        play: play as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: {
          debug() {},
          info() {},
          warn() {},
          error() {
            errorCalled += 1;
          },
        },
        sleep: instantSleep,
      },
    });
    expect(code).toBe(0);
    expect(errorCalled).toBe(1);
  });

  test("retries readTranscript until it returns a fresh entry", async () => {
    let calls = 0;
    const synth = mock(() => fakeStream([1]));
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    const state = makeStateStore();
    const code = await runStopHook({
      payload: basePayload,
      deps: {
        readTranscript: () => {
          calls += 1;
          return calls >= 3 ? entry("<speak>finally</speak>", "u-late") : null;
        },
        synthesize: synth as never,
        play: play as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: noopLog(),
        sleep: instantSleep,
      },
    });
    expect(code).toBe(0);
    expect(calls).toBeGreaterThanOrEqual(3);
    expect(synth).toHaveBeenCalledTimes(1);
    expect(state.store.get("s")).toBe("u-late");
  });

  test("gives up after max retries when transcript stays null", async () => {
    let calls = 0;
    const synth = mock(() => fakeStream([1]));
    const state = makeStateStore();
    const code = await runStopHook({
      payload: basePayload,
      deps: {
        readTranscript: () => {
          calls += 1;
          return null;
        },
        synthesize: synth as never,
        play: (async () => ({
          file: "/tmp/x",
          done: Promise.resolve(0),
          cleanup: async () => {},
        })) as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: noopLog(),
        sleep: instantSleep,
      },
    });
    expect(code).toBe(0);
    expect(calls).toBe(5);
    expect(synth).not.toHaveBeenCalled();
  });

  test("retries when transcript returns stale entry (uuid matches lastPlayed)", async () => {
    let calls = 0;
    const synth = mock(() => fakeStream([1]));
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    const state = makeStateStore();
    state.set("s", "u-old");
    const code = await runStopHook({
      payload: basePayload,
      deps: {
        readTranscript: () => {
          calls += 1;
          return calls >= 4
            ? entry("<speak>new turn</speak>", "u-new")
            : entry("<speak>old turn</speak>", "u-old");
        },
        synthesize: synth as never,
        play: play as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: noopLog(),
        sleep: instantSleep,
      },
    });
    expect(code).toBe(0);
    expect(calls).toBeGreaterThanOrEqual(4);
    expect(synth).toHaveBeenCalledTimes(1);
    expect(state.store.get("s")).toBe("u-new");
  });

  test("gives up if stale entry never refreshes (avoid replay)", async () => {
    let calls = 0;
    const synth = mock(() => fakeStream([1]));
    const state = makeStateStore();
    state.set("s", "u-stuck");
    const code = await runStopHook({
      payload: basePayload,
      deps: {
        readTranscript: () => {
          calls += 1;
          return entry("<speak>same old</speak>", "u-stuck");
        },
        synthesize: synth as never,
        play: (async () => ({
          file: "/tmp/x",
          done: Promise.resolve(0),
          cleanup: async () => {},
        })) as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: noopLog(),
        sleep: instantSleep,
      },
    });
    expect(code).toBe(0);
    expect(calls).toBe(5);
    expect(synth).not.toHaveBeenCalled();
    expect(state.store.get("s")).toBe("u-stuck");
  });

  test("after fresh entry, picks up newer entry that appears during stability check", async () => {
    let calls = 0;
    const synth = mock(() => fakeStream([1]));
    const play = mock(async () => ({
      file: "/tmp/x",
      done: Promise.resolve(0),
      cleanup: async () => {},
    }));
    const state = makeStateStore();
    const code = await runStopHook({
      payload: basePayload,
      deps: {
        readTranscript: () => {
          calls += 1;
          if (calls === 1) return entry("intermediate text", "u-mid");
          if (calls === 2) return entry("<speak>real ending</speak>", "u-final");
          return entry("<speak>real ending</speak>", "u-final");
        },
        synthesize: synth as never,
        play: play as never,
        getLastPlayedUuid: state.get,
        setLastPlayedUuid: state.set,
        log: noopLog(),
        sleep: instantSleep,
      },
    });
    expect(code).toBe(0);
    expect(state.store.get("s")).toBe("u-final");
    expect(synth).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
  });
});
