import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderState = "idle" | "requesting" | "recording";

export interface Recording {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  /** Did we ever detect speech above the noise floor? */
  hadSpeech: boolean;
  stopReason: "manual" | "silence" | "max-duration" | "no-speech";
}

export interface RecorderOptions {
  /** Live mic level 0..1 (~25 Hz). */
  onLevel?: (level: number) => void;
  onComplete: (rec: Recording) => void;
  /** Auto-stop after this much silence once speech has started. */
  silenceMs?: number;
  /** Hard cap on recording length. */
  maxMs?: number;
  /** Give up if no speech at all within this time. */
  noSpeechMs?: number;
}

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
const TICK_MS = 40;
const CALIBRATE_MS = 400;

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
}

export function micErrorMessage(err: unknown): string {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return "Microphone needs a secure connection (HTTPS or localhost).";
  }
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Microphone permission was blocked. Allow it in your browser's site settings and try again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone found on this device.";
  if (name === "NotReadableError") return "The microphone is being used by another app.";
  return "Couldn't start the microphone.";
}

/**
 * MediaRecorder + Web Audio level meter with voice-activity auto-stop.
 * Silence detection uses an adaptive threshold: noise floor measured in the
 * first ~0.4 s, speech = 12 dB above it (min -50 dBFS).
 */
export function useRecorder({ onLevel, onComplete, silenceMs = 2000, maxMs = 120_000, noSpeechMs = 8000 }: RecorderOptions) {
  const [state, setState] = useState<RecorderState>("idle");
  const [error, setError] = useState<string | null>(null);

  const cbs = useRef({ onLevel, onComplete });
  cbs.current = { onLevel, onComplete };

  const session = useRef<{
    stream: MediaStream;
    ctx: AudioContext;
    recorder: MediaRecorder;
    timer: number;
    stopReason: Recording["stopReason"];
    hadSpeech: boolean;
    startedAt: number;
    discard: boolean;
  } | null>(null);

  const teardown = useCallback(() => {
    const s = session.current;
    if (!s) return;
    window.clearInterval(s.timer);
    s.stream.getTracks().forEach((t) => t.stop());
    void s.ctx.close().catch(() => {});
    cbs.current.onLevel?.(0);
  }, []);

  const stop = useCallback((reason: Recording["stopReason"] = "manual") => {
    const s = session.current;
    if (!s || s.recorder.state === "inactive") return;
    s.stopReason = reason;
    s.recorder.stop(); // onstop delivers the recording
  }, []);

  const cancel = useCallback(() => {
    const s = session.current;
    if (!s) return;
    s.discard = true;
    if (s.recorder.state !== "inactive") s.recorder.stop();
    else {
      teardown();
      session.current = null;
      setState("idle");
    }
  }, [teardown]);

  const start = useCallback(async () => {
    if (session.current) return;
    setError(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(micErrorMessage(null));
      return;
    }
    setState("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (err) {
      setError(micErrorMessage(err));
      setState("idle");
      return;
    }

    const mimeType = pickMime();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const chunks: Blob[] = [];

    const startedAt = performance.now();
    let noiseSum = 0;
    let noiseN = 0;
    let threshold = -50;
    let lastSpeechAt = startedAt;

    const tick = () => {
      const s = session.current;
      if (!s) return;
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i]! * buf[i]!;
      const rms = Math.sqrt(sum / buf.length);
      const db = 20 * Math.log10(rms + 1e-8);
      cbs.current.onLevel?.(Math.min(1, Math.max(0, (db + 60) / 45)));

      const now = performance.now();
      const elapsed = now - startedAt;
      if (elapsed < CALIBRATE_MS) {
        noiseSum += db;
        noiseN++;
        return;
      }
      if (noiseN > 0) {
        threshold = Math.max(-50, noiseSum / noiseN + 12);
        noiseN = 0;
      }
      if (db > threshold) {
        s.hadSpeech = true;
        lastSpeechAt = now;
      }
      if (elapsed >= maxMs) stop("max-duration");
      else if (s.hadSpeech && now - lastSpeechAt >= silenceMs) stop("silence");
      else if (!s.hadSpeech && elapsed >= noSpeechMs) stop("no-speech");
    };

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const s = session.current;
      teardown();
      session.current = null;
      setState("idle");
      if (!s || s.discard) return;
      const type = recorder.mimeType || mimeType || "audio/webm";
      cbs.current.onComplete({
        blob: new Blob(chunks, { type }),
        mimeType: type,
        durationMs: Math.round(performance.now() - s.startedAt),
        hadSpeech: s.hadSpeech,
        stopReason: s.stopReason,
      });
    };

    session.current = {
      stream,
      ctx,
      recorder,
      timer: window.setInterval(tick, TICK_MS),
      stopReason: "manual",
      hadSpeech: false,
      startedAt,
      discard: false,
    };
    recorder.start(250);
    setState("recording");
  }, [maxMs, noSpeechMs, silenceMs, stop, teardown]);

  // Release the mic if the component unmounts mid-recording.
  useEffect(() => () => {
    const s = session.current;
    if (s) {
      s.discard = true;
      if (s.recorder.state !== "inactive") s.recorder.stop();
      teardown();
      session.current = null;
    }
  }, [teardown]);

  return { state, error, start, stop, cancel };
}
