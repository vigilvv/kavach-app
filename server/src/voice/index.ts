import type { Env } from "../config/env.js";
import { ElevenLabsProvider, parseVoiceIds } from "./providers/elevenlabs.js";
import { MockVoiceProvider } from "./providers/mock.js";
import { VoiceRouter, type VoiceRouterOptions } from "./router.js";

export { VoiceRouter } from "./router.js";
export { VoiceError } from "./types.js";

/** Build the voice router from env. Mock mode replaces every real provider. */
export function createVoiceRouter(env: Env, onEvent?: VoiceRouterOptions["onEvent"]): VoiceRouter {
  if (env.MOCK_PROVIDERS) return new VoiceRouter({ providers: [new MockVoiceProvider()], onEvent });
  const elevenlabs = new ElevenLabsProvider({
    apiKey: env.ELEVENLABS_API_KEY,
    sttModel: env.ELEVENLABS_STT_MODEL,
    ttsModel: env.ELEVENLABS_TTS_MODEL,
    defaultVoiceId: env.ELEVENLABS_VOICE_ID_DEFAULT,
    zeroRetention: env.ELEVENLABS_ZERO_RETENTION,
    voiceIds: parseVoiceIds(env.ELEVENLABS_VOICE_IDS),
  });
  // Sarvam can be appended here later as a fallback provider.
  return new VoiceRouter({ providers: [elevenlabs], onEvent });
}
