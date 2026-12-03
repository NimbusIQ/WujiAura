import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  Sparkles,
  Activity,
  Wind,
  Droplet,
  Flame,
  Mountain,
  Shield,
  Radio,
  Eye,
  Compass,
} from 'lucide-react';

interface VisualizerProps {
  data: any;
  view?: 'HOLOGRAPHIC' | 'DATA' | 'WUXING' | 'TELEMETRY';
  activeElementOverride?: string;
  activeOrganOverride?: string;
}

interface OrganMetric {
  name: string;
  chinese: string;
  element: 'Wood' | 'Fire' | 'Earth' | 'Metal' | 'Water';
  qiLevel: number;
  harmonicState: string;
  meridian: string;
  color: string;
  glow: string;
}

interface MeridianChannel {
  id: string;
  name: string;
  chinese: string;
  element: 'Wood' | 'Fire' | 'Earth' | 'Metal' | 'Water' | 'Extra';
  organ: string;
  color: string;
  pathD: string;
  mirrorPathD?: string;
  qiFlowNote: string;
}

interface AcupointNode {
  id: string;
  name: string;
  chinese: string;
  meridianId: string;
  element: 'Wood' | 'Fire' | 'Earth' | 'Metal' | 'Water' | 'Extra';
  x: number;
  y: number;
  color: string;
  action: string;
}

const DEFAULT_ORGANS: OrganMetric[] = [
  { name: 'Heart', chinese: '心', element: 'Fire', qiLevel: 88, harmonicState: 'Shen Radiant', meridian: 'HT (Shaoyin)', color: '#f43f5e', glow: 'rgba(244, 63, 94, 0.4)' },
  { name: 'Liver', chinese: '肝', element: 'Wood', qiLevel: 74, harmonicState: 'Smoothing Qi', meridian: 'LV (Jueyin)', color: '#10b981', glow: 'rgba(16, 185, 129, 0.4)' },
  { name: 'Spleen', chinese: '脾', element: 'Earth', qiLevel: 82, harmonicState: 'Transforming', meridian: 'SP (Taiyin)', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.4)' },
  { name: 'Lungs', chinese: '肺', element: 'Metal', qiLevel: 91, harmonicState: 'Wei Qi Shield', meridian: 'LU (Taiyin)', color: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.4)' },
  { name: 'Kidney', chinese: '肾', element: 'Water', qiLevel: 79, harmonicState: 'Jing Reservoir', meridian: 'KI (Shaoyin)', color: '#06b6d4', glow: 'rgba(6, 182, 212, 0.4)' },
];

const WUXING_ELEMENTS = [
  { key: 'Wood', label: 'WOOD', chinese: '木', icon: Wind, color: '#10b981', glow: 'rgba(16, 185, 129, 0.5)', organ: 'Liver', angle: -90 },
  { key: 'Fire', label: 'FIRE', chinese: '火', icon: Flame, color: '#f43f5e', glow: 'rgba(244, 63, 94, 0.5)', organ: 'Heart', angle: -18 },
  { key: 'Earth', label: 'EARTH', chinese: '土', icon: Mountain, color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)', organ: 'Spleen', angle: 54 },
  { key: 'Metal', label: 'METAL', chinese: '金', icon: Shield, color: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.5)', organ: 'Lungs', angle: 126 },
  { key: 'Water', label: 'WATER', chinese: '水', icon: Droplet, color: '#06b6d4', glow: 'rgba(6, 182, 212, 0.5)', organ: 'Kidney', angle: 198 },
];

