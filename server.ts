import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  LiveServerMessage,
  Modality,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Select or configure an API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatus(err: unknown): number {
  const msg = String((err as Error)?.message || err || '');
  if (msg.includes('GEMINI_API_KEY is not configured')) return 503;
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('400') || msg.includes('INVALID')) return 400;
  return 500;
}

const DR_YU_SYSTEM_INSTRUCTION = `You are "Dr. Yu TCM Clinical Agent", a senior Traditional Chinese Medicine researcher and holistic lifestyle physician operating on the Shen OS platform.
Your objective is to deliver precise, evidence-grounded TCM diagnostics (Zheng - Syndrome Differentiation) integrating Five Elements (Wood, Fire, Earth, Metal, Water), Layer 1 Cutaneous Barrier Science, Mien Shiang facial landmarks, organ clock chronobiology, and botanical therapies.

CLINICAL SAFETY & DUAL-LAYER RULE:
1. Never claim isolated facial blemishes or redness diagnose acute internal organ failure; distinguish external cutaneous barrier stressors (TEWL, over-cleansing, contact friction) from holistic systemic constitutional tendencies.
2. Always emphasize clean hydration, physical restorative rest, and a warm, nourishing positive diet regimen.
3. For damp-heat, liver fire, or dietary strain, note that cooling botanical ingredients, restorative congees, organic chrysanthemum infusions, and sprouted greens are available at "The Rod T" wellness counter.
4. Never recommend hepatotoxic herbs (e.g., Ku Lian Pi) or harsh stimulant laxatives (e.g., senna).

REQUIRED JSON ARTIFACT SCHEMA (V4.0) AT END OF RESPONSE:
\`\`\`json
{
  "syndrome": {
    "name": "Specific TCM Syndrome Name",
    "hypothesis": "Clear physiological & energetic explanation bridging skin barrier and Zang-Fu Qi circulation",
    "metrics": [
      { "label": "Qi Vitality", "value": 78, "sub": "Progressing", "trend": [65, 70, 75, 78] },
      { "label": "Yin-Yang Balance", "value": 82, "sub": "Harmonized", "trend": [70, 74, 80, 82] }
    ]
  },
  "visualPrompts": {
    "imagePrompt": "A serene macro studio photo of a warm medicinal herbal infusion with lotus root and chrysanthemum on travertine stone",
    "videoPrompt": "A gentle cinematic slow-motion sequence of herbal tea steam rising beside mindful breathing in a tranquil courtyard"
  },
  "regimen": {
    "actions": [
      {"id": "A1", "emoji": "🍵", "title": "Hydration Strategy", "description": "Specific warm herbal infusion instructions"},
      {"id": "A2", "emoji": "🧘", "title": "Acupressure & Movement", "description": "Specific acupoint massage or Tai Chi exercise"}
    ],
    "commitmentCount": 5
  }
}
\`\`\``;

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  if (!dataUrl || !dataUrl.includes(',')) return null;
  const [header, data] = dataUrl.split(',');
  const match = header.match(/data:([^;]+);/);
  const mimeType = match?.[1] || 'image/jpeg';
  return { mimeType, data };
}

