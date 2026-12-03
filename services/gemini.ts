/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface VisualOptions {
  style?: string;
  mood?: string;
  elements?: string[];
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
  resolution?: '720p' | '1080p';
}

export interface GroundingSource {
  uri: string;
  title: string;
}

export interface MapPlaceResult {
  uri: string;
  title: string;
  snippet?: string;
}

export interface MvpTemperatureScanResult {
  estimatedTempF: number;
  estimatedTempC: number;
  thermalStatus: string;
  thermalZones: {
    foreheadF: number;
    glabellaF: number;
    malarCheeksF: number;
    jawlineF: number;
  };
  problemSummary: string;
  barrierLayerAudit: string;
  constitutionalPattern: string;
  solutionSummary: string;
  outcomeChecklist: string[];
  activeOrgan: 'Heart' | 'Liver' | 'Spleen' | 'Lungs' | 'Kidney';
  activeElement: 'Wood' | 'Fire' | 'Earth' | 'Metal' | 'Water';
  recommendedPulseId: string;
  recommendedAcupoint: string;
  rodTRecommendations: string[];
  safetyNote: string;
}

let chatHistory: Array<{ role: 'user' | 'ai'; text: string }> = [];

export async function createTCMChat(history?: Array<{ role: 'user' | 'ai'; text: string }>) {
  chatHistory = Array.isArray(history) ? history : [];
}

async function postJson<T>(url: string, body: any): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Request failed with HTTP ${res.status}`);
  }
  return payload as T;
}

export async function generateHealthImage(
  prompt: string,
  options?: VisualOptions,
  highQuality = false
): Promise<string | null> {
  const data = await postJson<{ imageDataUrl: string }>('/api/gemini/generate-image', {
    prompt,
    options,
    highQuality,
  });
  return data.imageDataUrl || null;
}

export async function generateHealthVideo(
  prompt: string,
  options?: VisualOptions
): Promise<string | null> {
  const data = await postJson<{ videoDataUrl: string }>('/api/gemini/generate-video', {
    prompt,
    options,
  });
  return data.videoDataUrl || null;
}

export async function generateHealingMusic(params: {
  element: string;
  syndrome: string;
  prompt?: string;
}): Promise<{ audioDataUrl: string; lyrics: string; element: string }> {
  return postJson('/api/gemini/generate-music', params);
}

export async function transcribeAudio(
  audioBase64: string,
  mimeType: string
): Promise<string> {
  const data = await postJson<{ text: string }>('/api/gemini/transcribe', {
    audioBase64,
    mimeType,
  });
  return data.text || '';
}

export async function getTCMResponse(
  userMessage: string,
  context: {
    organ: string;
    element: string;
    diagnostics?: string;
    notebookSources?: string[];
    enableSearchGrounding?: boolean;
    deepReasoning?: boolean;
  },
  imageBase64?: string,
  mimeType?: string
): Promise<{
  text: string;
  data?: any;
  sources: GroundingSource[];
  searchQueries: string[];
}> {
  const result = await postJson<{
    text: string;
    data?: any;
    sources: GroundingSource[];
    searchQueries: string[];
  }>('/api/gemini/diagnose', {
    userMessage,
    context,
    imageBase64,
    mimeType,
    history: chatHistory,
    deepReasoning: context.deepReasoning,
  });

  chatHistory.push({ role: 'user', text: userMessage });
  if (result.text) {
    chatHistory.push({ role: 'ai', text: result.text });
  }
  return result;
}

export async function runMvpTemperatureFaceScan(payload: {
  specimenLabel: string;
  symptomNotes: string;
  hydrationStatus: string;
  sleepHours: string;
  culturalProfile: string;
  imageDataUrl?: string | null;
}): Promise<MvpTemperatureScanResult> {
  return postJson<MvpTemperatureScanResult>('/api/gemini/face-temperature-scan', payload);
}

export async function findLocalTcmPlaces(params: {
  query?: string;
  latitude?: number;
  longitude?: number;
}): Promise<{ text: string; places: MapPlaceResult[] }> {
  return postJson('/api/gemini/places-grounding', params);
}

export async function checkGeminiStatus(): Promise<{
  configured: boolean;
  models: Record<string, string>;
}> {
  const res = await fetch('/api/gemini/health-check');
  if (!res.ok) {
    return { configured: false, models: {} };
  }
  return res.json();
}

export async function speakResponse(text: string): Promise<void> {
  try {
    const res = await postJson<{ audioBase64: string; mimeType: string }>('/api/gemini/tts', {
      text,
      voiceName: 'Kore',
    });

    if (res.audioBase64) {
      const audio = new Audio(`data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`);
      await audio.play();
      return;
    }
  } catch (err) {
    console.warn('Server TTS unavailable, falling back to browser SpeechSynthesis:', err);
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const cleanedText = text.replace(/[*_#`[\]()]/g, ' ').slice(0, 400);
    const utterance = new SpeechSynthesisUtterance(cleanedText);
    utterance.rate = 0.95;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  }
}