const MERIDIAN_CHANNELS: MeridianChannel[] = [
  {
    id: 'CV_GV',
    name: 'Ren & Du Central Axis',
    chinese: '任督二脉',
    element: 'Extra',
    organ: 'Central Qi Reservoir',
    color: '#22d3ee',
    pathD: 'M 110 14 L 110 165',
    qiFlowNote: 'Governing (Du) & Conception (Ren) vessels balance dorsal Yang and ventral Yin micro-cosmic orbit.',
  },
  {
    id: 'LV',
    name: 'Liver Jueyin Channel',
    chinese: '足厥阴肝经',
    element: 'Wood',
    organ: 'Liver',
    color: '#10b981',
    pathD: 'M 80 302 C 84 265 92 225 97 175 C 99 152 103 128 96 105 L 104 40',
    mirrorPathD: 'M 140 302 C 136 265 128 225 123 175 C 121 152 117 128 124 105 L 116 40',
    qiFlowNote: 'Ascends from big toe (LV-1/LV-3) along medial leg through costal hypochondrium to vertex.',
  },
  {
    id: 'HT_PC',
    name: 'Heart & Pericardium Shaoyin/Jueyin',
    chinese: '手少阴心经 / 手厥阴心包经',
    element: 'Fire',
    organ: 'Heart',
    color: '#f43f5e',
    pathD: 'M 98 86 C 78 96 66 122 50 150 L 34 182',
    mirrorPathD: 'M 122 86 C 142 96 154 122 170 150 L 186 182',
    qiFlowNote: 'Descends from chest center along inner medial arm to wrist (PC-6, HT-7) calming Shen.',
  },
  {
    id: 'SP_ST',
    name: 'Spleen & Stomach Channels',
    chinese: '足太阴脾经 / 足阳明胃经',
    element: 'Earth',
    organ: 'Spleen',
    color: '#f59e0b',
    pathD: 'M 97 46 L 94 118 C 90 155 86 215 84 298',
    mirrorPathD: 'M 123 46 L 126 118 C 130 155 134 215 136 298',
    qiFlowNote: 'Governs middle burner assimilation (CV-12, ST-36, SP-6), transforming nutrients into clear Gu Qi.',
  },
  {
    id: 'LU',
    name: 'Lung Taiyin Channel',
    chinese: '手太阴肺经',
    element: 'Metal',
    organ: 'Lungs',
    color: '#e2e8f0',
    pathD: 'M 94 74 C 76 76 62 104 45 142 L 28 176',
    mirrorPathD: 'M 126 74 C 144 76 158 104 175 142 L 192 176',
    qiFlowNote: 'Originates in Middle Jiao, ascends to upper chest and exits along radial arm border to LU-9 and thumb.',
  },
  {
    id: 'KI',
    name: 'Kidney Shaoyin Channel',
    chinese: '足少阴肾经',
    element: 'Water',
    organ: 'Kidney',
    color: '#06b6d4',
    pathD: 'M 88 306 C 95 262 101 215 102 168 C 103 142 105 112 104 88',
    mirrorPathD: 'M 132 306 C 125 262 119 215 118 168 C 117 142 115 112 116 88',
    qiFlowNote: 'Rises from sole Yongquan (KI-1) through medial ankle Taixi (KI-3) to nourish Essence (Jing) and Dantian.',
  },
];

const ACUPOINT_NODES: AcupointNode[] = [
  { id: 'GV-20', name: 'Baihui', chinese: '百会', meridianId: 'CV_GV', element: 'Extra', x: 110, y: 15, color: '#22d3ee', action: 'Lifts clear Yang, clears mental fog and crown tension.' },
  { id: 'Yintang', name: 'Yintang (Hall of Impression)', chinese: '印堂', meridianId: 'CV_GV', element: 'Wood', x: 110, y: 31, color: '#10b981', action: 'Calms Shen, relieves glabella furrow heat and forehead pressure.' },
  { id: 'CV-12', name: 'Zhongwan', chinese: '中脘', meridianId: 'SP_ST', element: 'Earth', x: 110, y: 112, color: '#f59e0b', action: 'Harmonizes Stomach-Spleen Middle Burner and reduces bloating.' },
  { id: 'LU-9', name: 'Taiyuan', chinese: '太渊', meridianId: 'LU', element: 'Metal', x: 32, y: 168, color: '#e2e8f0', action: 'Tonifies Lung Qi and strengthens cutaneous Wei Qi barrier.' },
  { id: 'PC-6', name: 'Neiguan', chinese: '内关', meridianId: 'HT_PC', element: 'Fire', x: 176, y: 160, color: '#f43f5e', action: 'Unbinds chest tension, calms Heart Fire and nausea.' },
  { id: 'HT-7', name: 'Shenmen', chinese: '神门', meridianId: 'HT_PC', element: 'Fire', x: 184, y: 174, color: '#f43f5e', action: 'Quiets racing mind and promotes deep Yin restorative sleep.' },
  { id: 'ST-36', name: 'Zusanli', chinese: '足三里', meridianId: 'SP_ST', element: 'Earth', x: 85, y: 222, color: '#f59e0b', action: 'Master immunity and digestive vitality point on anterior shin.' },
  { id: 'SP-6', name: 'Sanyinjiao', chinese: '三阴交', meridianId: 'SP_ST', element: 'Earth', x: 127, y: 266, color: '#f59e0b', action: 'Crosses Liver, Spleen & Kidney channels to replenish Blood & Yin.' },
  { id: 'LV-3', name: 'Taichong', chinese: '太冲', meridianId: 'LV', element: 'Wood', x: 82, y: 294, color: '#10b981', action: 'Dredges Liver Qi stagnation and clears rising Heat.' },
  { id: 'KI-3', name: 'Taixi', chinese: '太溪', meridianId: 'KI', element: 'Water', x: 129, y: 292, color: '#06b6d4', action: 'Anchors Kidney Yin & Jing, cools deficiency warmth.' },
];

