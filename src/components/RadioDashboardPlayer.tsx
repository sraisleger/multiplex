import React, { useMemo, useRef } from 'react';
import {
  Play,
  Pause,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Album, StyleKey, Track } from '../types/album';

interface RadioDashboardPlayerProps {
  album: Album;
  currentTrack: Track;
  currentTrackIndex: number;
  activeStyle: StyleKey;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isTuningStatic: boolean;
  tuningDurationMs: number;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSelectTrack: (index: number) => void;
  onTuneStyle: (style: StyleKey) => void;
  onStepStyle: (direction: -1 | 1) => void;
  onSetVolume: (vol: number) => void;
  onToggleMute: () => void;
}

interface SonicGaugeReading {
  label: string;
  value: number; // 0..100
  displayValue: string;
}

const STYLE_BASE_PROFILES: Record<StyleKey, [number, number, number, number]> = {
  v1: [34, 58, 42, 88],
  v2: [82, 86, 90, 96],
  v3: [18, 24, 62, 94],
  v4: [48, 64, 72, 91],
  v5: [62, 46, 54, 98],
  v6: [94, 70, 80, 76],
  v7: [96, 78, 86, 92],
  v8: [22, 32, 48, 95],
  v9: [28, 40, 76, 100],
};

/**
 * Compute authentic US FM dial frequencies (88.1 - 107.9 MHz, odd tenths)
 */
