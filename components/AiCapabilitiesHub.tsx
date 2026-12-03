import React, { useState, useRef, useEffect } from 'react';
import {
  Mic,
  MicOff,
  MapPin,
  Music,
  Image as ImageIcon,
  Video,
  ExternalLink,
  RefreshCw,
  Volume2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  findLocalTcmPlaces,
  generateHealingMusic,
  generateHealthImage,
  generateHealthVideo,
  MapPlaceResult,
  VisualOptions,
} from '../services/gemini';

interface AiCapabilitiesHubProps {
  activeElement?: string;
  activeSyndrome?: string;
  visualOptions?: VisualOptions;
}

function floatTo16BitPcmBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768.0;
  }
  return float32;
}

export const AiCapabilitiesHub: React.FC<AiCapabilitiesHubProps> = ({
  activeElement = 'Wood',
  activeSyndrome = 'Balanced Qi',
  visualOptions,
}) => {
  // 1. Live API Voice State
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveLogs, setLiveLogs] = useState<Array<{ speaker: string; text: string }>>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);

  // 2. Google Maps Grounding State
  const [mapsQuery, setMapsQuery] = useState(
    'Acupuncture clinic, Chinese herbalist, and organic whole-food market'
  );
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [mapsResponseText, setMapsResponseText] = useState('');
  const [mapPlaces, setMapPlaces] = useState<MapPlaceResult[]>([]);

  // 3. Lyria Healing Music State
  const [musicElement, setMusicElement] = useState(activeElement);
  const [musicLoading, setMusicLoading] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicAudioUrl, setMusicAudioUrl] = useState<string | null>(null);
  const [musicNotes, setMusicNotes] = useState('');

  // 4. Image & Omni Video State
  const [mediaPrompt, setMediaPrompt] = useState(
    'Warm organic chrysanthemum tea with lotus root congee in celadon stoneware, morning sunlight'
  );
  const [mediaLoading, setMediaLoading] = useState<'image' | 'video' | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);

  useEffect(() => {
    setMusicElement(activeElement);
  }, [activeElement]);

  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, []);

  const stopLiveSession = () => {
    wsRef.current?.close();
    wsRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    inputCtxRef.current?.close().catch(() => {});
    inputCtxRef.current = null;
    outputCtxRef.current?.close().catch(() => {});
    outputCtxRef.current = null;
    nextStartTimeRef.current = 0;
    setLiveConnected(false);
    setLiveConnecting(false);
  };

  const startLiveSession = async () => {
    setLiveError(null);
    setLiveConnecting(true);
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          const base64 = floatTo16BitPcmBase64(e.inputBuffer.getChannelData(0));
          wsRef.current.send(JSON.stringify({ audio: base64 }));
        }
      };

      ws.onopen = () => {
        setLiveConnected(true);
        setLiveConnecting(false);
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.error) {
          setLiveError(msg.error);
          stopLiveSession();
          return;
        }
        if (msg.inputTranscript) {
          setLiveLogs((prev) => [...prev.slice(-8), { speaker: 'You', text: msg.inputTranscript }]);
        }
        if (msg.outputTranscript) {
          setLiveLogs((prev) => [
            ...prev.slice(-8),
            { speaker: 'Dr. Yu (Live)', text: msg.outputTranscript },
          ]);
        }
        if (msg.interrupted && outputCtxRef.current) {
          nextStartTimeRef.current = outputCtxRef.current.currentTime;
        }
        if (msg.audio && outputCtxRef.current) {
          const pcm = base64ToFloat32Pcm(msg.audio);
          const buffer = outputCtxRef.current.createBuffer(1, pcm.length, 24000);
          buffer.getChannelData(0).set(pcm);
          const srcNode = outputCtxRef.current.createBufferSource();
          srcNode.buffer = buffer;
          srcNode.connect(outputCtxRef.current.destination);
          const startAt = Math.max(
            outputCtxRef.current.currentTime,
            nextStartTimeRef.current
          );
          srcNode.start(startAt);
          nextStartTimeRef.current = startAt + buffer.duration;
        }
      };

      ws.onerror = () => {
        setLiveError('Live WebSocket connection encountered an error.');
        stopLiveSession();
      };

      ws.onclose = () => {
        setLiveConnected(false);
        setLiveConnecting(false);
      };
    } catch (err: any) {
      setLiveError(err?.message || 'Microphone permission or Live API initialization failed.');
      stopLiveSession();
    }
  };

  const handleFindPlaces = async (useBrowserGeo: boolean) => {
    setMapsLoading(true);
    setMapsError(null);
    try {
      let coords: { latitude: number; longitude: number } | undefined;
      if (useBrowserGeo && 'geolocation' in navigator) {
        coords = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) =>
              resolve({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              }),
            () => reject(new Error('Location permission denied; try adding a city name above.')),
            { timeout: 8000 }
          );
        });
      }
      const res = await findLocalTcmPlaces({
        query: mapsQuery,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
      });
      setMapsResponseText(res.text);
      setMapPlaces(res.places || []);
    } catch (err: any) {
      setMapsError(err?.message || 'Google Maps lookup failed.');
    } finally {
      setMapsLoading(false);
    }
  };

  const handleGenerateMusic = async () => {
    setMusicLoading(true);
    setMusicError(null);
    try {
      const res = await generateHealingMusic({
        element: musicElement,
        syndrome: activeSyndrome,
      });
      setMusicAudioUrl(res.audioDataUrl);
      setMusicNotes(res.lyrics);
    } catch (err: any) {
      setMusicError(err?.message || 'Lyria music generation failed.');
    } finally {
      setMusicLoading(false);
    }
  };

  const handleGenerateMedia = async (type: 'image' | 'video') => {
    setMediaLoading(type);
    setMediaError(null);
    try {
      if (type === 'image') {
        const url = await generateHealthImage(mediaPrompt, visualOptions, true);
        setGeneratedImageUrl(url);
      } else {
        const url = await generateHealthVideo(mediaPrompt, {
          ...visualOptions,
          aspectRatio: '16:9',
        });
        setGeneratedVideoUrl(url);
      }
    } catch (err: any) {
      setMediaError(err?.message || `Failed to generate ${type}.`);
    } finally {
      setMediaLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="glass-panel p-6 md:p-8 border border-cyan-500/30 bg-[#04151d]/90 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-cyan-500/20 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-300">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span>Integrated Gemini AI Capabilities</span>
            </div>
            <h2 className="text-xl font-serif font-bold text-white mt-1">
              Live Voice Consultation, Google Maps Care Finder &amp; Multimodal Therapy
            </h2>
          </div>
          <span className="text-xs font-mono text-slate-400">
            All SDK execution routed server-side via Express
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 1. Real-Time Live Voice Dr. Yu (gemini-3.8-live) */}
          <div className="p-5 rounded-2xl bg-[#020b0f]/80 border border-cyan-500/25 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-mono font-bold text-white">
                  Dr. Yu Live Voice Session (gemini-3.8-live)
                </h3>
              </div>
              <button
                onClick={liveConnected ? stopLiveSession : startLiveSession}
                disabled={liveConnecting}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  liveConnected
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                }`}
              >
                {liveConnected ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" /> End Live Call
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />{' '}
                    {liveConnecting ? 'Connecting...' : 'Start Live Voice'}
                  </>
                )}
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Low-latency bidirectional audio over WebSocket (16kHz capture, 24kHz PCM playback). Speak naturally with Dr. Yu about your temperature scan or symptoms.
            </p>

            {liveError && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{liveError}</span>
              </div>
            )}

            <div className="h-36 overflow-y-auto p-3 rounded-xl bg-[#04141c] border border-cyan-500/20 space-y-2 text-xs scrollbar-organic">
              {liveLogs.length === 0 ? (
                <span className="text-slate-500 font-mono">
                  {liveConnected
                    ? 'Listening — speak into your microphone...'
                    : 'Click Start Live Voice to begin real-time spoken triage.'}
                </span>
              ) : (
                liveLogs.map((item, i) => (
                  <div key={i} className="leading-relaxed">
                    <span className="font-mono font-bold text-cyan-300">{item.speaker}: </span>
                    <span className="text-slate-200">{item.text}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 2. Lyria Five-Element Healing Soundscape */}
          <div className="p-5 rounded-2xl bg-[#020b0f]/80 border border-cyan-500/25 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Music className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-mono font-bold text-white">
                  Five-Element Lyria Soundscape (lyria-3-clip-preview)
                </h3>
              </div>
              <button
                onClick={handleGenerateMusic}
                disabled={musicLoading}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                {musicLoading ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Music className="w-3.5 h-3.5" />
                )}
                {musicLoading ? 'Composing...' : 'Compose 30s Audio'}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['Wood', 'Fire', 'Earth', 'Metal', 'Water'] as const).map((el) => (
                <button
                  key={el}
                  onClick={() => setMusicElement(el)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono border transition-colors ${
                    musicElement === el
                      ? 'bg-emerald-950 border-emerald-400 text-emerald-200'
                      : 'bg-[#04141c] border-cyan-500/20 text-slate-400 hover:text-white'
                  }`}
                >
                  {el} Tone
                </button>
              ))}
            </div>

            {musicError && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                {musicError}
              </div>
            )}

            {musicAudioUrl ? (
              <div className="space-y-2">
                <audio controls src={musicAudioUrl} className="w-full" />
                {musicNotes && (
                  <p className="text-[11px] text-slate-400 line-clamp-2">{musicNotes}</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Synthesize traditional pentatonic Wu Xing frequencies (Jue, Zhi, Gong, Shang, Yu) matched to your active organ balance ({activeSyndrome}).
              </p>
            )}
          </div>

          {/* 3. Google Maps Grounding: Nearby Care & Organic Counters */}
          <div className="p-5 rounded-2xl bg-[#020b0f]/80 border border-cyan-500/25 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-mono font-bold text-white">
                  Google Maps Grounding: Clinics &amp; Herbal Markets
                </h3>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={mapsQuery}
                onChange={(e) => setMapsQuery(e.target.value)}
                placeholder="Include a city or use your GPS location..."
                className="glass-input flex-1 px-3 py-2 text-xs text-white"
              />
              <button
                onClick={() => handleFindPlaces(true)}
                disabled={mapsLoading}
                className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
              >
                {mapsLoading ? 'Searching...' : 'Near Me (GPS)'}
              </button>
              <button
                onClick={() => handleFindPlaces(false)}
                disabled={mapsLoading}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-semibold whitespace-nowrap"
              >
                Search Query
              </button>
            </div>

            {mapsError && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                {mapsError}
              </div>
            )}

            {mapsResponseText && (
              <p className="text-xs text-slate-300 leading-relaxed max-h-28 overflow-y-auto scrollbar-organic">
                {mapsResponseText}
              </p>
            )}

            {mapPlaces.length > 0 && (
              <div className="space-y-2 max-h-40 overflow-y-auto scrollbar-organic">
                {mapPlaces.map((place, idx) => (
                  <a
                    key={idx}
                    href={place.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2.5 rounded-xl bg-[#04141c] border border-cyan-500/25 hover:border-cyan-400 flex items-center justify-between gap-2 text-xs transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-cyan-200 truncate">{place.title}</div>
                      {place.snippet && (
                        <div className="text-[11px] text-slate-400 truncate">{place.snippet}</div>
                      )}
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* 4. Visual & Omni Video Prescription (Nano Banana 2.1 + Omni Flash Interactions API) */}
          <div className="p-5 rounded-2xl bg-[#020b0f]/80 border border-cyan-500/25 space-y-4">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-mono font-bold text-white">
                Botanical Visual &amp; Omni Video Therapy
              </h3>
            </div>

            <textarea
              rows={2}
              value={mediaPrompt}
              onChange={(e) => setMediaPrompt(e.target.value)}
              className="glass-input w-full px-3 py-2 text-xs text-white resize-none"
            />

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleGenerateMedia('image')}
                disabled={mediaLoading !== null}
                className="px-3.5 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                {mediaLoading === 'image' ? 'Rendering Image...' : 'Generate Visual (Nano Banana 2.1)'}
              </button>
              <button
                onClick={() => handleGenerateMedia('video')}
                disabled={mediaLoading !== null}
                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Video className="w-3.5 h-3.5" />
                {mediaLoading === 'video' ? 'Synthesizing Video...' : 'Generate 6s Video (Omni Flash)'}
              </button>
            </div>

            {mediaError && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                {mediaError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {generatedImageUrl && (
                <img
                  src={generatedImageUrl}
                  alt="Generated healing therapy"
                  referrerPolicy="no-referrer"
                  className="w-full h-36 object-cover rounded-xl border border-cyan-500/30"
                />
              )}
              {generatedVideoUrl && (
                <video
                  src={generatedVideoUrl}
                  controls
                  className="w-full h-36 object-cover rounded-xl border border-emerald-500/30 bg-black"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
