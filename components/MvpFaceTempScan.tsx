import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Thermometer,
  Camera,
  Scan,
  CheckCircle2,
  Droplets,
  Moon,
  Sparkles,
  ArrowRight,
  MapPin,
  Activity,
  Compass,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  Check,
} from 'lucide-react';
import {
  runMvpTemperatureFaceScan,
  MvpTemperatureScanResult,
} from '../services/gemini';
import { CulturalProfile } from '../services/constitutionEngine';

interface MvpSpecimen {
  id: string;
  label: string;
  sublabel: string;
  imageUrl: string;
  defaultNotes: string;
  defaultHydration: string;
  defaultSleep: string;
  baselineTempF: number;
}

const MVP_SPECIMENS: MvpSpecimen[] = [
  {
    id: 'liver-warmth',
    label: 'Malar Warmth & Tension',
    sublabel: 'Stress / late nights / alcohol flush',
    imageUrl: '/src/assets/images/specimen_liver_heat_1795298537407.jpg',
    defaultNotes: 'Feeling warm across my cheeks and temples, mild headache between eyebrows after a busy week.',
    defaultHydration: 'Only 2 glasses of water today',
    defaultSleep: '5.5 hours, waking around 2 AM',
    baselineTempF: 99.3,
  },
  {
    id: 'damp-tzone',
    label: 'Heavy T-Zone & Puffiness',
    sublabel: 'Fast food / post-meal sluggishness',
    imageUrl: '/src/assets/images/specimen_damp_heat_1795298538877.jpg',
    defaultNotes: 'Puffy under-eyes, oily forehead, heavy stomach after takeout lunches.',
    defaultHydration: 'Mostly iced coffee, little plain water',
    defaultSleep: '6.5 hours, waking groggy',
    baselineTempF: 98.9,
  },
  {
    id: 'yin-dryness',
    label: 'Dry Complexion & Fatigue',
    sublabel: 'Screen fatigue / low greens',
    imageUrl: '/src/assets/images/specimen_yin_deficiency_1795298538458.jpg',
    defaultNotes: 'Dry lips and skin, tired eyes, pale complexion and afternoon exhaustion.',
    defaultHydration: 'Dry throat, 3 cups water',
    defaultSleep: '6 hours, restless',
    baselineTempF: 98.2,
  },
  {
    id: 'balanced-baseline',
    label: 'Balanced Baseline Check',
    sublabel: 'Rested / clear complexion',
    imageUrl: '/src/assets/images/specimen_balanced_shen_1795298538946.jpg',
    defaultNotes: 'Feeling well-rested, checking daily preventive meridian balance.',
    defaultHydration: '2 liters warm water & herbal tea',
    defaultSleep: '8 hours uninterrupted',
    baselineTempF: 98.6,
  },
];

interface MvpFaceTempScanProps {
  onScanComplete: (result: MvpTemperatureScanResult, capturedImageUrl?: string) => void;
  onJumpToModule: (
    tab: 'mvp' | 'concierge' | 'diagnostics' | 'pulse' | 'clock' | 'report' | 'ai-studio'
  ) => void;
}

