import { spawn } from "node:child_process";

let ffmpegAvailable: Promise<boolean> | null = null;

export function hasFfmpeg(): Promise<boolean> {
  ffmpegAvailable ??= new Promise((resolve) => {
    const p = spawn("ffmpeg", ["-version"], { stdio: "ignore" });
    p.on("error", () => resolve(false));
    p.on("exit", (code) => resolve(code === 0));
  });
  return ffmpegAvailable;
}

/**
 * Re-encode any browser recording (webm/opus, mp4/aac, ogg) to 16 kHz mono WAV.
 * Used as a retry when a provider rejects the original format.
 */
export function toWav16kMono(input: Buffer, timeoutMs = 15_000): Promise<Buffer> {
  return ffmpeg(input, ["-ac", "1", "-ar", "16000", "-f", "wav"], timeoutMs);
}

/**
 * Re-encode spoken audio (ElevenLabs MP3) to a WhatsApp voice note: OGG/Opus, mono.
 * 24 kbit/s keeps about 2.5 minutes under Meta's 512 KB play-button limit.
 */
export function toVoiceNote(input: Buffer, timeoutMs = 15_000): Promise<Buffer> {
  return ffmpeg(input, ["-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "24k", "-application", "voip", "-f", "ogg"], timeoutMs);
}

function ffmpeg(input: Buffer, outArgs: string[], timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", ...outArgs, "pipe:1"]);
    const out: Buffer[] = [];
    let err = "";
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      reject(new Error("ffmpeg timed out"));
    }, timeoutMs);
    p.stdout.on("data", (d: Buffer) => out.push(d));
    p.stderr.on("data", (d: Buffer) => (err += d.toString()));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(`ffmpeg exited ${code}: ${err.slice(0, 200)}`));
    });
    p.stdin.on("error", () => {}); // ffmpeg may close stdin early on bad input
    p.stdin.end(input);
  });
}