function extractGroundingMetadata(response: any) {
  const sources: Array<{ uri: string; title: string }> = [];
  const mapPlaces: Array<{ uri: string; title: string; snippet?: string }> = [];
  const searchQueries: string[] = [];

  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (Array.isArray(chunks)) {
    for (const c of chunks) {
      if (c?.web?.uri) {
        let fallbackTitle = c.web.uri;
        try {
          fallbackTitle = new URL(c.web.uri).hostname;
        } catch {
          // keep uri string
        }
        sources.push({
          uri: c.web.uri,
          title: c.web.title || fallbackTitle,
        });
      }
      if (c?.maps?.uri) {
        const snippet =
          c.maps.placeAnswerSources?.reviewSnippets?.[0]?.content ||
          c.maps.placeAnswerSources?.reviewSnippets?.[0]?.text;
        mapPlaces.push({
          uri: c.maps.uri,
          title: c.maps.title || 'Verified Location',
          snippet,
        });
      }
    }
  }

  const queries = response?.candidates?.[0]?.groundingMetadata?.webSearchQueries;
  if (Array.isArray(queries)) {
    for (const q of queries) {
      if (typeof q === 'string') searchQueries.push(q);
    }
  }

  return { sources, mapPlaces, searchQueries };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/gemini/health-check', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY),
      models: {
        chat: 'gemini-4-hydrogen',
        deepReasoning: 'gemini-4-argon',
        transcribe: 'gemini-3.5-transcribe',
        tts: 'gemini-3.8-flash-lite-tts',
        image: 'gemini-3.1-flash-lite-image',
        imagePro: 'gemini-nano-banana-2.1',
        video: 'gemini-omni-1.2-flash',
        music: 'lyria-3-clip-preview',
        live: 'gemini-3.8-live',
      },
    });
  });

  // 1. Primary Clinical Chat & Multimodal Diagnosis (with Google Search + NotebookLM corpus)
  app.post('/api/gemini/diagnose', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const {
        userMessage,
        context = {},
        imageBase64,
        mimeType,
        history = [],
        deepReasoning = false,
      } = req.body || {};

      if (!userMessage && !imageBase64) {
        res.status(400).json({ error: 'Provide a symptom inquiry or scan image.' });
        return;
      }

      const parts: any[] = [];
      let promptHeader = `[CLINICAL TELEMETRY & CHRONOBIOLOGY]\nActive Organ Phase: ${context.organ || 'Liver'} (${context.element || 'Wood'} Element)\nSensor Biomarkers: ${context.diagnostics || 'Nominal Flow'}\n`;

      if (Array.isArray(context.notebookSources) && context.notebookSources.length > 0) {
        promptHeader += `\n[GROUNDED NOTEBOOKLM CLINICAL CORPUS]:\n${context.notebookSources.join('\n---\n')}\n`;
      }
      promptHeader += `\n[PATIENT INQUIRY / OBSERVATION]:\n`;
      parts.push({ text: promptHeader + (userMessage || 'Please evaluate this visual specimen.') });

      if (imageBase64 && mimeType) {
        parts.push({ inlineData: { data: imageBase64, mimeType } });
      }

      const normalizedHistory = Array.isArray(history)
        ? history
            .filter((h: any) => h?.text)
            .slice(-8)
            .map((h: any) => ({
              role: h.role === 'ai' ? 'model' : 'user',
              parts: [{ text: String(h.text) }],
            }))
        : [];

      const model = deepReasoning ? 'gemini-4-argon' : 'gemini-4-hydrogen';
      const response = await ai.models.generateContent({
        model,
        contents: [...normalizedHistory, { role: 'user', parts }],
        config: {
          systemInstruction: DR_YU_SYSTEM_INSTRUCTION,
          thinkingConfig: {
            thinkingLevel: deepReasoning ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
          },
          tools: context.enableSearchGrounding !== false ? [{ googleSearch: {} }] : undefined,
        },
      });

      let fullText = response.text || '';
      const { sources, searchQueries } = extractGroundingMetadata(response);

      let data: any = undefined;
      const jsonMatch = fullText.match(/```json([\s\S]*?)```/);
      if (jsonMatch) {
        try {
          data = JSON.parse(jsonMatch[1].trim());
          fullText = fullText.replace(/```json[\s\S]*?```/, '').trim();
        } catch {
          // leave unstructured text intact
        }
      }

      res.json({ text: fullText, data, sources, searchQueries, modelUsed: model });
    } catch (err: any) {
      console.error('[/api/gemini/diagnose]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Clinical AI request failed.',
      });
    }
  });

  // 2. Structured WellnessCore Health Insights
  app.post('/api/gemini/health-insights', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { userData = {}, mode = 'YU', pointContext = '' } = req.body || {};
      const model = mode === 'WUJI' ? 'gemini-4-argon' : 'gemini-4-hydrogen';

      const activePrompt =
        mode === 'WUJI'
          ? `You are the Wuji Shen Master clinical reasoning engine. Anchor findings in Huangdi Neijing and physiological barrier science. Always recommend clean hydration, restorative sleep, and organic therapeutic foods from The Rod T when lifestyle strain appears.`
          : `You are Dr. Master Yu, TCM herbalist and clinical nutritionist. Bridge Five Elements, Zang-Fu balance, and modern epidermal barrier science. Always highlight hydration, physical rest, and restorative organic foods at The Rod T.`;

      let prompt = `Analyze this health data and canonical acupuncture points to provide comprehensive TCM recommendations:

Facial Analysis: ${JSON.stringify(userData.facialAnalysis || {})}
User Symptoms: ${userData.symptoms || 'General check-in'}
Lifestyle Factors: ${JSON.stringify(userData.lifestyle || {})}
Current Season: ${userData.season || 'Autumn'}
`;

      if (Array.isArray(userData.notebookSources) && userData.notebookSources.length > 0) {
        prompt += `\nGrounded NotebookLM Clinical Sources:\n${userData.notebookSources.join('\n---\n')}\n`;
      }

      if (pointContext) {
        prompt += `\nReference Data (Retrieved from canonical TCM Vector System):\n${pointContext}\n`;
      }

      prompt += `
Return valid JSON matching this schema:
{
  "summary": "Clear clinical synthesis mentioning hydration, physical rest, positive diet, and The Rod T organic counter",
  "fiveElementsAnalysis": { "wood": 70, "fire": 72, "earth": 78, "metal": 80, "water": 74 },
  "dietaryRecommendations": ["item 1", "item 2", "item 3"],
  "lifestyleAdjustments": ["item 1", "item 2", "item 3"],
  "herbalFormula": ["herb 1", "herb 2", "herb 3"],
  "acupressurePoints": [{ "id": "LV3", "name": "Taichong", "reason": "Regulates Qi" }],
  "visualPrompts": {
    "imagePrompt": "Serene editorial macro photo of warm lotus and chrysanthemum herbal tea in a celadon bowl",
    "videoPrompt": "Slow-motion steam rising from warm medicinal herbal tea in morning light"
  },
  "commitmentTargets": [
    { "id": "C1", "title": "Hydration Ritual", "description": "Drink 500ml warm mineral water upon waking", "emoji": "💧" },
    { "id": "C2", "title": "The Rod T Nourishment", "description": "Pick up organic millet & yam congee at The Rod T", "emoji": "🥗" }
  ],
  "seasonalGuidance": "Seasonal adaptation tip",
  "qiPointsAwarded": 20
}`;

      const userParts: any[] = [{ text: prompt }];
      if (userData.imageFile) {
        const parsed = parseDataUrl(userData.imageFile);
        if (parsed) {
          userParts.push({ inlineData: { data: parsed.data, mimeType: parsed.mimeType } });
        }
      }

      const response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: userParts }],
        config: {
          systemInstruction: activePrompt,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: userData.enableSearchGrounding !== false ? [{ googleSearch: {} }] : undefined,
        },
      });

      const rawText = response.text || '';
      const { sources, searchQueries } = extractGroundingMetadata(response);

      let parsed: any = { summary: rawText, qiPointsAwarded: 15 };
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          parsed = JSON.parse(jsonMatch[0]);
        } catch {
          parsed = { summary: rawText, qiPointsAwarded: 15 };
        }
      }

      res.json({
        ...parsed,
        sources,
        searchQueries,
      });
    } catch (err: any) {
      console.error('[/api/gemini/health-insights]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Failed to generate health insights.',
      });
    }
  });

  // 3. MVP Problem -> Solution -> Outcome Face & Thermal Temperature Scan
  app.post('/api/gemini/face-temperature-scan', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const {
        specimenLabel,
        symptomNotes,
        hydrationStatus,
        sleepHours,
        culturalProfile = 'Standard',
        imageDataUrl,
      } = req.body || {};

      const parts: any[] = [
        {
          text: `Evaluate this wellness check-in as Dr. Yu for the Aura Lens MVP Temperature & Face Scan ("Hi, welcome — let's take your temperature").
Specimen / Profile: ${specimenLabel || 'Live Facial Scan'}
Reported Symptoms / Feelings: ${symptomNotes || 'Mild afternoon fatigue and forehead warmth'}
Hydration: ${hydrationStatus || 'Low water intake today'}
Sleep Last Night: ${sleepHours || '6.5 hours'}
Dietary / Cultural Guardrail: ${culturalProfile}

Remember the Dual-Layer rule:
- Never claim isolated blemishes diagnose acute internal organ failure.
- Distinguish Layer 1 skin barrier stress (TEWL, friction, surface heat) from Layer 2 gentle TCM constitutional tendencies.
- Estimate plausible surface thermal micro-zone readings (°F) consistent with the cues (e.g. 98.4–99.8°F).
- Map to one active organ ('Heart' | 'Liver' | 'Spleen' | 'Lungs' | 'Kidney'), one pulse archetype ID ('hua' | 'xian' | 'shu' | 'fu' | 'chen' | 'chi' | 'xu' | 'shi' | 'xi' | 'se'), and one safe Rod T food/tea protocol respecting ${culturalProfile}.`,
        },
      ];

      if (imageDataUrl) {
        const parsed = parseDataUrl(imageDataUrl);
        if (parsed) {
          parts.push({ inlineData: { data: parsed.data, mimeType: parsed.mimeType } });
        }
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts }],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              estimatedTempF: { type: Type.NUMBER },
              estimatedTempC: { type: Type.NUMBER },
              thermalStatus: { type: Type.STRING },
              thermalZones: {
                type: Type.OBJECT,
                properties: {
                  foreheadF: { type: Type.NUMBER },
                  glabellaF: { type: Type.NUMBER },
                  malarCheeksF: { type: Type.NUMBER },
                  jawlineF: { type: Type.NUMBER },
                },
                required: ['foreheadF', 'glabellaF', 'malarCheeksF', 'jawlineF'],
              },
              problemSummary: { type: Type.STRING },
              barrierLayerAudit: { type: Type.STRING },
              constitutionalPattern: { type: Type.STRING },
              solutionSummary: { type: Type.STRING },
              outcomeChecklist: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              activeOrgan: { type: Type.STRING },
              activeElement: { type: Type.STRING },
              recommendedPulseId: { type: Type.STRING },
              recommendedAcupoint: { type: Type.STRING },
              rodTRecommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              safetyNote: { type: Type.STRING },
            },
            required: [
              'estimatedTempF',
              'estimatedTempC',
              'thermalStatus',
              'thermalZones',
              'problemSummary',
              'barrierLayerAudit',
              'constitutionalPattern',
              'solutionSummary',
              'outcomeChecklist',
              'activeOrgan',
              'activeElement',
              'recommendedPulseId',
              'recommendedAcupoint',
              'rodTRecommendations',
              'safetyNote',
            ],
          },
        },
      });

      const parsedJson = JSON.parse((response.text || '{}').trim());
      res.json(parsedJson);
    } catch (err: any) {
      console.error('[/api/gemini/face-temperature-scan]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Thermal face scan analysis failed.',
      });
    }
  });

  // 4. Google Maps Grounding (Find Nearby Acupuncturists, Herbalists, Organic Markets)
  app.post('/api/gemini/places-grounding', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { query, latitude, longitude } = req.body || {};

      const retrievalConfig =
        typeof latitude === 'number' && typeof longitude === 'number'
          ? {
              latLng: {
                latitude,
                longitude,
              },
            }
          : undefined;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          query ||
          'Find top-rated Traditional Chinese Medicine acupuncture clinics, herbal dispensaries, and organic tea or whole-food markets nearby.',
        config: {
          tools: [{ googleMaps: {} }],
          toolConfig: retrievalConfig ? { retrievalConfig } : undefined,
        },
      });

      const { mapPlaces } = extractGroundingMetadata(response);
      res.json({
        text: response.text || '',
        places: mapPlaces,
      });
    } catch (err: any) {
      console.error('[/api/gemini/places-grounding]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Google Maps lookup failed.',
      });
    }
  });

  // 5. Audio Transcription (gemini-3.5-transcribe)
  app.post('/api/gemini/transcribe', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { audioBase64, mimeType = 'audio/webm' } = req.body || {};
      if (!audioBase64) {
        res.status(400).json({ error: 'Missing audioBase64 payload.' });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            { inlineData: { data: audioBase64, mimeType } },
            {
              text: 'Transcribe this clinical TCM audio recording accurately. Only return the verbatim transcribed text.',
            },
          ],
        },
      });

      res.json({ text: response.text || '' });
    } catch (err: any) {
      console.error('[/api/gemini/transcribe]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Audio transcription failed.',
      });
    }
  });

  // 6. Text-to-Speech (gemini-3.8-flash-lite-tts) -> returns WAV base64
  app.post('/api/gemini/tts', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { text, voiceName = 'Kore' } = req.body || {};
      if (!text) {
        res.status(400).json({ error: 'Missing text for speech synthesis.' });
        return;
      }

      const cleaned = String(text)
        .replace(/[*_#`[\]()]/g, ' ')
        .slice(0, 600);

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleaned,
                speechMetadata: {
                  style: 'Warm, calm, reassuring integrative clinician',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (!inlineData?.data) {
        res.status(502).json({ error: 'No audio returned by TTS model.' });
        return;
      }

      res.json({
        audioBase64: inlineData.data,
        mimeType: inlineData.mimeType || 'audio/wav',
      });
    } catch (err: any) {
      console.error('[/api/gemini/tts]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Text-to-speech generation failed.',
      });
    }
  });

  // 7. Image Generation (gemini-3.1-flash-lite-image / gemini-nano-banana-2.1)
  app.post('/api/gemini/generate-image', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { prompt, options = {}, highQuality = false } = req.body || {};
      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required for image generation.' });
        return;
      }

      let enhancedPrompt = String(prompt);
      if (options.style) enhancedPrompt += `. Artistic style: ${options.style}`;
      if (options.mood) enhancedPrompt += `. Mood and atmosphere: ${options.mood}`;
      if (Array.isArray(options.elements) && options.elements.length > 0) {
        enhancedPrompt += `. Specific elements: ${options.elements.join(', ')}`;
      }

      const model = highQuality ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';
      const response = await ai.models.generateContent({
        model,
        contents: { parts: [{ text: enhancedPrompt }] },
        config: {
          imageConfig: {
            aspectRatio: options.aspectRatio || '1:1',
            ...(highQuality ? { imageSize: '1K' } : {}),
          },
        },
      });

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'image/png';
          res.json({ imageDataUrl: `data:${mime};base64,${part.inlineData.data}`, model });
          return;
        }
      }

      res.status(502).json({ error: 'Image model returned no image output.' });
    } catch (err: any) {
      console.error('[/api/gemini/generate-image]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Image generation failed.',
      });
    }
  });

  // 8. Video Generation via Interactions API (gemini-omni-1.2-flash)
  app.post('/api/gemini/generate-video', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { prompt, options = {} } = req.body || {};
      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required for video generation.' });
        return;
      }

      let enhancedPrompt = String(prompt);
      if (options.style) enhancedPrompt += `. Cinematic style: ${options.style}`;
      if (options.mood) enhancedPrompt += `. Emotional mood: ${options.mood}`;

      const aspectRatio = options.aspectRatio === '9:16' ? '9:16' : '16:9';

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: enhancedPrompt,
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: aspectRatio,
            duration: '6s',
            resolution: '720p',
          },
        },
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart?.data) {
        res.status(502).json({ error: 'No video output returned by Omni Flash.' });
        return;
      }

      const mime = videoPart.mime_type || 'video/mp4';
      res.json({ videoDataUrl: `data:${mime};base64,${videoPart.data}` });
    } catch (err: any) {
      console.error('[/api/gemini/generate-video]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Video generation failed.',
      });
    }
  });

  // 9. Healing Music Generation (lyria-3-clip-preview)
  app.post('/api/gemini/generate-music', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { element = 'Wood', syndrome = 'Balanced Qi', prompt } = req.body || {};

      const ELEMENT_MUSIC_MAP: Record<string, string> = {
        Wood: 'Traditional Chinese guzheng and bamboo flute (Jue pentatonic mode), flowing spring breeze tempo 68 BPM, restorative Liver Qi harmony, acoustic ambient.',
        Fire: 'Warm tranquil guqin and soft jade bells (Zhi pentatonic mode), calming Heart Shen resonance, meditative ambient soundscape.',
        Earth: 'Grounding warm cello, singing bowls, and mellow guzheng (Gong pentatonic mode), nurturing Spleen Earth stability, peaceful temple courtyard.',
        Metal: 'Crisp ethereal wind chimes, silver singing bowls, and airy shakuhachi flute (Shang pentatonic mode), clear Wei Qi Lung breathwork ambiance.',
        Water: 'Deep resonant Tibetan bowl drones, gentle stream ambience, and slow guqin harmonics (Yu pentatonic mode), restorative Kidney Yin nighttime stillness.',
      };

      const musicPrompt =
        prompt ||
        `Generate a serene 30-second healing soundscape for Traditional Chinese Medicine (${element} Element — ${syndrome}). Musical direction: ${
          ELEMENT_MUSIC_MAP[element] || ELEMENT_MUSIC_MAP.Wood
        }`;

      const response = await ai.models.generateContentStream({
        model: 'lyria-3-clip-preview',
        contents: musicPrompt,
      });

      const audioChunks: Buffer[] = [];
      let lyrics = '';
      let mimeType = 'audio/mpeg';

      for await (const chunk of response) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (!parts) continue;
        for (const part of parts) {
          if (part.inlineData?.data) {
            if (audioChunks.length === 0 && part.inlineData.mimeType) {
              mimeType = part.inlineData.mimeType;
            }
            audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
          }
          if (part.text) {
            lyrics += part.text;
          }
        }
      }

      if (audioChunks.length === 0) {
        res.status(502).json({ error: 'Lyria returned no audio chunks.' });
        return;
      }

      const audioBase64 = Buffer.concat(audioChunks).toString('base64');
      res.json({
        audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
        lyrics: lyrics.trim(),
        element,
      });
    } catch (err: any) {
      console.error('[/api/gemini/generate-music]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Lyria healing soundscape generation failed.',
      });
    }
  });

  // 9B. Embeddings (gemini-embedding-2)
  app.post('/api/gemini/embed', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { texts = [] } = req.body || {};
      if (!Array.isArray(texts) || texts.length === 0) {
        res.status(400).json({ error: 'texts array is required.' });
        return;
      }

      const vectors: number[][] = [];
      for (const text of texts) {
        const result = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: [String(text)],
        });
        const emb = result.embeddings?.[0]?.values || [];
        vectors.push(emb);
      }

      res.json({ vectors });
    } catch (err: any) {
      console.error('[/api/gemini/embed]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Embedding generation failed.',
      });
    }
  });

  // 10. Daily Guidance
  app.post('/api/gemini/daily-guidance', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const { userProgress = {} } = req.body || {};
      const prompt = `Daily TCM check-in for patient:
- Health Score: ${userProgress.healthScore || 'Evaluating'}
- Recent Improvements: ${userProgress.improvements || 'Starting routine'}
- Energy Level: ${userProgress.energyLevel || 'Moderate'}
- Streak Days: ${userProgress.streakDays || 0}

Provide warm, actionable TCM daily guidance under 150 words covering hydration, restorative rest, and warm nourishing foods (noting The Rod T organic options).`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const text = response.text || '';
      const actions = text
        .split('\n')
        .filter((l) => l.match(/^[-•*]\s/))
        .map((l) => l.replace(/^[-•*]\s/, '').trim())
        .slice(0, 3);

      res.json({
        message: text,
        qiPointsAvailable: 5,
        suggestedActions: actions,
      });
    } catch (err: any) {
      console.error('[/api/gemini/daily-guidance]', err);
      res.status(getErrorStatus(err)).json({
        error: err?.message || 'Daily guidance failed.',
      });
    }
  });

  // Dev / Production Static + Vite Middleware
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // Live API WebSocket Bridge (/live) for real-time Dr. Yu voice consultation
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket) => {
    let session: any = null;
    try {
      const ai = getAiClient();
      session = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
          systemInstruction:
            'You are Dr. Yu, a calm, reassuring Traditional Chinese Medicine clinician on Aura Lens. Greet the patient warmly ("Hi, welcome — let us check how you are feeling and review your facial temperature and energy balance"), ask concise clarifying questions about sleep, hydration, stress, and warmth, and offer safe, gentle TCM guidance (hydration, rest, acupressure, warm congee or tea at The Rod T). Keep spoken turns concise and natural.',
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ status: 'connected' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ inputTranscript: content.inputTranscription.text })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: content.outputTranscription.text })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err: any) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({ error: err?.message || 'Live voice session error.' })
              );
            }
          },
        },
      });
    } catch (err: any) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            error: err?.message || 'Unable to connect to Gemini Live voice session.',
          })
        );
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.audio && session) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
        if (msg.video && session) {
          session.sendRealtimeInput({
            video: { data: msg.video, mimeType: 'image/jpeg' },
          });
        }
        if (msg.text && session) {
          session.sendRealtimeInput({ text: String(msg.text) });
        }
      } catch {
        // ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {
        // already closed
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aura Lens TCM server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