export const MvpFaceTempScan: React.FC<MvpFaceTempScanProps> = ({
  onScanComplete,
  onJumpToModule,
}) => {
  const [selectedSpecimen, setSelectedSpecimen] = useState<MvpSpecimen>(MVP_SPECIMENS[0]);
  const [symptomNotes, setSymptomNotes] = useState(MVP_SPECIMENS[0].defaultNotes);
  const [hydrationStatus, setHydrationStatus] = useState(MVP_SPECIMENS[0].defaultHydration);
  const [sleepHours, setSleepHours] = useState(MVP_SPECIMENS[0].defaultSleep);
  const [culturalProfile, setCulturalProfile] = useState<CulturalProfile>('Standard');

  const [useCamera, setUseCamera] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<MvpTemperatureScanResult | null>(null);
  const [showDemoMap, setShowDemoMap] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
    setUseCamera(false);
  };

  const startCamera = async () => {
    try {
      setCameraError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setUseCamera(true);
      }
    } catch {
      setCameraError('Camera permission unavailable — choose any clinical face preset to scan.');
      setUseCamera(false);
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedImage(dataUrl);
    stopCamera();
  };

  const handleSelectSpecimen = (spec: MvpSpecimen) => {
    setSelectedSpecimen(spec);
    setCapturedImage(null);
    setSymptomNotes(spec.defaultNotes);
    setHydrationStatus(spec.defaultHydration);
    setSleepHours(spec.defaultSleep);
    setScanError(null);
  };

  const handleRunTemperatureScan = async () => {
    setIsScanning(true);
    setScanError(null);
    try {
      const result = await runMvpTemperatureFaceScan({
        specimenLabel: capturedImage ? 'Live Camera Facial Capture' : selectedSpecimen.label,
        symptomNotes,
        hydrationStatus,
        sleepHours,
        culturalProfile,
        imageDataUrl: capturedImage,
      });
      setScanResult(result);
      onScanComplete(result, capturedImage || selectedSpecimen.imageUrl);
    } catch (err: any) {
      setScanError(err?.message || 'Unable to reach Gemini thermal scan endpoint.');
    } finally {
      setIsScanning(false);
    }
  };

  const activeImageSrc = capturedImage || selectedSpecimen.imageUrl;

  return (
    <div className="space-y-6">
      {/* "Where is the MVP in this Demo?" Guided Tour Map */}
      <div className="glass-panel p-4 md:p-5 border border-cyan-500/30 bg-[#04151d]/90">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-sm font-sans font-bold text-white">
              Where the MVP Lives in This Demo
            </h2>
            <span className="text-xs font-mono text-slate-400">
              · Problem → Face Temperature Scan → Solution → Outcome
            </span>
          </div>
          <button
            onClick={() => setShowDemoMap(!showDemoMap)}
            className="text-xs font-mono text-cyan-300 hover:text-cyan-200 self-start sm:self-auto"
          >
            {showDemoMap ? 'Hide Roadmap' : 'Show Roadmap'}
          </button>
        </div>

        {showDemoMap && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
            <button
              onClick={() => onJumpToModule('mvp')}
              className="p-3 rounded-xl bg-[#020b0f]/80 border border-cyan-400/40 text-left hover:border-cyan-300 transition-colors"
            >
              <div className="text-[11px] font-mono text-cyan-300 font-bold">
                01. Welcome &amp; Problem
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Skin barrier stress vs. systemic heat without panic or organ-failure myths.
              </p>
            </button>
            <button
              onClick={() => onJumpToModule('mvp')}
              className="p-3 rounded-xl bg-[#020b0f]/80 border border-cyan-500/25 text-left hover:border-cyan-300 transition-colors"
            >
              <div className="text-[11px] font-mono text-emerald-300 font-bold">
                02. Face Temperature Scan
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Camera or specimen scan reading Forehead, Glabella, Malar &amp; Jawline thermal zones.
              </p>
            </button>
            <button
              onClick={() => onJumpToModule('diagnostics')}
              className="p-3 rounded-xl bg-[#020b0f]/80 border border-cyan-500/25 text-left hover:border-cyan-300 transition-colors"
            >
              <div className="text-[11px] font-mono text-amber-300 font-bold">
                03. Meridian &amp; Pulse Solution
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Jump to 12-Meridian Qi flow &amp; live Pulse Waveform synchronized to your scan.
              </p>
            </button>
            <button
              onClick={() => onJumpToModule('ai-studio')}
              className="p-3 rounded-xl bg-[#020b0f]/80 border border-cyan-500/25 text-left hover:border-cyan-300 transition-colors"
            >
              <div className="text-[11px] font-mono text-cyan-200 font-bold">
                04. Actionable AI Outcome
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Hydration plan, acupoints, The Rod T foods, Live Voice Dr. Yu, Maps &amp; Lyria soundscape.
              </p>
            </button>
          </div>
        )}
      </div>

      {/* Main MVP Card: Hi, welcome — let's take your temperature */}
      <div className="glass-panel p-6 md:p-8 bg-gradient-to-br from-[#051a23]/95 via-[#06202a]/90 to-[#030e14]/95 border border-cyan-500/30 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-cyan-500/20 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-300">
              <Thermometer className="w-4 h-4" />
              <span>Aura Lens MVP · Thermal &amp; Barrier Intake</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-serif font-bold text-white leading-tight">
              "Hi, welcome — let's take your temperature with a quick face scan."
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              <strong className="text-white">The Problem:</strong> Everyday stress, dehydration, and harsh cleansers create localized facial heat and redness that traditional myths mislabel as organ failure. Our two-layer scan reads your thermal zones first, then aligns safe meridian, pulse, and dietary outcomes.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            {useCamera ? (
              <>
                <button
                  onClick={capturePhoto}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Check className="w-4 h-4" /> Capture Face Frame
                </button>
                <button
                  onClick={stopCamera}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold whitespace-nowrap"
                >
                  Cancel Camera
                </button>
              </>
            ) : (
              <button
                onClick={startCamera}
                className="px-4 py-2.5 rounded-xl bg-cyan-950/90 hover:bg-cyan-900 border border-cyan-400/40 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Camera className="w-4 h-4 text-cyan-400" /> Use Live Camera
              </button>
            )}
          </div>
        </div>

        {cameraError && (
          <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{cameraError}</span>
          </div>
        )}

        {/* Scan Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Facial Thermal Reticle Stage */}
          <div className="lg:col-span-5 space-y-4">
            <div className="relative aspect-square max-w-[360px] mx-auto rounded-2xl overflow-hidden bg-[#020b0f] border border-cyan-500/35 shadow-2xl">
              {useCamera ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover scale-x-[-1]"
                />
              ) : (
                <img
                  src={activeImageSrc}
                  alt={selectedSpecimen.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}

              {/* Thermal HUD Reticle Overlay */}
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute inset-6 border border-cyan-400/40 rounded-2xl"></div>
                {/* Thermal Zone Badges */}
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#020b0f]/85 border border-cyan-500/40 text-[11px] font-mono text-cyan-200 tabular-nums">
                  {scanResult
                    ? `Peak: ${scanResult.estimatedTempF.toFixed(1)}°F (${scanResult.estimatedTempC.toFixed(1)}°C)`
                    : `Est. Surface: ${selectedSpecimen.baselineTempF.toFixed(1)}°F`}
                </div>

                {/* Forehead / Glabella / Malar Thermal Points */}
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-[#020b0f]/80 border border-amber-400/50 text-[10px] font-mono text-amber-300 tabular-nums"
                  style={{ top: '24%', left: '50%' }}
                >
                  Yintang{' '}
                  {scanResult ? `${scanResult.thermalZones.glabellaF.toFixed(1)}°F` : 'Scan'}
                </div>
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-[#020b0f]/80 border border-rose-400/50 text-[10px] font-mono text-rose-300 tabular-nums"
                  style={{ top: '53%', left: '30%' }}
                >
                  Malar{' '}
                  {scanResult ? `${scanResult.thermalZones.malarCheeksF.toFixed(1)}°F` : 'Scan'}
                </div>
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-[#020b0f]/80 border border-emerald-400/50 text-[10px] font-mono text-emerald-300 tabular-nums"
                  style={{ top: '76%', left: '50%' }}
                >
                  Jawline{' '}
                  {scanResult ? `${scanResult.thermalZones.jawlineF.toFixed(1)}°F` : 'Scan'}
                </div>
              </div>

              {isScanning && (
                <div className="absolute inset-0 bg-[#020b0f]/80 backdrop-blur-sm flex flex-col items-center justify-center gap-3 z-20">
                  <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin" />
                  <span className="text-xs font-mono text-cyan-200 tracking-wider uppercase">
                    Scanning Facial Thermal Zones...
                  </span>
                </div>
              )}
            </div>

            {/* Sample Presets */}
            <div className="grid grid-cols-2 gap-2">
              {MVP_SPECIMENS.map((spec) => (
                <button
                  key={spec.id}
                  onClick={() => handleSelectSpecimen(spec)}
                  className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                    selectedSpecimen.id === spec.id && !capturedImage
                      ? 'bg-cyan-950/80 border-cyan-400 text-white'
                      : 'bg-[#04141c]/70 border-cyan-500/20 text-slate-300 hover:border-cyan-500/40'
                  }`}
                >
                  <img
                    src={spec.imageUrl}
                    alt={spec.label}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-lg object-cover shrink-0 border border-cyan-500/30"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold truncate">{spec.label}</div>
                    <div className="text-[10px] text-slate-400 truncate">{spec.sublabel}</div>
                  </div>
                </button>
              ))}
            </div>
            <canvas ref={canvasRef} className="hidden" />
          </div>

          {/* Right: Quick Intake + Scan Trigger + Problem -> Solution -> Outcome */}
          <div className="lg:col-span-7 space-y-4">
            <div className="p-5 rounded-2xl bg-[#020b0f]/75 border border-cyan-500/25 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-mono text-cyan-300 block mb-1">
                    Hydration Today
                  </label>
                  <input
                    type="text"
                    value={hydrationStatus}
                    onChange={(e) => setHydrationStatus(e.target.value)}
                    className="glass-input w-full px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-mono text-cyan-300 block mb-1">
                    Sleep &amp; Rest
                  </label>
                  <input
                    type="text"
                    value={sleepHours}
                    onChange={(e) => setSleepHours(e.target.value)}
                    className="glass-input w-full px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-mono text-cyan-300 block mb-1">
                  How are you feeling right now? (Thermal &amp; Barrier Context)
                </label>
                <textarea
                  rows={2}
                  value={symptomNotes}
                  onChange={(e) => setSymptomNotes(e.target.value)}
                  className="glass-input w-full px-3 py-2 text-xs text-white resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-mono text-slate-400 mr-1">Guardrail:</span>
                  {(['Standard', 'Halal', 'Kosher', 'Vegetarian', 'Strict Ayurvedic'] as CulturalProfile[]).map(
                    (prof) => (
                      <button
                        key={prof}
                        onClick={() => setCulturalProfile(prof)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors ${
                          culturalProfile === prof
                            ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                            : 'bg-[#04141c] border-cyan-500/20 text-slate-400 hover:text-white'
                        }`}
                      >
                        {prof}
                      </button>
                    )
                  )}
                </div>

                <button
                  onClick={handleRunTemperatureScan}
                  disabled={isScanning}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 shadow-lg whitespace-nowrap"
                >
                  <Scan className="w-4 h-4" />
                  {isScanning ? 'Analyzing Thermal Scan...' : 'Run Temperature & Face Scan'}
                </button>
              </div>

              {scanError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                  {scanError}
                </div>
              )}
            </div>

            {/* Problem -> Solution -> Outcome Live Output */}
            <AnimatePresence mode="wait">
              {scanResult ? (
                <motion.div
                  key="scan-result"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="grid grid-cols-1 md:grid-cols-3 gap-4"
                >
                  {/* PROBLEM */}
                  <div className="p-4 rounded-2xl bg-[#020b0f]/90 border border-rose-500/30 space-y-2">
                    <div className="text-xs font-mono font-bold text-rose-300 uppercase">
                      01 · Problem Readout
                    </div>
                    <div className="text-lg font-mono font-bold text-white tabular-nums">
                      {scanResult.estimatedTempF.toFixed(1)}°F{' '}
                      <span className="text-xs font-normal text-slate-400">
                        ({scanResult.thermalStatus})
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {scanResult.problemSummary}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-slate-800">
                      <strong className="text-slate-200">Barrier Audit:</strong>{' '}
                      {scanResult.barrierLayerAudit}
                    </p>
                  </div>

                  {/* SOLUTION */}
                  <div className="p-4 rounded-2xl bg-[#020b0f]/90 border border-cyan-400/40 space-y-2">
                    <div className="text-xs font-mono font-bold text-cyan-300 uppercase">
                      02 · Dual-Layer Solution
                    </div>
                    <div className="text-sm font-bold text-white">
                      {scanResult.constitutionalPattern}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {scanResult.solutionSummary}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      <button
                        onClick={() => onJumpToModule('diagnostics')}
                        className="px-2.5 py-1 rounded-lg bg-cyan-950 border border-cyan-400/40 text-[11px] font-mono text-cyan-200 flex items-center gap-1 hover:bg-cyan-900"
                      >
                        <Compass className="w-3 h-3" /> {scanResult.activeOrgan} Meridian
                      </button>
                      <button
                        onClick={() => onJumpToModule('pulse')}
                        className="px-2.5 py-1 rounded-lg bg-cyan-950 border border-emerald-400/40 text-[11px] font-mono text-emerald-200 flex items-center gap-1 hover:bg-cyan-900"
                      >
                        <Activity className="w-3 h-3" /> Pulse Wave
                      </button>
                    </div>
                  </div>

                  {/* OUTCOME */}
                  <div className="p-4 rounded-2xl bg-[#020b0f]/90 border border-emerald-400/40 space-y-2.5">
                    <div className="text-xs font-mono font-bold text-emerald-300 uppercase">
                      03 · Actionable Outcome
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-200">
                      {scanResult.outcomeChecklist.slice(0, 3).map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="pt-2 border-t border-slate-800 space-y-1 text-[11px]">
                      <div className="text-cyan-300 font-mono">
                        Acupoint: {scanResult.recommendedAcupoint}
                      </div>
                      <div className="text-amber-300 font-mono">
                        The Rod T ({culturalProfile}):{' '}
                        {scanResult.rodTRecommendations.slice(0, 2).join(', ')}
                      </div>
                    </div>
                  </div>
                </motion.div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-2xl bg-[#020b0f]/60 border border-cyan-500/20 space-y-1.5">
                    <div className="text-xs font-mono font-bold text-cyan-300">1. Problem</div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Identifies surface thermal spikes, barrier dehydration, and stress redness without diagnostic myths.
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#020b0f]/60 border border-cyan-500/20 space-y-1.5">
                    <div className="text-xs font-mono font-bold text-emerald-300">2. Solution</div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Syncs your facial temperature scan into the 12-Meridian map, Pulse waveform, and Safety-Guarded Constitution Engine.
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#020b0f]/60 border border-cyan-500/20 space-y-1.5">
                    <div className="text-xs font-mono font-bold text-amber-300">3. Outcome</div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Delivers hydration, rest, acupressure, safe Rod T foods, nearby clinics via Google Maps, and healing soundscapes.
                    </p>
                  </div>
                </div>
              )}
            </AnimatePresence>

            {scanResult && (
              <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{scanResult.safetyNote}</span>
                </div>
                <button
                  onClick={() => onJumpToModule('ai-studio')}
                  className="text-cyan-300 hover:text-cyan-200 font-mono text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Open Live Voice, Maps &amp; Lyria Studio <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
