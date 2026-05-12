import {
  type AudioFormat,
  ProviderError,
  type SynthOpts,
  type TTSProvider,
  type Voice,
} from "./base";

export interface ElevenLabsOpts {
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export class ElevenLabsProvider implements TTSProvider {
  readonly id = "elevenlabs";
  readonly format: AudioFormat = "mp3";
  private readonly baseUrl: string;

  constructor(private readonly opts: ElevenLabsOpts) {
    this.baseUrl = opts.baseUrl ?? "https://api.elevenlabs.io";
  }

  async *synthesize(text: string, opts: SynthOpts): AsyncIterable<Uint8Array> {
    const url = `${this.baseUrl}/v1/text-to-speech/${opts.voiceId}/stream?output_format=mp3_44100_128`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": this.opts.apiKey,
        "content-type": "application/json",
        accept: "audio/mpeg",
      },
      body: JSON.stringify({ text, model_id: opts.model ?? this.opts.model }),
    });
    if (!res.ok) throw new ProviderError(`ElevenLabs ${res.status}: ${await res.text()}`);
    if (!res.body) throw new ProviderError("ElevenLabs: empty response body");
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) yield value;
    }
  }

  async listVoices(): Promise<Voice[]> {
    const res = await fetch(`${this.baseUrl}/v1/voices`, {
      headers: { "xi-api-key": this.opts.apiKey },
    });
    if (!res.ok) throw new ProviderError(`ElevenLabs voices ${res.status}`);
    const data = (await res.json()) as {
      voices: Array<{ voice_id: string; name: string; labels?: { language?: string } }>;
    };
    return data.voices.map((v) => ({ id: v.voice_id, name: v.name, language: v.labels?.language }));
  }
}
