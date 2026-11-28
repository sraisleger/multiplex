import React, { useState, useEffect } from 'react';
import {
  Play,
  Pause,
  Disc3,
  Sparkles,
  Sliders,
  ChevronLeft,
  ChevronRight,
  Zap,
  Layers,
  BookOpen,
  Image as ImageIcon,
  Lock,
  Unlock,
} from 'lucide-react';
import { Album, StyleKey, Track } from '../types/album';
import { VisualizerCanvas } from './VisualizerCanvas';

interface MultiplexPlayerProps {
  album: Album;
  currentTrack: Track;
  currentTrackIndex: number;
  activeStyle: StyleKey;
  preferredStyle?: StyleKey;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onStyleSwitch: (style: StyleKey) => void;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSelectTrack: (index: number) => void;
  onOpenMaker: () => void;
  onUnlockAlbum?: () => void;
  onOpenTarotGallery: (styleKey?: StyleKey) => void;
}

export const MultiplexPlayer: React.FC<MultiplexPlayerProps> = ({
  album,
  currentTrack,
  currentTrackIndex,
  activeStyle,
  preferredStyle,
  isPlaying,
  currentTime,
  duration,
  onStyleSwitch,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onSelectTrack,
  onOpenMaker,
  onUnlockAlbum,
  onOpenTarotGallery,
}) => {
  const [viewMode, setViewMode] = useState<'carousel' | 'spread' | 'gatefold'>('carousel');
  const [switchFlashStyle, setSwitchFlashStyle] = useState<StyleKey | null>(null);

  const isLocked = Boolean(album.isLocked);
  const trackVariations = currentTrack.activeVariations?.length
    ? currentTrack.activeVariations
    : (['v1'] as StyleKey[]);
  const safeActiveStyle = trackVariations.includes(activeStyle) ? activeStyle : trackVariations[0];
  const activeStyleInfo = album.styles[safeActiveStyle] || album.styles.v1;

  const totalTracks = album.tracks.length;
  const prevIndex = totalTracks > 1 ? (currentTrackIndex - 1 + totalTracks) % totalTracks : -1;
  const nextIndex = totalTracks > 1 ? (currentTrackIndex + 1) % totalTracks : -1;
  const prevTrack = prevIndex >= 0 ? album.tracks[prevIndex] : null;
  const nextTrack = nextIndex >= 0 && nextIndex !== prevIndex ? album.tracks[nextIndex] : null;

  const handleStyleChange = (newStyle: StyleKey) => {
    if (!trackVariations.includes(newStyle)) return;
    if (newStyle === safeActiveStyle) return;
    setSwitchFlashStyle(newStyle);
    onStyleSwitch(newStyle);
    window.setTimeout(() => {
      setSwitchFlashStyle(null);
    }, 450);
  };

  // Keyboard shortcuts: 1-9 for active track's variations, Left/Right arrows for variations, Shift+Arrows for tracks, Space for play/pause
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

      if (e.code === 'Space' && tag !== 'BUTTON') {
        e.preventDefault();
        onTogglePlay();
      } else if (e.key >= '1' && e.key <= '9') {
        const targetKey = `v${e.key}` as StyleKey;
        if (trackVariations.includes(targetKey)) {
          handleStyleChange(targetKey);
        }
      } else if (e.shiftKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrevTrack();
      } else if (e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        onNextTrack();
      } else if (e.key === 'ArrowLeft') {
        const idx = trackVariations.indexOf(safeActiveStyle);
        if (idx > 0) handleStyleChange(trackVariations[idx - 1]);
      } else if (e.key === 'ArrowRight') {
        const idx = trackVariations.indexOf(safeActiveStyle);
        if (idx < trackVariations.length - 1) handleStyleChange(trackVariations[idx + 1]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [safeActiveStyle, trackVariations, onTogglePlay, onPrevTrack, onNextTrack]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const getTrackThumb = (track: Track) => {
    const targetVar = preferredStyle || safeActiveStyle;
    const varKey = track.activeVariations?.includes(targetVar)
      ? targetVar
      : track.activeVariations?.includes(safeActiveStyle)
        ? safeActiveStyle
        : track.activeVariations?.[0] || 'v1';
    return track.artwork[varKey] || album.styles[varKey]?.coverArtwork || '/triptych-closed.jpeg';
  };

  const activeArtworkUrl =
    currentTrack.artwork[safeActiveStyle] || activeStyleInfo.coverArtwork || '/triptych-closed.jpeg';
  const activeNote = currentTrack.descriptions[safeActiveStyle] || activeStyleInfo.description;
  const activeLabel =
    currentTrack.variationLabels?.[safeActiveStyle] || activeStyleInfo.name;

  return (
    <div className="w-full flex flex-col flex-1 max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-4">
      {/* Top Track & Mode Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-neutral-900/75 border border-neutral-800/80 backdrop-blur-md rounded-2xl px-4 py-3 shadow-xl">
        {/* Track Navigation & Current Metadata */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={onPrevTrack}
              className="p-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition"
              title="Previous Track (Shift+Left)"
              aria-label="Previous Track"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={onNextTrack}
              className="p-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition"
              title="Next Track (Shift+Right)"
              aria-label="Next Track"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <span className="font-mono font-semibold text-amber-400 tabular-nums">
                Track {String(currentTrack.trackNumber).padStart(2, '0')}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {trackVariations.length} {trackVariations.length === 1 ? 'variation' : 'variations'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>
            <h2 className="text-base font-bold text-white tracking-tight truncate max-w-xs sm:max-w-md">
              {currentTrack.title}
            </h2>
          </div>
        </div>

        {/* View Mode Switcher & Studio Access (Studio hidden when locked) */}
        <div className="flex items-center gap-2">
          {!isLocked && (
            <button
              onClick={() => onOpenTarotGallery(safeActiveStyle)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-amber-300 hover:text-amber-200 text-xs font-semibold rounded-lg border border-amber-500/30 transition whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Artwork</span>
            </button>
          )}

          <div className="flex items-center bg-neutral-950/70 p-0.5 rounded-lg border border-neutral-800 text-xs">
            <button
              onClick={() => setViewMode('carousel')}
              className={`px-2.5 py-1.5 rounded-md transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                viewMode === 'carousel' ? 'bg-neutral-800 text-white font-medium' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5" />
              <span>Carousel</span>
            </button>
            <button
              onClick={() => setViewMode('spread')}
              className={`px-2.5 py-1.5 rounded-md transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                viewMode === 'spread' ? 'bg-neutral-800 text-white font-medium' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>All Variations ({trackVariations.length})</span>
            </button>
            <button
              onClick={() => setViewMode('gatefold')}
              className={`hidden sm:flex px-2.5 py-1.5 rounded-md transition whitespace-nowrap shrink-0 items-center gap-1.5 ${
                viewMode === 'gatefold' ? 'bg-neutral-800 text-white font-medium' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Gatefold</span>
            </button>
          </div>

          {!isLocked ? (
            <button
              onClick={onOpenMaker}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium rounded-lg border border-neutral-700 transition whitespace-nowrap shrink-0"
            >
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Album Studio</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-neutral-400 whitespace-nowrap shrink-0">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                <span>Locked Edition</span>
              </span>
              {onUnlockAlbum && (
                <button
                  onClick={onUnlockAlbum}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-amber-300 hover:text-amber-200 text-xs font-medium rounded-lg border border-amber-500/35 transition whitespace-nowrap shrink-0"
                  title="Temporary testing reset: unlock playlist to re-enable Album Studio"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Reset Lock (Test)</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* GATEFOLD COVER VIEW */}
      {viewMode === 'gatefold' && (
        <div className="w-full flex-1 flex flex-col items-center justify-center p-6 sm:p-8 bg-neutral-900/60 border border-neutral-800 rounded-3xl shadow-2xl backdrop-blur-xl space-y-5">
          <div
            onClick={() => setViewMode('carousel')}
            className="relative group max-w-lg w-full rounded-2xl overflow-hidden shadow-2xl border border-neutral-700 cursor-pointer"
          >
            <img
              src="/triptych-closed.jpeg"
              alt={`${album.title} Gatefold Cover`}
              referrerPolicy="no-referrer"
              className="w-full h-auto object-cover group-hover:scale-[1.02] transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent flex flex-col justify-end p-6">
              <span className="text-amber-400 font-mono text-xs tracking-wider">
                {album.year} · {album.genre}
              </span>
              <h2 className="text-2xl font-extrabold text-white tracking-tight mt-1">
                {album.title}
              </h2>
              <p className="text-xs text-neutral-300 mt-1">{album.artist}</p>
              <div className="mt-4">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setViewMode('carousel');
                  }}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold rounded-xl transition shadow-lg inline-flex items-center gap-2"
                >
                  <Disc3 className="w-4 h-4" />
                  <span>Open Carousel Player</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MAIN TRACK CAROUSEL STAGE: Left Flanker | Center Dominant Track | Right Flanker */}
      {viewMode !== 'gatefold' && (
        <div className="w-full flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* LEFT FLANK: Previous Track (Less prominent until cycled into center) */}
          <div className="hidden lg:flex lg:col-span-2 flex-col justify-center">
            {prevTrack ? (
              <button
                type="button"
                onClick={() => onSelectTrack(prevIndex)}
                className="group w-full text-left rounded-2xl bg-neutral-900/45 border border-neutral-800/70 hover:border-neutral-600 p-3.5 transition-all duration-200 opacity-55 hover:opacity-95 scale-95 hover:scale-100 flex flex-col gap-3 shadow-lg"
                title={`Cycle "${prevTrack.title}" to center`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400">
                  <span className="inline-flex items-center gap-1">
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </span>
                  <span className="tabular-nums">#{String(prevTrack.trackNumber).padStart(2, '0')}</span>
                </div>
                <div className="relative aspect-[3/4] w-full rounded-xl overflow-hidden border border-neutral-800 bg-neutral-950">
                  <img
                    src={getTrackThumb(prevTrack)}
                    alt={prevTrack.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover grayscale-[35%] group-hover:grayscale-0 transition-all duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-neutral-200 group-hover:text-white truncate">
                    {prevTrack.title}
                  </h3>
                  <p className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                    {prevTrack.activeVariations.length} variations
                  </p>
                </div>
              </button>
            ) : (
              <div className="h-full" />
            )}
          </div>

          {/* CENTER DOMINANT STAGE: Currently Playing Main Track */}
          <div
            className="lg:col-span-8 relative flex flex-col rounded-3xl border bg-neutral-900/70 backdrop-blur-xl overflow-hidden shadow-2xl transition-colors duration-300"
            style={{
              borderColor: activeStyleInfo.theme.primaryHex + '66',
              boxShadow: `0 24px 60px -15px ${activeStyleInfo.theme.glowHex}`,
            }}
          >
            {/* Subtle Transition Flash */}
            {switchFlashStyle && (
              <div
                className="absolute inset-0 z-30 pointer-events-none animate-ping opacity-20 rounded-3xl"
                style={{ backgroundColor: activeStyleInfo.theme.primaryHex }}
              />
            )}

            {/* Ambient Atmospheric Glow */}
            <div
              className="absolute inset-0 pointer-events-none opacity-25 transition-all duration-500"
              style={{
                background: `radial-gradient(circle at 30% 25%, ${activeStyleInfo.theme.primaryHex}44, transparent 70%)`,
              }}
            />

            {/* Variation Switcher Bar (1..9 active variations for this song) */}
            <div className="relative z-10 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-neutral-950/50 flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {trackVariations.map((sKey) => {
                  const style = album.styles[sKey];
                  const isSelected = safeActiveStyle === sKey;
                  const label =
                    currentTrack.variationLabels?.[sKey] || style.name.split(' / ')[0];
                  const thumbUrl =
                    currentTrack.artwork[sKey] || style.coverArtwork || '/triptych-closed.jpeg';
                  return (
                    <button
                      key={sKey}
                      onClick={() => handleStyleChange(sKey)}
                      className={`pl-1.5 pr-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all duration-200 whitespace-nowrap shrink-0 border ${
                        isSelected
                          ? 'text-white shadow-md'
                          : 'text-neutral-400 hover:text-white border-transparent bg-neutral-900/60 hover:bg-neutral-800/80'
                      }`}
                      style={
                        isSelected
                          ? {
                              backgroundColor: style.theme.primaryHex + '30',
                              borderColor: style.theme.primaryHex,
                            }
                          : undefined
                      }
                    >
                      <img
                        src={thumbUrl}
                        alt={label}
                        referrerPolicy="no-referrer"
                        className="w-5 h-7 rounded object-cover shrink-0 border border-white/15"
                      />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Center Content: Carousel Focus View OR All Variations Spread View */}
            {viewMode === 'carousel' ? (
              <div className="relative z-10 flex-1 p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10 items-center">
                {/* Main Variation Artwork (Clean & Unobstructed) */}
                <div className="md:col-span-5 flex flex-col items-center">
                  <div
                    className="relative w-full max-w-[290px] aspect-[3/4] rounded-2xl overflow-hidden shadow-2xl border transition-all duration-300"
                    style={{ borderColor: activeStyleInfo.theme.primaryHex + '88' }}
                  >
                    <img
                      src={activeArtworkUrl}
                      alt={`${currentTrack.title} - ${activeLabel}`}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover transition-transform duration-700 ${
                        isPlaying ? 'scale-[1.03]' : ''
                      }`}
                    />
                  </div>
                </div>

                {/* Main Variation Details, Live Visualizer & Primary Play Action */}
                <div className="md:col-span-7 flex flex-col justify-center space-y-6">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-neutral-400">
                      <span
                        className="font-semibold"
                        style={{ color: activeStyleInfo.theme.primaryHex }}
                      >
                        {activeLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{activeStyleInfo.subtitle}</span>
                    </div>

                    <h3 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight text-balance">
                      {currentTrack.title}
                    </h3>

                    <p className="text-sm text-neutral-300 leading-relaxed">
                      {activeNote}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-400 pt-1">
                      <span>{currentTrack.artist || album.artist}</span>
                      {activeStyleInfo.tags.slice(0, 3).map((tag, i) => (
                        <React.Fragment key={i}>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px] text-neutral-400">{tag}</span>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>

                  {/* Spectrum Visualizer */}
                  <div className="bg-neutral-950/65 border border-neutral-800/80 rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400">
                      <span>SPECTRUM ANALYZER</span>
                      <span style={{ color: activeStyleInfo.theme.primaryHex }}>
                        {isPlaying ? 'SYNCHRONIZED STREAM' : 'STANDBY'}
                      </span>
                    </div>
                    <VisualizerCanvas
                      styleKey={safeActiveStyle}
                      isActive={true}
                      isPlaying={isPlaying}
                      accentColor={activeStyleInfo.theme.primaryHex}
                      glowColor={activeStyleInfo.theme.glowHex}
                      variant="bars"
                    />
                  </div>

                  {/* Primary Playback CTA */}
                  <div>
                    <button
                      onClick={onTogglePlay}
                      className="w-full py-3.5 px-5 rounded-xl font-bold text-sm tracking-wide flex items-center justify-center gap-2.5 transition-all duration-200 shadow-lg text-black"
                      style={{
                        backgroundColor: activeStyleInfo.theme.primaryHex,
                        boxShadow: `0 6px 24px ${activeStyleInfo.theme.glowHex}`,
                      }}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                      <span>{isPlaying ? 'Pause Playback' : 'Play Track'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* ALL VARIATIONS GRID VIEW FOR CURRENT TRACK (1..9) */
              <div className="relative z-10 flex-1 p-5 sm:p-6 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {trackVariations.map((styleKey) => {
                    const style = album.styles[styleKey];
                    const isCurrentActive = safeActiveStyle === styleKey;
                    const artUrl = currentTrack.artwork[styleKey] || style.coverArtwork;
                    const stemSource = currentTrack.stems[styleKey];
                    const note = currentTrack.descriptions[styleKey] || style.description;
                    const label = currentTrack.variationLabels?.[styleKey] || style.name;

                    return (
                      <div
                        key={styleKey}
                        onClick={() => handleStyleChange(styleKey)}
                        className={`group flex flex-col rounded-2xl border p-4 transition-all duration-200 cursor-pointer ${
                          isCurrentActive
                            ? 'bg-neutral-900 shadow-xl'
                            : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700 opacity-85 hover:opacity-100'
                        }`}
                        style={
                          isCurrentActive
                            ? {
                                borderColor: style.theme.primaryHex,
                                boxShadow: `0 10px 30px -10px ${style.theme.glowHex}`,
                              }
                            : undefined
                        }
                      >
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-5 h-5 rounded-md flex items-center justify-center font-mono text-[10px] font-bold text-black shrink-0 tabular-nums"
                              style={{ backgroundColor: style.theme.primaryHex }}
                            >
                              {styleKey.slice(1)}
                            </span>
                            <h4 className="text-xs font-bold text-white truncate">{label}</h4>
                          </div>
                          {isCurrentActive && (
                            <span
                              className="text-[10px] font-mono font-semibold"
                              style={{ color: style.theme.primaryHex }}
                            >
                              LIVE
                            </span>
                          )}
                        </div>

                        <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden border border-white/10 mb-3">
                          <img
                            src={artUrl}
                            alt={`${currentTrack.title} - ${label}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {!isLocked && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenTarotGallery(styleKey);
                              }}
                              className="absolute top-2 left-2 bg-black/75 hover:bg-black px-2 py-1 rounded-md border border-white/15 text-[10px] text-neutral-200 hover:text-amber-300 flex items-center gap-1"
                            >
                              <ImageIcon className="w-3 h-3 text-amber-400" />
                              <span>Art</span>
                            </button>
                          )}
                        </div>

                        <p className="text-[11px] text-neutral-400 line-clamp-2 mb-2 flex-1">{note}</p>
                        <p className="text-[10px] font-mono text-neutral-500 truncate mb-3">
                          {stemSource?.name || 'Synthesized Master Stem'}
                        </p>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isCurrentActive) {
                              onTogglePlay();
                            } else {
                              handleStyleChange(styleKey);
                            }
                          }}
                          className={`w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                            isCurrentActive
                              ? 'text-black'
                              : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700'
                          }`}
                          style={
                            isCurrentActive
                              ? { backgroundColor: style.theme.primaryHex }
                              : undefined
                          }
                        >
                          {isCurrentActive ? (
                            <>
                              {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                              <span>{isPlaying ? 'Pause' : 'Play'}</span>
                            </>
                          ) : (
                            <>
                              <Zap className="w-3.5 h-3.5 text-amber-400" />
                              <span>Cut to Variation {styleKey.slice(1)}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT FLANK: Next Track (Less prominent until cycled into center) */}
          <div className="hidden lg:flex lg:col-span-2 flex-col justify-center">
            {nextTrack ? (
              <button
                type="button"
                onClick={() => onSelectTrack(nextIndex)}
                className="group w-full text-left rounded-2xl bg-neutral-900/45 border border-neutral-800/70 hover:border-neutral-600 p-3.5 transition-all duration-200 opacity-55 hover:opacity-95 scale-95 hover:scale-100 flex flex-col gap-3 shadow-lg"
                title={`Cycle "${nextTrack.title}" to center`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400">
                  <span className="tabular-nums">#{String(nextTrack.trackNumber).padStart(2, '0')}</span>
                  <span className="inline-flex items-center gap-1">
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <div className="relative aspect-[3/4] w-full rounded-xl overflow-hidden border border-neutral-800 bg-neutral-950">
                  <img
                    src={getTrackThumb(nextTrack)}
                    alt={nextTrack.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover grayscale-[35%] group-hover:grayscale-0 transition-all duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-neutral-200 group-hover:text-white truncate">
                    {nextTrack.title}
                  </h3>
                  <p className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                    {nextTrack.activeVariations.length} variations
                  </p>
                </div>
              </button>
            ) : (
              <div className="h-full" />
            )}
          </div>
        </div>
      )}

      {/* Track Carousel Strip (Quick direct track selection across album) */}
      <div className="flex items-center justify-between gap-4 px-4 py-2.5 bg-neutral-950/75 border border-neutral-800/80 rounded-xl overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {album.tracks.map((track, idx) => {
            const active = idx === currentTrackIndex;
            const thumbUrl = getTrackThumb(track);
            return (
              <button
                key={track.id}
                onClick={() => onSelectTrack(idx)}
                className={`pl-1.5 pr-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 flex items-center gap-2.5 ${
                  active
                    ? 'bg-neutral-800 text-white border border-neutral-700'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent'
                }`}
              >
                <img
                  src={thumbUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="w-6 h-8 rounded object-cover shrink-0 border border-white/10"
                />
                <span className="font-mono text-[11px] text-amber-400 tabular-nums">
                  {String(track.trackNumber).padStart(2, '0')}
                </span>
                <span className="truncate max-w-[140px]">{track.title}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden xl:flex items-center gap-2 text-[11px] font-mono text-neutral-500 whitespace-nowrap shrink-0">
          <span>Keys [1–{trackVariations.length}] Cut Variation</span>
          <span aria-hidden="true">·</span>
          <span>[Shift+←/→] Cycle Carousel</span>
          <span aria-hidden="true">·</span>
          <span>[Space] Play/Pause</span>
        </div>
      </div>
    </div>
  );
};