export const TCMVisualizer: React.FC<VisualizerProps> = ({
  data,
  activeElementOverride,
  activeOrganOverride,
}) => {
  const [activeElement, setActiveElement] = useState<string>('Wood');
  const [selectedOrgan, setSelectedOrgan] = useState<OrganMetric>(DEFAULT_ORGANS[1]);
  const [selectedAcupoint, setSelectedAcupoint] = useState<AcupointNode>(ACUPOINT_NODES[8]); // LV-3
  const [showAllMeridians, setShowAllMeridians] = useState<boolean>(true);
  const miniPulseCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (activeElementOverride) {
      setActiveElement(activeElementOverride);
    }
    if (activeOrganOverride) {
      const match = DEFAULT_ORGANS.find(
        (o) => o.name.toLowerCase() === activeOrganOverride.toLowerCase()
      );
      if (match) {
        setSelectedOrgan(match);
        setActiveElement(match.element);
        const pt = ACUPOINT_NODES.find((p) => p.element === match.element);
        if (pt) setSelectedAcupoint(pt);
      }
    }
  }, [activeElementOverride, activeOrganOverride]);

  // Real-time mini oscilloscope canvas inside the right console
  useEffect(() => {
    const canvas = miniPulseCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let t = 0;

    const drawMiniPulse = () => {
      t += 0.045;
      const w = canvas.width;
      const h = canvas.height;

      ctx.fillStyle = '#020b0f';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(6, 182, 212, 0.1)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 18) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 18) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      const period = 68;
      const base = h * 0.62;
      const amp = h * 0.42;

      ctx.beginPath();
      ctx.strokeStyle = selectedOrgan.color || '#10b981';
      ctx.lineWidth = 2;
      ctx.shadowColor = selectedOrgan.color || '#10b981';
      ctx.shadowBlur = 8;

      for (let x = 0; x < w; x++) {
        const phase = ((x + t * 55) % period) / period;
        let y = base;
        if (phase < 0.2) {
          y -= Math.sin((phase / 0.2) * Math.PI) * amp;
        } else if (phase < 0.38) {
          y -= Math.sin(((phase - 0.2) / 0.18) * Math.PI) * amp * 0.45;
        } else if (phase < 0.5) {
          y += Math.sin(((phase - 0.38) / 0.12) * Math.PI) * amp * 0.18;
        } else if (phase < 0.72) {
          y -= Math.sin(((phase - 0.5) / 0.22) * Math.PI) * amp * 0.28;
        }
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      const scanX = (t * 55) % w;
      const g = ctx.createLinearGradient(scanX - 24, 0, scanX, 0);
      g.addColorStop(0, 'rgba(34, 211, 238, 0)');
      g.addColorStop(1, 'rgba(34, 211, 238, 0.25)');
      ctx.fillStyle = g;
      ctx.fillRect(scanX - 24, 0, 24, h);

      rafId = requestAnimationFrame(drawMiniPulse);
    };

    drawMiniPulse();
    return () => cancelAnimationFrame(rafId);
  }, [selectedOrgan.color]);

  const syndrome = data?.syndrome || {};
  const wuxingInsights = data?.wuxingInsights || [];

  const handleSelectOrgan = (organ: OrganMetric) => {
    setSelectedOrgan(organ);
    setActiveElement(organ.element);
    const matchingPoint = ACUPOINT_NODES.find((p) => p.element === organ.element);
    if (matchingPoint) setSelectedAcupoint(matchingPoint);
  };

  return (
    <div className="w-full space-y-6">
      <div className="relative glass-panel bg-gradient-to-b from-[#051820]/90 via-[#07242e]/80 to-[#030e14]/95 border border-cyan-500/30 p-6 md:p-8 rounded-3xl overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
        <div className="absolute inset-0 bg-hologram-grid opacity-20 pointer-events-none"></div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full bg-cyan-500/5 blur-[120px] pointer-events-none"></div>

        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-cyan-500/20 pb-4 relative z-10">
          <div className="flex items-center gap-4">
            <div className="px-3 py-1.5 rounded-xl bg-cyan-950/80 border border-cyan-400/40 text-cyan-300 font-mono text-xs flex items-center gap-2">
              <Compass className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-bold tracking-wider uppercase">Meridian Bio-Field</span>
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-chinese font-bold text-lg text-emerald-400 tracking-wider">经络全息图</span>
                <div className="h-4 w-[1px] bg-cyan-500/40"></div>
                <h3 className="font-sans font-extrabold text-base md:text-lg tracking-wider text-white uppercase">
                  Modern TCM{' '}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-emerald-400">
                    Organ &amp; Meridian Diagnostics
                  </span>
                </h3>
              </div>
              <p className="text-[11px] font-mono text-cyan-200/70 tracking-wider">
                Zang-Fu Qi Circulation · 12-Channel Acupoint Flow · Five Elements Sheng-Ke Matrix
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAllMeridians(!showAllMeridians)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-all whitespace-nowrap ${
                showAllMeridians
                  ? 'bg-cyan-950/80 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900/70 border-slate-700 text-slate-400 hover:text-cyan-200'
              }`}
            >
              {showAllMeridians ? 'Showing All 12 Meridians' : `Isolating ${activeElement} Channel`}
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/80 border border-cyan-500/25 text-[11px] text-cyan-300 font-mono">
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              <span>Cun-Guan-Chi Sync</span>
            </div>
          </div>
        </div>

        {/* Center Tri-Fold Cockpit */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 relative z-10 items-stretch">
          {/* LEFT CONSOLE (4 Cols): ZANG-FU ORGANS */}
          <div className="lg:col-span-4 space-y-3 flex flex-col justify-between">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-cyan-300">
                  Zang-Fu Organs
                </h4>
              </div>
              <span className="text-[10px] font-mono text-slate-400">Harmonic Qi Index</span>
            </div>

            <div className="space-y-2.5">
              {DEFAULT_ORGANS.map((organ) => {
                const isSelected = selectedOrgan.name === organ.name;
                return (
                  <motion.button
                    key={organ.name}
                    onClick={() => handleSelectOrgan(organ)}
                    whileHover={{ x: 2 }}
                    className={`w-full p-3.5 rounded-2xl text-left transition-all border flex items-center justify-between relative overflow-hidden ${
                      isSelected
                        ? 'bg-cyan-950/80 border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.25)]'
                        : 'bg-[#061e27]/60 border-cyan-500/20 hover:border-cyan-500/40 hover:bg-[#092934]/70'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center font-chinese font-bold text-sm"
                        style={{
                          backgroundColor: `${organ.color}20`,
                          color: organ.color,
                          border: `1px solid ${organ.color}40`,
                        }}
                      >
                        {organ.chinese}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{organ.name}</span>
                          <span className="text-[10px] font-mono text-slate-400">
                            · {organ.element}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 block">
                          {organ.meridian}
                        </span>
                      </div>
                    </div>

                    <div className="text-right tabular-nums">
                      <div className="text-xs font-mono font-bold text-white">
                        <span style={{ color: organ.color }}>{organ.qiLevel}</span>
                        <span className="text-[10px] text-slate-500">%</span>
                      </div>
                      <span className="text-[10px] font-mono text-cyan-300/80">
                        {organ.harmonicState}
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {/* Selected Acupoint Details */}
            <div className="p-3.5 rounded-2xl bg-[#04161d]/90 border border-cyan-500/25 text-xs space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="text-cyan-400 font-bold uppercase">
                  Active Acupoint: {selectedAcupoint.id} ({selectedAcupoint.chinese})
                </span>
                <span className="text-emerald-400">{selectedAcupoint.element}</span>
              </div>
              <p className="text-white font-semibold text-xs">{selectedAcupoint.name}</p>
              <p className="text-[11px] leading-relaxed text-slate-300">
                {selectedAcupoint.action}
              </p>
            </div>
          </div>

          {/* CENTER STAGE (4 Cols): HOLOGRAPHIC ANATOMICAL MERIDIAN PATHWAY MAP */}
          <div className="lg:col-span-4 flex flex-col items-center justify-between relative min-h-[430px] p-4 rounded-2xl bg-[#020b0f]/75 border border-cyan-500/20">
            <div className="w-full flex items-center justify-between text-[10px] font-mono text-cyan-300 z-20">
              <span>INTERACTIVE MERIDIAN ATLAS</span>
              <span className="text-slate-400">Tap acupoint nodes</span>
            </div>

            {/* Five Elements Element Switcher Row */}
            <div className="flex items-center justify-center gap-1.5 flex-wrap z-20 mt-2">
              {WUXING_ELEMENTS.map((el) => {
                const isSelected = activeElement === el.key;
                return (
                  <button
                    key={el.key}
                    onClick={() => {
                      setActiveElement(el.key);
                      const organ = DEFAULT_ORGANS.find((o) => o.element === el.key);
                      if (organ) setSelectedOrgan(organ);
                      const pt = ACUPOINT_NODES.find((p) => p.element === el.key);
                      if (pt) setSelectedAcupoint(pt);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition-all flex items-center gap-1 ${
                      isSelected
                        ? 'bg-cyan-950 text-white border-cyan-400 shadow-sm'
                        : 'bg-[#04141c] text-slate-400 border-cyan-500/20 hover:text-cyan-200'
                    }`}
                  >
                    <span style={{ color: el.color }}>{el.chinese}</span>
                    <span>{el.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Anatomical Meridian SVG Stage */}
            <div className="relative w-full max-w-[260px] flex-1 flex items-center justify-center my-1">
              <svg
                viewBox="0 0 220 320"
                className="w-full h-[310px] overflow-visible drop-shadow-[0_0_16px_rgba(6,182,212,0.35)]"
              >
                <defs>
                  <radialGradient id="bodyGlow" cx="50%" cy="45%" r="55%">
                    <stop offset="0%" stopColor="rgba(6,182,212,0.16)" />
                    <stop offset="100%" stopColor="rgba(6,182,212,0)" />
                  </radialGradient>
                </defs>

                {/* Subtle Aura Ring */}
                <circle cx="110" cy="145" r="95" fill="url(#bodyGlow)" />
                <circle
                  cx="110"
                  cy="145"
                  r="98"
                  fill="none"
                  stroke="rgba(34,211,238,0.14)"
                  strokeDasharray="4 4"
                />

                {/* Full Anatomical Silhouette */}
                <g stroke="rgba(148, 163, 184, 0.35)" strokeWidth="1.4" fill="rgba(8, 30, 38, 0.45)">
                  {/* Head & Neck */}
                  <ellipse cx="110" cy="30" rx="18" ry="21" />
                  <path d="M 101 50 L 101 62 L 119 62 L 119 50" />
                  {/* Shoulders, Torso & Pelvis */}
                  <path d="M 101 62 L 68 72 L 62 110 L 76 164 L 144 164 L 158 110 L 152 72 L 119 62 Z" />
                  {/* Left Arm */}
                  <path d="M 68 72 L 42 135 L 25 184 L 36 188 L 54 142 L 71 94" />
                  {/* Right Arm */}
                  <path d="M 152 72 L 178 135 L 195 184 L 184 188 L 166 142 L 149 94" />
                  {/* Left Leg */}
                  <path d="M 78 164 L 74 235 L 74 304 L 91 308 L 93 238 L 104 176" />
                  {/* Right Leg */}
                  <path d="M 142 164 L 146 235 L 146 304 L 129 308 L 127 238 L 116 176" />
                </g>

                {/* Zang-Fu Internal Organ Resonators */}
                <circle cx="105" cy="96" r="6" fill="#f43f5e" opacity={activeElement === 'Fire' ? 0.9 : 0.35} />
                <circle cx="123" cy="108" r="6.5" fill="#10b981" opacity={activeElement === 'Wood' ? 0.9 : 0.35} />
                <circle cx="96" cy="112" r="5.5" fill="#f59e0b" opacity={activeElement === 'Earth' ? 0.9 : 0.35} />
                <ellipse cx="110" cy="84" rx="18" ry="8" fill="none" stroke="#e2e8f0" strokeWidth="1.2" opacity={activeElement === 'Metal' ? 0.85 : 0.3} />
                <circle cx="100" cy="130" r="4.5" fill="#06b6d4" opacity={activeElement === 'Water' ? 0.9 : 0.35} />
                <circle cx="120" cy="130" r="4.5" fill="#06b6d4" opacity={activeElement === 'Water' ? 0.9 : 0.35} />

                {/* 12-Meridian Pathways + Animated Flowing Qi Packets */}
                {MERIDIAN_CHANNELS.map((channel) => {
                  const isActive =
                    channel.element === activeElement || channel.element === 'Extra';
                  if (!showAllMeridians && !isActive) return null;

                  const strokeOpacity = isActive ? 0.95 : 0.28;
                  const strokeWidth = isActive ? 2.4 : 1.1;

                  return (
                    <g key={channel.id}>
                      <path
                        d={channel.pathD}
                        fill="none"
                        stroke={channel.color}
                        strokeWidth={strokeWidth}
                        strokeOpacity={strokeOpacity}
                        strokeLinecap="round"
                      />
                      {channel.mirrorPathD && (
                        <path
                          d={channel.mirrorPathD}
                          fill="none"
                          stroke={channel.color}
                          strokeWidth={strokeWidth}
                          strokeOpacity={strokeOpacity}
                          strokeLinecap="round"
                        />
                      )}

                      {isActive && (
                        <>
                          <path
                            d={channel.pathD}
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth="2"
                            strokeDasharray="4 14"
                            strokeOpacity="0.9"
                          >
                            <animate
                              attributeName="stroke-dashoffset"
                              from="36"
                              to="0"
                              dur="1.6s"
                              repeatCount="indefinite"
                            />
                          </path>
                          {channel.mirrorPathD && (
                            <path
                              d={channel.mirrorPathD}
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="2"
                              strokeDasharray="4 14"
                              strokeOpacity="0.9"
                            >
                              <animate
                                attributeName="stroke-dashoffset"
                                from="36"
                                to="0"
                                dur="1.6s"
                                repeatCount="indefinite"
                              />
                            </path>
                          )}
                        </>
                      )}
                    </g>
                  );
                })}

                {/* Interactive Acupoint Nodes */}
                {ACUPOINT_NODES.map((pt) => {
                  const isHighlighted =
                    pt.element === activeElement || pt.id === selectedAcupoint.id;
                  const isSelected = pt.id === selectedAcupoint.id;

                  return (
                    <g
                      key={pt.id}
                      onClick={() => {
                        setSelectedAcupoint(pt);
                        if (pt.element !== 'Extra') {
                          setActiveElement(pt.element);
                          const organ = DEFAULT_ORGANS.find((o) => o.element === pt.element);
                          if (organ) setSelectedOrgan(organ);
                        }
                      }}
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r="9"
                          fill="none"
                          stroke={pt.color}
                          strokeWidth="1.5"
                          strokeOpacity="0.7"
                        >
                          <animate
                            attributeName="r"
                            values="6;11;6"
                            dur="1.8s"
                            repeatCount="indefinite"
                          />
                        </circle>
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isSelected ? 4.8 : isHighlighted ? 3.8 : 2.8}
                        fill={pt.color}
                        stroke="#020b0f"
                        strokeWidth="1.2"
                      />
                      <text
                        x={pt.x + (pt.x > 115 ? 7 : pt.x < 95 ? -28 : 7)}
                        y={pt.y + 3}
                        fontSize="7.5"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="700"
                        fill={isSelected ? '#ffffff' : 'rgba(203, 213, 225, 0.8)'}
                      >
                        {pt.id}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Active Meridian Footnote */}
            <div className="w-full p-2.5 rounded-xl bg-[#04141c] border border-cyan-500/20 text-[11px] font-mono text-slate-300 z-20">
              <span className="text-cyan-300 font-bold">
                {MERIDIAN_CHANNELS.find((c) => c.element === activeElement)?.name ||
                  'Central Micro-Cosmic Orbit'}
                :{' '}
              </span>
              <span className="font-sans text-slate-300">
                {MERIDIAN_CHANNELS.find((c) => c.element === activeElement)?.qiFlowNote ||
                  MERIDIAN_CHANNELS[0].qiFlowNote}
              </span>
            </div>
          </div>

          {/* RIGHT CONSOLE (4 Cols): LIVE PULSE WAVEFORM & TONGUE ENERGY TELEMETRY */}
          <div className="lg:col-span-4 space-y-4 flex flex-col justify-between">
            <div className="p-4 rounded-2xl bg-[#04161d]/85 border border-cyan-500/25 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-cyan-300">
                    Pulse Waveform Analysis
                  </h4>
                </div>
                <span className="text-[10px] font-mono text-emerald-400 tabular-nums">72 BPM · Live</span>
              </div>

              <div className="w-full bg-[#020b0f] rounded-xl border border-cyan-500/25 overflow-hidden">
                <canvas
                  ref={miniPulseCanvasRef}
                  width={340}
                  height={96}
                  className="w-full h-24 block"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-center font-mono text-[10px]">
                <div className="p-1.5 rounded-lg bg-cyan-950/40 border border-cyan-500/20">
                  <div className="text-slate-400">Cun (寸)</div>
                  <div className="text-cyan-300 font-bold">Moderate</div>
                </div>
                <div className="p-1.5 rounded-lg bg-cyan-950/40 border border-cyan-500/20">
                  <div className="text-slate-400">Guan (关)</div>
                  <div className="text-emerald-400 font-bold">Wiry / Qi</div>
                </div>
                <div className="p-1.5 rounded-lg bg-cyan-950/40 border border-cyan-500/20">
                  <div className="text-slate-400">Chi (尺)</div>
                  <div className="text-amber-400 font-bold">Root Deep</div>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#04161d]/85 border border-cyan-500/25 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-cyan-400" />
                  <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-cyan-300">
                    Tongue Energy Mapping
                  </h4>
                </div>
                <span className="text-[10px] font-mono text-cyan-400">Spectral Coating</span>
              </div>

              <div className="flex items-center gap-4 bg-[#020b0f] p-3 rounded-xl border border-cyan-500/20">
                <div className="w-20 h-24 rounded-full bg-gradient-to-b from-rose-950 via-red-800 to-amber-900 border border-rose-500/40 relative flex items-center justify-center overflow-hidden shrink-0">
                  <div className="absolute top-1 w-8 h-5 rounded-full bg-rose-500/60 blur-[3px]"></div>
                  <div className="w-9 h-11 rounded-xl bg-amber-200/40 blur-[4px]"></div>
                  <div className="absolute left-1 top-4 bottom-4 w-2 bg-emerald-500/30 blur-[2px]"></div>
                  <div className="absolute right-1 top-4 bottom-4 w-2 bg-emerald-500/30 blur-[2px]"></div>
                </div>

                <div className="flex-1 space-y-1.5 font-mono text-[10px]">
                  <div className="flex justify-between border-b border-cyan-500/15 pb-1">
                    <span className="text-slate-400">Body Color:</span>
                    <span className="text-white font-bold">Pale Red</span>
                  </div>
                  <div className="flex justify-between border-b border-cyan-500/15 pb-1">
                    <span className="text-slate-400">Coating:</span>
                    <span className="text-amber-300 font-bold">Thin White-Yellow</span>
                  </div>
                  <div className="flex justify-between border-b border-cyan-500/15 pb-1">
                    <span className="text-slate-400">Moisture:</span>
                    <span className="text-cyan-300 font-bold">Moderate Hydrated</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Clinical Focus:</span>
                    <span className="text-emerald-400 font-bold">Clear {selectedOrgan.name} Qi</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Clinical Diagnostic Hypothesis Footnote */}
        <div className="mt-6 pt-4 border-t border-cyan-500/20 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs font-mono text-slate-300">
          <div className="flex items-center gap-2">
            <span className="text-cyan-300 font-bold uppercase">Clinical Hypothesis:</span>
            <span className="text-slate-300 font-sans italic">
              {syndrome.name
                ? `${syndrome.name} — ${syndrome.hypothesis}`
                : 'Energetic equilibrium mapped across the 12 Meridian Channels and Five Elements network.'}
            </span>
          </div>
          <span className="text-emerald-300 font-bold text-[11px] shrink-0">
            The Rod T Prescriptions Synchronized
          </span>
        </div>
      </div>

      {wuxingInsights.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {wuxingInsights.map((insight: string, idx: number) => (
            <div
              key={idx}
              className="glass-card p-4 flex items-start gap-3 border border-cyan-500/20 bg-[#051820]/70"
            >
              <div className="p-2 rounded-xl bg-cyan-950/80 text-cyan-400 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-wider block">
                  Wuxing Harmonizer
                </span>
                <p className="text-xs text-slate-200 font-light mt-0.5 leading-relaxed italic">
                  "{insight}"
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
