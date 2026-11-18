import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import { app } from '../firebase/app';
import { CONTEXT_SCHEMA } from './context';
import { DETECTOR_SCHEMA } from './detector';

const ai = getAI(app, { backend: new GoogleAIBackend() });
export const CLOUD_MODEL = 'gemini-3.5-flash-lite'; // moves to Remote Config (key cloud_model)

// Text-only sessions: without this the SDK also asks Chrome for image input, which loads the vision
// encoder (more VRAM, and it crashed the model process on Linux/NVIDIA). Also declares the output language.
const TEXT_ONLY = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
};

// One instance per inference mode, each mode chosen for a reason.

/** Sees the raw document. ONLY_ON_DEVICE so it fails closed: a cloud fallback here would be the leak. */
export const detector = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams: { createOptions: TEXT_ONLY, promptOptions: { responseConstraint: DETECTOR_SCHEMA } },
});

/** Re-identification check. It reads masked text, but stays on device: it is a privacy judgement, not a convenience. */
export const contextChecker = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams: { createOptions: TEXT_ONLY, promptOptions: { responseConstraint: CONTEXT_SCHEMA } },
});

/** Answers on the raw document when the route is local. Same reason. */
export const localTask = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams: { createOptions: TEXT_ONLY },
});

/** Reasons over masked text only. Reached exclusively through cloudGate.ts. */
export const cloud = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_IN_CLOUD,
  inCloudParams: { model: CLOUD_MODEL },
});

/** Low-stakes helpers on already-masked text. Automatic fallback is only permitted after masking. */
export const safeHybrid = getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE,
  onDeviceParams: { createOptions: TEXT_ONLY },
  inCloudParams: { model: CLOUD_MODEL },
});

/** Whether Chrome's built-in model can run here. Availability check only: inference goes through the SDK. */
export async function deviceAvailability(): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'> {
  const lm = (globalThis as any).LanguageModel;
  return lm ? await lm.availability(TEXT_ONLY) : 'unavailable'; // same options as our sessions
}
