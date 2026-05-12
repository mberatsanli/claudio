import { spawn } from "node:child_process";
import { mkdtempSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface PlayHandle {
  file: string;
  pid?: number;
  detached: boolean;
  done: Promise<number>;
  cleanup(): Promise<void>;
}

export interface PlayOpts {
  dryRun?: boolean;
  command?: string;
  detached?: boolean;
  extension?: string;
}

export async function playStream(
  stream: AsyncIterable<Uint8Array>,
  opts: PlayOpts = {},
): Promise<PlayHandle> {
  const dir = mkdtempSync(join(tmpdir(), "cs-audio-"));
  const ext = opts.extension ?? "mp3";
  const file = join(dir, `out.${ext}`);

  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const ch of stream) {
    chunks.push(ch);
    total += ch.byteLength;
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const ch of chunks) {
    buf.set(ch, off);
    off += ch.byteLength;
  }
  await Bun.write(file, buf);

  if (opts.dryRun) {
    return {
      file,
      detached: false,
      done: Promise.resolve(0),
      cleanup: async () => {
        try {
          unlinkSync(file);
        } catch {
          // file may already be gone
        }
      },
    };
  }

  const cmd = opts.command ?? "afplay";
  const detached = opts.detached === true;
  const child = spawn(cmd, [file], {
    stdio: "ignore",
    detached,
  });
  if (detached) child.unref();
  const done = new Promise<number>((resolve) => {
    child.on("close", (code) => resolve(code ?? 0));
  });
  return {
    file,
    pid: child.pid,
    detached,
    done,
    cleanup: async () => {
      try {
        child.kill();
      } catch {
        // already exited
      }
      try {
        unlinkSync(file);
      } catch {
        // already removed
      }
    },
  };
}
