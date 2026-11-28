import React, { useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { Album, StyleKey, Track } from '../types/album';
import { CrossfadeDuration } from '../services/audioEngine';

interface AudioControlsProps {
  album: Album;
  currentTrack: Track;
  activeStyle: StyleKey;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  crossfadeDuration: CrossfadeDuration;
  playbackRate: number;
  syncDriftMs: number;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSetVolume: (vol: number) => void;
  onToggleMute: () => void;
  onStyleSwitch: (style: StyleKey) => void;
  onSetCrossfadeDuration: (duration: CrossfadeDuration) => void;
  onSetPlaybackRate: (rate: number) => void;
}

export const AudioControls: React.FC<AudioControlsProps> = ({
  album,
  currentTrack,
  activeStyle,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  crossfadeDuration,
  syncDriftMs,
  onTogglePlay,
  onSeek,
  onPrevTrack,
  onNextTrack,
  onSetVolume,
  onToggleMute,
  onStyleSwitch,
  onSetCrossfadeDuration,
}) => {
  const [isHoveringScrubber, setIsHoveringScrubber] = useState(false);
  const [hoverTime, setHoverTime] = useState(0);

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleScrubberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    onSeek(val);
  };

  const handleScrubberMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, x / rect.width));
    setHoverTime(pct * duration);
  };

  const activeStyleInfo = album.styles[activeStyle] || album.styles.v1;
  const trackVariations = currentTrack.activeVariations?.length
    ? currentTrack.activeVariations
    : (['v1'] as StyleKey[]);
  const activeLabel =
    currentTrack.variationLabels?.[activeStyle] || activeStyleInfo.name.split(' / ')[0];

  return (
    <div className="sticky bottom-0 left-0 right-0 z-40 bg-neutral-950/95 border-t border-neutral-800 backdrop-blur-xl px-4 py-3 shadow-2xl">
      <div className="max-w-7xl mx-auto flex flex-col space-y-2">
        {/* Scrubber Bar */}
        <div
          className="relative w-full group py-1 flex items-center cursor-pointer"
          onMouseEnter={() => setIsHoveringScrubber(true)}
          onMouseLeave={() => setIsHoveringScrubber(false)}
          onMouseMove={handleScrubberMouseMove}
        >
          {isHoveringScrubber && (
            <div
              className="absolute -top-7 text-[10px] font-mono tabular-nums px-2 py-0.5 rounded bg-neutral-800 text-white shadow-lg pointer-events-none transform -translate-x-1/2 border border-neutral-700"
              style={{
                left: `${(hoverTime / Math.max(1, duration)) * 100}%`,
              }}
            >
              {formatTime(hoverTime)}
            </div>
          )}

          <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden relative group-hover:h-2 transition-all">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: activeStyleInfo.theme.primaryHex,
                boxShadow: `0 0 10px ${activeStyleInfo.theme.glowHex}`,
              }}
            />
          </div>

          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={currentTime}
            onChange={handleScrubberChange}
            aria-label="Seek audio position"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        {/* Transport Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-neutral-200">
          {/* Left: Track Info & Cut Time */}
          <div className="flex items-center gap-3 min-w-[200px] flex-1">
            <div
              className="w-10 h-10 rounded-lg overflow-hidden border shrink-0 shadow-md"
              style={{ borderColor: activeStyleInfo.theme.primaryHex }}
            >
              <img
                src={currentTrack.artwork[activeStyle] || activeStyleInfo.coverArtwork}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-white truncate max-w-[180px] sm:max-w-xs">
                {currentTrack.title}
              </h4>
              <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                <span className="font-mono tabular-nums text-amber-300">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className="font-medium truncate"
                  style={{ color: activeStyleInfo.theme.primaryHex }}
                >
                  {activeLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Center: Playback Controls & Dynamic 1-9 Variation Switcher */}
          <div className="flex flex-col items-center gap-1.5 flex-1 max-w-xl">
            <div className="flex items-center gap-3">
              <button
                onClick={onPrevTrack}
                className="p-2 text-neutral-400 hover:text-white hover:bg-neutral-800/80 rounded-full transition active:scale-95"
                title="Previous Track"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                onClick={onTogglePlay}
                className="w-11 h-11 rounded-full flex items-center justify-center text-black font-bold shadow-lg transition active:scale-90"
                style={{
                  backgroundColor: activeStyleInfo.theme.primaryHex,
                  boxShadow: `0 0 16px ${activeStyleInfo.theme.glowHex}`,
                }}
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>

              <button
                onClick={onNextTrack}
                className="p-2 text-neutral-400 hover:text-white hover:bg-neutral-800/80 rounded-full transition active:scale-95"
                title="Next Track"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {/* Dynamic Quick Variation Switcher (1..9 per track) */}
            <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] font-mono bg-neutral-900/90 border border-neutral-800 p-0.5 rounded-lg">
              {trackVariations.map((sk) => {
                const s = album.styles[sk];
                const active = activeStyle === sk;
                const label = currentTrack.variationLabels?.[sk] || s.name.split(' / ')[0];
                const thumbUrl = currentTrack.artwork[sk] || s.coverArtwork || '/triptych-closed.jpeg';
                return (
                  <button
                    key={sk}
                    onClick={() => onStyleSwitch(sk)}
                    className={`pl-1 pr-2 py-0.5 rounded transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-neutral-800 text-white font-semibold'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                    title={`${label} (Key ${sk.slice(1)})`}
                  >
                    <img
                      src={thumbUrl}
                      alt={label}
                      referrerPolicy="no-referrer"
                      className="w-4 h-5 rounded-[3px] object-cover shrink-0 border border-white/15"
                    />
                    <span>{label.slice(0, 12)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Sync Precision, Crossfade Mode, Volume */}
          <div className="flex items-center justify-end gap-3 flex-1 min-w-[200px]">
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-neutral-900 border border-neutral-800 text-[10px] font-mono tabular-nums text-neutral-400">
              <Zap className="w-3 h-3 text-emerald-400" />
              <span>SYNC &lt;{Math.max(1, syncDriftMs)}ms</span>
            </div>

            <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-800 p-0.5 rounded-lg text-[10px]">
              <span className="text-neutral-500 pl-1.5 hidden sm:inline font-mono">FADE:</span>
              <button
                onClick={() => onSetCrossfadeDuration(0)}
                className={`px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 ${
                  crossfadeDuration === 0 ? 'bg-amber-500 text-black font-bold' : 'text-neutral-400 hover:text-white'
                }`}
                title="Instant Cut (0ms)"
              >
                Cut
              </button>
              <button
                onClick={() => onSetCrossfadeDuration(0.15)}
                className={`px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 ${
                  crossfadeDuration === 0.15 ? 'bg-amber-500 text-black font-bold' : 'text-neutral-400 hover:text-white'
                }`}
                title="Smooth Crossfade (150ms)"
              >
                150ms
              </button>
              <button
                onClick={() => onSetCrossfadeDuration(0.45)}
                className={`px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 ${
                  crossfadeDuration === 0.45 ? 'bg-amber-500 text-black font-bold' : 'text-neutral-400 hover:text-white'
                }`}
                title="Atmospheric Bleed (450ms)"
              >
                450ms
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={onToggleMute}
                className="text-neutral-400 hover:text-white p-1 rounded transition"
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-red-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                onChange={(e) => onSetVolume(parseFloat(e.target.value))}
                aria-label="Master Volume"
                className="w-16 sm:w-20 h-1 bg-neutral-700 accent-amber-400 rounded cursor-pointer"
                title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
