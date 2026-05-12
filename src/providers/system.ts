import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type AudioFormat,
  ProviderError,
  type SynthOpts,
  type TTSProvider,
  type Voice,
} from "./base";

export interface SystemSayOpts {
  voice: string;
  command?: string;
}

export class SystemSayProvider implements TTSProvider {
  readonly id = "system";
  readonly format: AudioFormat = "aiff";
  private readonly cmd: string;

  constructor(private readonly opts: SystemSayOpts) {
    this.cmd = opts.command ?? "say";
  }

  async *synthesize(text: string, _opts: SynthOpts): AsyncIterable<Uint8Array> {
    const dir = mkdtempSync(join(tmpdir(), "cs-say-"));
    const file = join(dir, "out.aiff");
    try {
      await this.runSay(text, file);
      yield readFileSync(file);
    } catch (err) {
      throw new ProviderError(`system say failed: ${(err as Error).message}`, err);
    } finally {
      try {
        unlinkSync(file);
      } catch {
        // file may not exist if synth failed
      }
      try {
        rmdirSync(dir);
      } catch {
        // best-effort cleanup
      }
    }
  }

  private runSay(text: string, outFile: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.cmd, ["-v", this.opts.voice, "-o", outFile, text], {
        stdio: "ignore",
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`exit ${code}`));
      });
    });
  }

  listVoices(): Promise<Voice[]> {
    return Promise.resolve([
      { id: "Yelda", name: "Yelda", language: "tr-TR" },
      { id: "Alex", name: "Alex", language: "en-US" },
      { id: "Samantha", name: "Samantha", language: "en-US" },
      { id: "Karen", name: "Karen", language: "en-AU" },
    ]);
  }
}