function getFmFrequency(index: number, total: number): string {
  if (total <= 1) return '98.1';
  const step = Math.round((index / (total - 1)) * 99);
  const tenths = 881 + step * 2;
  return (tenths / 10).toFixed(1);
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function clampPercent(val: number): number {
  return Math.max(4, Math.min(100, Math.round(val)));
}

function MiniFuelGauge({ gauge }: { gauge: SonicGaugeReading }) {
  // Semicircular automotive fuel gauge needle sweep: -68deg (E) to +68deg (F)
  const angle = -68 + (gauge.value / 100) * 136;

  return (
    <div className="rounded-xl bg-[#0c0d11] border border-white/[0.1] px-3 py-2.5 flex flex-col items-center justify-between shadow-[inset_0_2px_10px_rgba(0,0,0,0.8)]">
      <div className="relative w-full max-w-[126px] h-[68px] flex items-end justify-center overflow-hidden">
        <svg viewBox="0 0 120 72" className="w-full h-full" aria-hidden="true">
          <path
            d="M 16 62 A 46 46 0 0 1 104 62"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M 16 62 A 46 46 0 0 1 28 32"
            fill="none"
            stroke="#d4583b"
            strokeOpacity="0.65"
            strokeWidth="4"
            strokeLinecap="round"
          />
          {[-68, -34, 0, 34, 68].map((deg, idx) => {
            const rad = ((deg - 90) * Math.PI) / 180;
            const x1 = 60 + 38 * Math.cos(rad);
            const y1 = 62 + 38 * Math.sin(rad);
            const x2 = 60 + 46 * Math.cos(rad);
            const y2 = 62 + 46 * Math.sin(rad);
            return (
              <line
                key={deg}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={idx === 0 ? '#e36e50' : '#d8d2c5'}
                strokeWidth={idx % 2 === 0 ? 1.8 : 1.1}
                strokeLinecap="round"
              />
            );
          })}
          <text
            x="14"
            y="69"
            fill="#d96e52"
            fontSize="7.5"
            fontFamily="var(--font-mono)"
            fontWeight="600"
          >
            E
          </text>
          <text
            x="55"
            y="26"
            fill="#9fa6b2"
            fontSize="6.5"
            fontFamily="var(--font-mono)"
          >
            1/2
          </text>
          <text
            x="100"
            y="69"
            fill="#e8dfd0"
            fontSize="7.5"
            fontFamily="var(--font-mono)"
            fontWeight="600"
          >
            F
          </text>
        </svg>

        {/* Smoothly Animated Sweeping Needle */}
        <div
          aria-hidden="true"
          className="absolute bottom-[8px] left-1/2 w-[2.5px] h-[44px] -ml-[1.25px] origin-bottom transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <div className="w-full h-full rounded-full bg-gradient-to-t from-[#d65a38] via-[#f29f46] to-[#fff1d6] shadow-[0_0_8px_rgba(242,159,70,0.65)]" />
        </div>

        <div
          aria-hidden="true"
          className="absolute bottom-[3px] left-1/2 -translate-x-1/2 w-3 h-3 rounded-full border border-white/30 bg-gradient-to-b from-[#d8dce3] to-[#565c66]"
        />
      </div>

      <div className="w-full flex items-baseline justify-between gap-1.5 pt-1 border-t border-white/[0.06] text-[11px]">
        <span className="text-[#c8ccd4] truncate font-medium">{gauge.label}</span>
        <span className="font-mono tabular-nums text-[#f2b363] shrink-0">{gauge.displayValue}</span>
      </div>
    </div>
  );
}

export const RadioDashboardPlayer: React.FC<RadioDashboardPlayerProps> = ({
  album,
  currentTrack,
  currentTrackIndex,
  activeStyle,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  isTuningStatic,
  tuningDurationMs,
  onTogglePlay,
  onSeek,
  onPrevTrack,
  onNextTrack,
  onSelectTrack,
  onTuneStyle,
  onStepStyle,
  onSetVolume,
  onToggleMute,
}) => {
  const scrubRef = useRef<HTMLDivElement | null>(null);
  const volumeDragStartY = useRef<number | null>(null);
  const volumeDragStartVal = useRef<number>(volume);

  const trackVariations = currentTrack.activeVariations?.length
    ? currentTrack.activeVariations
    : (['v1'] as StyleKey[]);

  const activeVariationIdx = Math.max(0, trackVariations.indexOf(activeStyle));
  const activeStyleInfo = album.styles[activeStyle] || album.styles.v1;
  const activeStyleLabel =
    currentTrack.variationLabels?.[activeStyle] || activeStyleInfo?.name || activeStyle.toUpperCase();
  const activeFmFreq = getFmFrequency(activeVariationIdx, trackVariations.length);

  const safeDuration = duration > 0 ? duration : currentTrack.duration || 32;
  const progressRatio = Math.max(0, Math.min(1, currentTime / safeDuration));
  const speedoAngle = -125 + progressRatio * 250;

  const dialNeedlePercent =
    trackVariations.length <= 1
      ? 50
      : 7 + (activeVariationIdx / (trackVariations.length - 1)) * 86;

  const effectiveVolume = isMuted ? 0 : volume;
  const volumeKnobAngle = -135 + effectiveVolume * 270;
  const tuneKnobAngle = -90 + activeVariationIdx * 36;

  const sonicGauges: SonicGaugeReading[] = useMemo(() => {
    const base = STYLE_BASE_PROFILES[activeStyle] || [45, 60, 75, 92];
    const tags = activeStyleInfo?.tags || [];
    const offsetSeed = (currentTrack.trackNumber * 11 + activeVariationIdx * 7) % 19;
    const labels = [
      'Thump',
      'Bounce',
      tags[0] ? tags[0].split(' ')[0] : 'Funkiness',
      'Cool',
    ];

    const values = [
      clampPercent(base[0] + (offsetSeed - 9)),
      clampPercent(base[1] + ((offsetSeed * 3) % 17) - 8),
      clampPercent(base[2] + ((offsetSeed * 5) % 15) - 6),
      clampPercent(base[3] + (offsetSeed % 9) - 3),
    ];

    return labels.map((label, i) => ({
      label,
      value: values[i],
      displayValue: values[i] >= 95 ? 'Full' : String(values[i]),
    }));
  }, [activeStyle, activeStyleInfo?.tags, activeVariationIdx, currentTrack.trackNumber]);

  const gaugeTicks = useMemo(() => {
    return Array.from({ length: 21 }, (_, idx) => {
      const ratio = idx / 20;
      const deg = -125 + ratio * 250;
      const isMajor = idx % 5 === 0;
      return { deg, isMajor };
    });
  }, []);

  const handleScrubPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrubRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * safeDuration);
  };

  const handleVolumeKnobPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    volumeDragStartY.current = e.clientY;
    volumeDragStartVal.current = volume;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleVolumeKnobPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (volumeDragStartY.current === null) return;
    const deltaY = volumeDragStartY.current - e.clientY;
    if (Math.abs(deltaY) > 2) {
      const next = Math.max(0, Math.min(1, volumeDragStartVal.current + deltaY / 120));
      onSetVolume(next);
    }
  };

  const handleVolumeKnobPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (volumeDragStartY.current !== null) {
      const moved = Math.abs(volumeDragStartY.current - e.clientY);
      volumeDragStartY.current = null;
      e.currentTarget.releasePointerCapture(e.pointerId);
      if (moved < 3) {
        onToggleMute();
      }
    }
  };

  return (
    <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-8 pt-0 pb-5 sm:pb-6 flex flex-col lg:flex-row items-stretch gap-5">
      {/* MAIN RADIO CONSOLE */}
      <section
        aria-label="Dashboard Radio Instrument Panel"
        className="flex-1 rounded-b-[26px] rounded-t-[14px] overflow-hidden border border-t-0 border-white/[0.12] shadow-[0_28px_80px_rgba(0,0,0,0.75)] flex flex-col justify-between"
        style={{
          background:
            'linear-gradient(180deg, #1b1d24 0%, #14161c 26%, #181b22 27%, #12141a 100%)',
        }}
      >
        {/* Top Console Strip */}
        <div className="px-6 sm:px-8 pt-3.5 pb-3 flex items-center justify-between border-b border-white/[0.08]">
          <div className="flex items-center gap-3 text-xs sm:text-sm text-[#c7cbd3] min-w-0">
            <span className="font-gauge uppercase tracking-[0.18em] text-[#f5efe4] truncate">
              {album.title}
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span className="text-[#9fa6b2] truncate">{album.artist}</span>
          </div>

          <div className="text-xs sm:text-sm text-[#e8dfd0] font-mono tabular-nums tracking-wider shrink-0">
            {String(currentTrackIndex + 1).padStart(2, '0')} /{' '}
            {String(album.tracks.length).padStart(2, '0')}
          </div>
        </div>

        {/* Machined Satin-Chrome Trim Bar */}
        <div
          aria-hidden="true"
          className="h-2 w-full"
          style={{
            background:
              'linear-gradient(180deg, #e5e8ed 0%, #868c96 42%, #393d45 55%, #c5cad2 84%, #686e78 100%)',
          }}
        />

        {/* Main 12-Col Instrument Binnacle: [Left 2x2 Fuel Gauges] - [Center Radio] - [Right Media Playback] */}
        <div className="px-5 sm:px-8 py-5 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start flex-1">
          {/* LEFT CLUSTER (4 cols): 2x2 Fuel-Style Sonic Property Gauges (no top padding, top-aligned with Radio) */}
          <div className="lg:col-span-4 pt-0 mt-0 flex flex-col justify-start">
            <div className="grid grid-cols-2 gap-3">
              {sonicGauges.map((gauge, idx) => (
                <MiniFuelGauge key={idx} gauge={gauge} />
              ))}
            </div>
            <p className="mt-3 text-xs text-[#9fa6b2] leading-relaxed px-1 line-clamp-2">
              {currentTrack.descriptions[activeStyle] || activeStyleInfo?.description}
            </p>
          </div>

          {/* CENTER FOCAL CLUSTER (5 cols): Enlarged Illuminated FM Radio Display + Knobs + Pushbuttons */}
          <div className="lg:col-span-5 pt-0 mt-0 flex flex-col items-center">
            <div
              className="w-full rounded-2xl p-[3px] shadow-[0_16px_42px_rgba(0,0,0,0.7)]"
              style={{
                background:
                  'linear-gradient(180deg, #eceff3 0%, #686e78 46%, #d0d5dd 100%)',
              }}
            >
              <div
                className="rounded-[13px] px-5 sm:px-6 py-5 relative overflow-hidden border border-[#2d1c0c]"
                style={{
                  background: isTuningStatic
                    ? 'linear-gradient(180deg, #3c230f 0%, #241509 55%, #160d05 100%)'
                    : 'linear-gradient(180deg, #27170a 0%, #170e06 55%, #0e0803 100%)',
                }}
              >
                {/* Vacuum-Tube Backlight */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none transition-opacity duration-300"
                  style={{
                    opacity: isTuningStatic ? 1 : 0.78,
                    background:
                      'radial-gradient(ellipse at 50% 45%, rgba(255, 184, 92, 0.3) 0%, rgba(224, 128, 38, 0.08) 62%, transparent 100%)',
                  }}
                />

                {/* Track Header inside Enlarged Radio Window */}
                <div className="relative flex items-baseline justify-between gap-4 pb-3 border-b border-[#f29f46]/25">
                  <h1 className="font-gauge text-2xl sm:text-[28px] font-medium tracking-wide text-[#fff4e0] truncate">
                    {currentTrack.title}
                  </h1>
                  <span className="font-mono text-xs tabular-nums text-[#ebb166] shrink-0">
                    FM {activeFmFreq}
                  </span>
                </div>

                {/* Enlarged FM Frequency Glass Scale (88.1 - 107.9 MHz) */}
                <div className="relative h-20 mt-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] sm:text-xs font-mono tabular-nums text-[#f6cc8b]/90 px-0.5">
                    {trackVariations.map((styleKey, idx) => {
                      const fmFreq = getFmFrequency(idx, trackVariations.length);
                      const isCurrent = styleKey === activeStyle;
                      return (
                        <button
                          key={styleKey}
                          type="button"
                          onClick={() => onTuneStyle(styleKey)}
                          className={`px-1 py-0.5 rounded transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffcf87] ${
                            isCurrent
                              ? 'text-[#fff7e6] font-bold'
                              : 'text-[#dfa35b]/75 hover:text-[#ffe1b0]'
                          }`}
                          title={
                            currentTrack.variationLabels?.[styleKey] ||
                            album.styles[styleKey]?.name ||
                            styleKey
                          }
                        >
                          {fmFreq}
                        </button>
                      );
                    })}
                  </div>

                  {/* Double Hairline Graduations */}
                  <div
                    aria-hidden="true"
                    className="h-4 w-full border-y border-[#e7a34d]/45 flex items-center justify-between px-2"
                  >
                    {Array.from({ length: 33 }).map((_, idx) => (
                      <span
                        key={idx}
                        className={`block w-[1px] ${
                          idx % 4 === 0 ? 'h-3.5 bg-[#f7cb88]/85' : 'h-2 bg-[#d98d3a]/50'
                        }`}
                      />
                    ))}
                  </div>

                  {/* Gradually Gliding Tuning Needle Synchronized to 1-5s Static Crossfade */}
                  <div
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 w-[3.5px] -ml-[1.75px] pointer-events-none"
                    style={{
                      left: `${dialNeedlePercent}%`,
                      transitionProperty: 'left',
                      transitionDuration: `${tuningDurationMs}ms`,
                      transitionTimingFunction: 'cubic-bezier(0.32, 0.04, 0.24, 1)',
                      background:
                        'linear-gradient(180deg, #ff5d2e 0%, #ffd28a 52%, #ff5d2e 100%)',
                      boxShadow: '0 0 14px rgba(255, 118, 52, 0.95)',
                    }}
                  />
                </div>

                {/* Active Variation Name & Sub-Copy */}
                <div className="relative mt-4 pt-3 border-t border-[#f29f46]/25 flex items-baseline justify-between gap-4">
                  <span className="font-gauge uppercase tracking-[0.12em] text-lg sm:text-xl text-[#fff0d4] truncate">
                    {activeStyleLabel}
                  </span>
                  <span className="text-xs text-[#d9b280] truncate max-w-[200px]">
                    {activeStyleInfo?.subtitle}
                  </span>
                </div>
              </div>
            </div>

            {/* Twin Brushed-Chrome Rotary Knobs */}
            <div className="w-full mt-4 flex items-center justify-between gap-4 px-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onPointerDown={handleVolumeKnobPointerDown}
                  onPointerMove={handleVolumeKnobPointerMove}
                  onPointerUp={handleVolumeKnobPointerUp}
                  onWheel={(e) => {
                    e.preventDefault();
                    onSetVolume(Math.max(0, Math.min(1, volume + (e.deltaY < 0 ? 0.05 : -0.05))));
                  }}
                  title="Click to mute, drag up/down or scroll to adjust volume"
                  aria-label={isMuted ? 'Unmute volume knob' : 'Mute or adjust volume knob'}
                  className="w-11 h-11 rounded-full relative shadow-[0_6px_14px_rgba(0,0,0,0.65)] border border-white/25 cursor-ns-resize focus-visible:outline-2 focus-visible:outline-[#f29f46]"
                  style={{
                    background:
                      'radial-gradient(circle at 35% 30%, #f3f5f8 0%, #9ca2ac 48%, #474c54 100%)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 flex justify-center pt-1.5 transition-transform duration-75"
                    style={{ transform: `rotate(${volumeKnobAngle}deg)` }}
                  >
                    <span className="w-1 h-2.5 rounded-full bg-[#14161a]" />
                  </span>
                </button>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleMute}
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                      className="text-[#c7cbd3] hover:text-[#fff1d6] transition-colors cursor-pointer"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-[#e86a3a]" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <span className="text-[11px] font-mono tabular-nums text-[#9fa6b2]">
                      {Math.round((isMuted ? 0 : volume) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => onSetVolume(parseFloat(e.target.value))}
                    aria-label="Volume level"
                    className="w-24 accent-[#f29f46] cursor-pointer h-1.5"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStepStyle(-1)}
                  title="Previous Style (Left Arrow)"
                  aria-label="Tune previous variation"
                  className="h-10 w-10 rounded-full flex items-center justify-center bg-[#1e2129] hover:bg-[#2a2e38] text-[#ece6da] border border-white/[0.15] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f29f46]"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => onStepStyle(1)}
                  onWheel={(e) => {
                    e.preventDefault();
                    onStepStyle(e.deltaY > 0 ? 1 : -1);
                  }}
                  title="Tune Variation (Left / Right Arrow)"
                  aria-label="Tuning dial knob"
                  className="w-11 h-11 rounded-full relative shadow-[0_6px_14px_rgba(0,0,0,0.65)] border border-white/25 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f29f46]"
                  style={{
                    background:
                      'radial-gradient(circle at 35% 30%, #f3f5f8 0%, #9ca2ac 48%, #474c54 100%)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 flex justify-center pt-1.5"
                    style={{
                      transform: `rotate(${tuneKnobAngle}deg)`,
                      transition: `transform ${tuningDurationMs}ms cubic-bezier(0.32, 0.04, 0.24, 1)`,
                    }}
                  >
                    <span className="w-1 h-2.5 rounded-full bg-[#cf4e27]" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onStepStyle(1)}
                  title="Next Style (Right Arrow)"
                  aria-label="Tune next variation"
                  className="h-10 w-10 rounded-full flex items-center justify-center bg-[#1e2129] hover:bg-[#2a2e38] text-[#ece6da] border border-white/[0.15] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f29f46]"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Mechanical Chrome-Tipped Station Pushbuttons */}
            <div
              className="w-full mt-4 grid gap-1.5"
              style={{
                gridTemplateColumns: `repeat(${Math.min(trackVariations.length, 9)}, minmax(0, 1fr))`,
              }}
              role="group"
              aria-label="Style station presets"
            >
              {trackVariations.map((styleKey, idx) => {
                const active = styleKey === activeStyle;
                const styleName =
                  currentTrack.variationLabels?.[styleKey] ||
                  album.styles[styleKey]?.name ||
                  `Style ${idx + 1}`;
                return (
                  <button
                    key={styleKey}
                    type="button"
                    onClick={() => onTuneStyle(styleKey)}
                    title={styleName}
                    aria-pressed={active}
                    className={`h-10 rounded-md border text-xs font-mono tabular-nums transition-all cursor-pointer flex flex-col items-center justify-center gap-1 focus-visible:outline-2 focus-visible:outline-[#ffcf87] ${
                      active
                        ? 'bg-[#e6dfd2] text-[#111317] border-[#ffffff] translate-y-[1px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.35),0_0_14px_rgba(242,159,70,0.35)]'
                        : 'bg-gradient-to-b from-[#ced3dc] to-[#7d8490] text-[#14171c] border-[#aeb5c0] hover:from-[#e2e6ed] hover:to-[#949ca8] shadow-[0_3px_0_#2c3038]'
                    }`}
                  >
                    <span>{idx + 1}</span>
                    <span
                      aria-hidden="true"
                      className={`h-1 w-4 rounded-full ${
                        active ? 'bg-[#de5c2b]' : 'bg-[#2a2e36]/45'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* RIGHT CLUSTER (3 cols): Playback Speedometer + Reset + Scrubber + Transport (Between Radio & Playlist) */}
          <div className="lg:col-span-3 pt-0 mt-0 flex flex-col items-center">
            <div
              className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-full p-2 shadow-[0_14px_34px_rgba(0,0,0,0.65)]"
              style={{
                background:
                  'conic-gradient(from 210deg, #dde1e7, #5d636d 28%, #eef1f5 52%, #4c515a 78%, #dde1e7)',
              }}
            >
              <div
                className="w-full h-full rounded-full relative flex flex-col items-center justify-center border border-white/[0.08]"
                style={{
                  background:
                    'radial-gradient(circle at 50% 42%, #1d2027 0%, #0e1014 72%, #08090c 100%)',
                }}
              >
                <svg
                  viewBox="0 0 200 200"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  <circle
                    cx="100"
                    cy="100"
                    r="76"
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.08)"
                    strokeWidth="4"
                    strokeDasharray="330 480"
                    strokeDashoffset="-75"
                    transform="rotate(145 100 100)"
                  />
                  {gaugeTicks.map((t, i) => {
                    const rad = ((t.deg - 90) * Math.PI) / 180;
                    const rOuter = 86;
                    const rInner = t.isMajor ? 73 : 79;
                    const x1 = 100 + rInner * Math.cos(rad);
                    const y1 = 100 + rInner * Math.sin(rad);
                    const x2 = 100 + rOuter * Math.cos(rad);
                    const y2 = 100 + rOuter * Math.sin(rad);
                    const lit = i / 20 <= progressRatio;
                    return (
                      <line
                        key={t.deg}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={lit ? '#f2a44c' : '#858b96'}
                        strokeOpacity={lit ? 0.95 : 0.45}
                        strokeWidth={t.isMajor ? 2.2 : 1.1}
                        strokeLinecap="round"
                      />
                    );
                  })}
                </svg>

                <div
                  className="absolute inset-0 pointer-events-none transition-transform duration-150 ease-linear"
                  style={{ transform: `rotate(${speedoAngle}deg)` }}
                  aria-hidden="true"
                >
                  <div className="absolute left-1/2 top-5 -translate-x-1/2 w-[3px] h-[60px] rounded-full bg-gradient-to-b from-[#fff2da] via-[#e86a3a] to-transparent shadow-[0_0_10px_rgba(232,106,58,0.75)]" />
                </div>

                <div className="relative z-10 flex flex-col items-center mt-8">
                  <div className="font-mono text-sm sm:text-base font-medium tabular-nums text-[#f5efe4] tracking-wider">
                    {formatClock(currentTime)}
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-[#949aa6] mt-0.5">
                    {formatClock(safeDuration)}
                  </div>
                </div>
              </div>
            </div>

            {/* Reset Button (left) + Horizontal Playback Progress Meter */}
            <div className="w-full max-w-[216px] mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onSeek(0)}
                title="Reset track to beginning"
                aria-label="Reset track to beginning"
                className="h-10 w-10 rounded-full shrink-0 flex items-center justify-center bg-[#1e2129] hover:bg-[#2a2e38] text-[#ece6da] border border-white/[0.16] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f29f46]"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <div
                ref={scrubRef}
                role="slider"
                tabIndex={0}
                aria-label="Track playback position"
                aria-valuemin={0}
                aria-valuemax={Math.round(safeDuration)}
                aria-valuenow={Math.round(currentTime)}
                onClick={handleScrubPointer}
                onKeyDown={(e) => {
                  if (e.key === 'Home') onSeek(0);
                }}
                className="h-3 flex-1 rounded-full bg-[#090a0d] border border-white/[0.14] cursor-pointer relative overflow-hidden focus-visible:outline-2 focus-visible:outline-[#f29f46]"
              >
                <div
                  className="h-full bg-gradient-to-r from-[#d66335] to-[#f2b363] transition-[width] duration-100"
                  style={{ width: `${progressRatio * 100}%` }}
                />
              </div>
            </div>

            {/* Transport Controls */}
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={onPrevTrack}
                title="Previous Track (Up Arrow)"
                aria-label="Previous track"
                className="h-10 w-10 rounded-full flex items-center justify-center bg-[#1e2129] hover:bg-[#2a2e39] text-[#ece6da] border border-white/[0.15] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f29f46]"
              >
                <ChevronUp className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                title="Play or Pause (Space)"
                aria-label={isPlaying ? 'Pause playback' : 'Play playback'}
                className={`h-11 px-4 rounded-full flex items-center gap-1.5 font-gauge uppercase tracking-[0.14em] text-sm font-medium transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffcf87] ${
                  isPlaying
                    ? 'bg-[#f29f46] text-[#111317] shadow-[0_0_22px_rgba(242,159,70,0.45)]'
                    : 'bg-[#ebe5d9] text-[#121418] hover:bg-[#ffffff]'
                }`}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={onNextTrack}
                title="Next Track (Down Arrow)"
                aria-label="Next track"
                className="h-10 w-10 rounded-full flex items-center justify-center bg-[#1e2129] hover:bg-[#2a2e39] text-[#ece6da] border border-white/[0.15] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f29f46]"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Quiet Minimal Bottom Strip */}
        <div className="border-t border-white/[0.08] px-6 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#949aa6] bg-[#0e1014]">
          <div className="flex items-center gap-2">
            <span>Up / Down Track</span>
            <span aria-hidden="true">·</span>
            <span>Left / Right Style</span>
            <span aria-hidden="true">·</span>
            <span>Space Play</span>
          </div>
          <span className="truncate max-w-[320px] text-[#c7cbd3]">
            {currentTrack.artist || album.artist} · {activeStyleLabel}
          </span>
        </div>
      </section>

      {/* RIGHT VERTICAL PLAYLIST MENU (no scrollbar) */}
      <aside
        aria-label="Track Playlist"
        className="w-full lg:w-[270px] shrink-0 rounded-b-[22px] rounded-t-[14px] border border-t-0 border-white/[0.1] bg-[#13151b] p-4 flex flex-col justify-between shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
      >
        <div>
          <div className="px-2 pb-3 border-b border-white/[0.08] flex items-baseline justify-between">
            <h2 className="font-gauge uppercase tracking-[0.16em] text-sm text-[#e8dfd0]">
              Playlist
            </h2>
            <span className="font-mono text-[11px] tabular-nums text-[#8d94a0]">
              {album.tracks.length} tracks
            </span>
          </div>

          <ul className="mt-2.5 flex flex-col gap-1">
            {album.tracks.map((track, idx) => {
              const isSelected = idx === currentTrackIndex;
              return (
                <li key={track.id}>
                  <button
                    type="button"
                    onClick={() => onSelectTrack(idx)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`w-full px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer flex items-center justify-between gap-2.5 focus-visible:outline-2 focus-visible:outline-[#f29f46] ${
                      isSelected
                        ? 'bg-[#f29f46] text-[#111317] font-semibold'
                        : 'text-[#d4d8df] hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono tabular-nums text-xs shrink-0 ${
                          isSelected ? 'text-[#111317]/80' : 'text-[#848b98]'
                        }`}
                      >
                        {String(track.trackNumber).padStart(2, '0')}
                      </span>
                      <span className="text-sm truncate">{track.title}</span>
                    </div>
                    <span
                      className={`font-mono tabular-nums text-[11px] shrink-0 ${
                        isSelected ? 'text-[#111317]/80' : 'text-[#7b828e]'
                      }`}
                    >
                      {track.activeVariations.length}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="mt-4 pt-3 border-t border-white/[0.08] px-2 text-[11px] text-[#8d94a0] flex items-center justify-between">
          <span>FM Band</span>
          <span className="font-mono tabular-nums text-[#e8dfd0]">
            {activeFmFreq} MHz
          </span>
        </div>
      </aside>
    </div>
  );
};
