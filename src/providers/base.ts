export interface Voice {
  id: string;
  name: string;
  language?: string;
}

export interface SynthOpts {
  voiceId: string;
  model?: string;
}

export type AudioFormat = "mp3" | "aiff" | "wav";

export interface TTSProvider {
  readonly id: string;
  readonly format: AudioFormat;
  synthesize(text: string, opts: SynthOpts): AsyncIterable<Uint8Array>;
  listVoices(): Promise<Voice[]>;
}

export class ProviderError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "ProviderError";
    this.cause = cause;
  }
}
