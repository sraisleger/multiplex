import React, { useState } from 'react';
import {
  FolderOpen,
  Plus,
  Trash2,
  Upload,
  Sparkles,
  Sliders,
  Download,
  ChevronDown,
  ChevronUp,
  Archive,
  CheckCircle2,
  FileCode,
  Lock,
  AlertTriangle,
  X,
  Cloud,
  HardDrive,
} from 'lucide-react';
import { ALL_STYLE_KEYS, Album, StyleKey, Track, AudioFileSource } from '../types/album';
import { exportAlbumToYaml } from '../services/batchImporter';
import { saveAudioBlobToIDB } from '../services/storageService';
import YAML from 'yaml';

interface AlbumMakerProps {
  album: Album;
  isCloudSynced: boolean;
  isSignedIn: boolean;
  onUpdateAlbum: (album: Album) => void;
  onLockAlbum: () => void;
  onOpenDriveModal: (track: Track, style: StyleKey) => void;
  onOpenBatchModal: () => void;
  onOpenTarotGallery: (track: Track, style: StyleKey) => void;
  onClose: () => void;
  onSelectTrackToPlay: (index: number) => void;
  currentTrackIndex: number;
}

export const AlbumMaker: React.FC<AlbumMakerProps> = ({
  album,
  isCloudSynced,
  isSignedIn,
  onUpdateAlbum,
  onLockAlbum,
  onOpenDriveModal,
  onOpenBatchModal,
  onOpenTarotGallery,
  onClose,
  onSelectTrackToPlay,
  currentTrackIndex,
}) => {
  const [activeTab, setActiveTab] = useState<'tracks' | 'styles' | 'info'>('tracks');
  const [expandedTrackId, setExpandedTrackId] = useState<string | null>(album.tracks[0]?.id || null);
  const [lastSavedMessage, setLastSavedMessage] = useState<string>(
    isCloudSynced ? 'Synced to Cloud & Browser DB' : 'Saved to Persistent Browser DB'
  );
  const [showLockModal, setShowLockModal] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleUpdateAlbumMeta = (field: keyof Album, value: string) => {
    onUpdateAlbum({
      ...album,
      [field]: value,
    });
    setLastSavedMessage(isSignedIn ? 'Synced to Cloud & Local DB' : 'Saved to Local DB');
  };

  const handleUpdateStyleMeta = (styleKey: StyleKey, field: string, value: unknown) => {
    onUpdateAlbum({
      ...album,
      styles: {
        ...album.styles,
        [styleKey]: {
          ...album.styles[styleKey],
          [field]: value,
        },
      },
    });
    setLastSavedMessage(isSignedIn ? 'Synced to Cloud & Local DB' : 'Saved to Local DB');
  };

  const handleUpdateTrack = (trackId: string, updates: Partial<Track>) => {
    onUpdateAlbum({
      ...album,
      tracks: album.tracks.map((t) => (t.id === trackId ? { ...t, ...updates } : t)),
    });
    setLastSavedMessage(isSignedIn ? 'Synced to Cloud & Local DB' : 'Saved to Local DB');
  };

  const handleAddVariationToTrack = (track: Track, styleKey: StyleKey) => {
    if (track.activeVariations.includes(styleKey) || track.activeVariations.length >= 9) return;
    const nextVariations = [...track.activeVariations, styleKey];
    handleUpdateTrack(track.id, {
      activeVariations: nextVariations,
      artwork: {
        ...track.artwork,
        [styleKey]: track.artwork[styleKey] || album.styles[styleKey].coverArtwork,
      },
      syncOffsets: {
        ...track.syncOffsets,
        [styleKey]: track.syncOffsets[styleKey] ?? 0,
      },
      descriptions: {
        ...track.descriptions,
        [styleKey]: track.descriptions[styleKey] || album.styles[styleKey].description,
      },
    });
  };

  const handleRemoveVariationFromTrack = (track: Track, styleKey: StyleKey) => {
    if (track.activeVariations.length <= 1) {
      setStatusNotice('Every track must keep at least 1 active variation.');
      return;
    }
    const nextVariations = track.activeVariations.filter((k) => k !== styleKey);
    handleUpdateTrack(track.id, {
      activeVariations: nextVariations,
    });
  };

  const handleAddTrack = () => {
    const newTrackNumber = album.tracks.length + 1;
    const newTrack: Track = {
      id: `track-${Date.now()}`,
      trackNumber: newTrackNumber,
      title: `Track ${newTrackNumber}`,
      duration: 32,
      activeVariations: ['v1', 'v2', 'v3'],
      stems: { v1: null, v2: null, v3: null },
      artwork: {
        v1: album.styles.v1.coverArtwork,
        v2: album.styles.v2.coverArtwork,
        v3: album.styles.v3.coverArtwork,
      },
      syncOffsets: { v1: 0, v2: 0, v3: 0 },
      descriptions: {
        v1: album.styles.v1.description,
        v2: album.styles.v2.description,
        v3: album.styles.v3.description,
      },
    };

    onUpdateAlbum({
      ...album,
      tracks: [...album.tracks, newTrack],
    });
    setExpandedTrackId(newTrack.id);
  };

  const handleDeleteTrack = (trackId: string) => {
    if (album.tracks.length <= 1) {
      setStatusNotice('An album must contain at least one track.');
      return;
    }
    const filtered = album.tracks.filter((t) => t.id !== trackId);
    const renumbered = filtered.map((t, idx) => ({ ...t, trackNumber: idx + 1 }));
    onUpdateAlbum({
      ...album,
      tracks: renumbered,
    });
  };

  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(album, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `${album.title.replace(/\s+/g, '_').toLowerCase()}_config.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleExportYAML = () => {
    const yamlString = exportAlbumToYaml(album);
    const blob = new Blob([yamlString], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${album.title.replace(/\s+/g, '_').toLowerCase()}_config.yaml`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        const parsed =
          file.name.endsWith('.yaml') || file.name.endsWith('.yml')
            ? YAML.parse(text)
            : JSON.parse(text);

        if (parsed.tracks && parsed.styles) {
          onUpdateAlbum({ ...parsed, isLocked: false });
          setStatusNotice('Album configuration imported successfully.');
        } else {
          setStatusNotice('Invalid format: File must include tracks and styles.');
        }
      } catch {
        setStatusNotice('Could not parse configuration file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 text-neutral-100 space-y-6">
      {/* Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-neutral-900/80 border border-neutral-800 p-5 rounded-2xl shadow-xl backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-amber-400" />
            <h1 className="text-xl font-bold tracking-tight text-white">Multiplex Album Studio</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400 mt-1">
            <span>Configure 1 to 9 parallel variations independently per track.</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400 inline-flex items-center gap-1 font-mono text-[11px]">
              <CheckCircle2 className="w-3.5 h-3.5" /> {lastSavedMessage}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onOpenBatchModal}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0"
          >
            <Archive className="w-4 h-4 text-amber-400" />
            <span>Batch Import</span>
          </button>

          <div className="flex bg-neutral-950 p-1 rounded-xl border border-neutral-800 text-xs">
            <button
              onClick={() => setActiveTab('tracks')}
              className={`px-3 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
                activeTab === 'tracks' ? 'bg-neutral-800 text-white shadow' : 'text-neutral-400 hover:text-white'
              }`}
            >
              Tracks ({album.tracks.length})
            </button>
            <button
              onClick={() => setActiveTab('styles')}
              className={`px-3 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
                activeTab === 'styles' ? 'bg-neutral-800 text-white shadow' : 'text-neutral-400 hover:text-white'
              }`}
            >
              9 Variation Slots
            </button>
            <button
              onClick={() => setActiveTab('info')}
              className={`px-3 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
                activeTab === 'info' ? 'bg-neutral-800 text-white shadow' : 'text-neutral-400 hover:text-white'
              }`}
            >
              Storage & Lock
            </button>
          </div>

          <button
            onClick={() => setShowLockModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-neutral-800 hover:bg-red-950/60 text-neutral-200 hover:text-red-200 border border-neutral-700 hover:border-red-500/50 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5 text-amber-400" />
            <span>Finalize & Lock</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold rounded-xl transition shadow-lg whitespace-nowrap shrink-0"
          >
            Return to Player
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="px-4 py-3 bg-neutral-900 border border-amber-500/40 rounded-xl flex items-center justify-between text-xs text-amber-200">
          <span>{statusNotice}</span>
          <button onClick={() => setStatusNotice(null)} className="text-neutral-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tab 1: TRACKLIST MATRIX */}
      {activeTab === 'tracks' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Tracklist & Per-Song Variations</h2>
              <p className="text-xs text-neutral-400">
                Each song can hold between 1 and 9 synchronized variations (-1 through -9). Different tracks can have different variation counts.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={onOpenBatchModal}
                className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium rounded-xl border border-neutral-700 transition"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                <span>Import Folder / .zip</span>
              </button>
              <button
                onClick={handleAddTrack}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-xl border border-neutral-700 transition"
              >
                <Plus className="w-4 h-4 text-amber-400" />
                <span>Add Track</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {album.tracks.map((track, trackIdx) => {
              const isExpanded = expandedTrackId === track.id;
              const isCurrent = currentTrackIndex === trackIdx;
              const unusedVariations = ALL_STYLE_KEYS.filter(
                (k) => !track.activeVariations.includes(k)
              );

              return (
                <div
                  key={track.id}
                  className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                    isCurrent
                      ? 'border-amber-500/60 bg-neutral-900/90 shadow-xl'
                      : 'border-neutral-800 bg-neutral-950/60 hover:border-neutral-700'
                  }`}
                >
                  <div
                    onClick={() => setExpandedTrackId(isExpanded ? null : track.id)}
                    className="p-4 flex items-center justify-between cursor-pointer hover:bg-neutral-900/50 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-neutral-800 flex items-center justify-center font-mono text-xs font-bold text-amber-400 tabular-nums shrink-0">
                        {track.trackNumber}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-white truncate">{track.title}</h3>
                          {isCurrent && (
                            <span className="text-[11px] font-mono text-amber-400">
                              Playing
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-400 tabular-nums">
                          {track.artist || album.artist} · {track.activeVariations.length} of 9 variations
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => onSelectTrackToPlay(trackIdx)}
                        className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-medium rounded-lg text-neutral-200 hover:text-white transition"
                      >
                        Play Track
                      </button>

                      <button
                        onClick={() => handleDeleteTrack(track.id)}
                        className="p-2 text-neutral-500 hover:text-red-400 hover:bg-neutral-800 rounded-lg transition"
                        title="Delete Track"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => setExpandedTrackId(isExpanded ? null : track.id)}
                        className="p-1.5 text-neutral-400 hover:text-white rounded-lg transition"
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="p-5 border-t border-neutral-800/80 bg-neutral-950/80 space-y-5">
                      {/* Title, Artist & Add Variation Bar */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                        <div>
                          <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                            TRACK TITLE
                          </label>
                          <input
                            type="text"
                            value={track.title}
                            onChange={(e) => handleUpdateTrack(track.id, { title: e.target.value })}
                            className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                            ARTIST
                          </label>
                          <input
                            type="text"
                            value={track.artist || ''}
                            placeholder={album.artist}
                            onChange={(e) => handleUpdateTrack(track.id, { artist: e.target.value })}
                            className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                            ADD VARIATION ({track.activeVariations.length}/9)
                          </label>
                          <select
                            value=""
                            disabled={unusedVariations.length === 0}
                            onChange={(e) => {
                              if (e.target.value) {
                                handleAddVariationToTrack(track, e.target.value as StyleKey);
                              }
                            }}
                            className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50"
                          >
                            <option value="">
                              {unusedVariations.length === 0
                                ? 'Maximum 9 variations reached'
                                : '+ Add variation slot to this song...'}
                            </option>
                            {unusedVariations.map((vk) => (
                              <option key={vk} value={vk}>
                                Slot {vk.slice(1)}: {album.styles[vk].name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Variation Cards Grid (1..9 active variations for this track) */}
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {track.activeVariations.map((styleKey, vIdx) => {
                          const style = album.styles[styleKey];
                          const stem = track.stems[styleKey];
                          const artwork = track.artwork[styleKey] || style.coverArtwork;
                          const offset = track.syncOffsets[styleKey] || 0;
                          const customLabel = track.variationLabels?.[styleKey] || '';

                          return (
                            <div
                              key={styleKey}
                              className="p-4 rounded-xl border border-neutral-800 bg-neutral-900/60 flex flex-col space-y-3"
                              style={{ borderTopColor: style.theme.primaryHex, borderTopWidth: '3px' }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-5 h-5 rounded text-[10px] font-mono font-bold text-black flex items-center justify-center shrink-0 tabular-nums"
                                    style={{ backgroundColor: style.theme.primaryHex }}
                                  >
                                    {vIdx + 1}
                                  </span>
                                  <span className="text-xs font-bold text-white truncate">
                                    {customLabel || style.name}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[10px] font-mono text-neutral-400">
                                    {stem?.type ? stem.type.toUpperCase() : 'DEMO'}
                                  </span>
                                  {track.activeVariations.length > 1 && (
                                    <button
                                      onClick={() => handleRemoveVariationFromTrack(track, styleKey)}
                                      className="text-neutral-500 hover:text-red-400 transition"
                                      title="Remove variation from this track"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Optional Per-Track Variation Name Override */}
                              <div>
                                <input
                                  type="text"
                                  value={customLabel}
                                  placeholder={`Label (default: ${style.name})`}
                                  onChange={(e) =>
                                    handleUpdateTrack(track.id, {
                                      variationLabels: {
                                        ...track.variationLabels,
                                        [styleKey]: e.target.value,
                                      },
                                    })
                                  }
                                  className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-[11px] text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                                />
                              </div>

                              {/* Audio Source Status */}
                              <div className="p-2.5 rounded-lg bg-neutral-950 border border-neutral-800 text-xs">
                                <p className="font-medium text-white truncate text-[11px]">
                                  {stem?.name || 'Synthesized Master Stem'}
                                </p>
                                <p className="text-[10px] text-neutral-500">
                                  {stem?.size
                                    ? `${stem.size} · Persisted in ${stem.type === 'drive' ? 'Google Drive' : 'Browser DB'}`
                                    : 'Procedural generator stem'}
                                </p>
                              </div>

                              {/* Source Buttons */}
                              <div className="flex gap-2">
                                <button
                                  onClick={() => onOpenDriveModal(track, styleKey)}
                                  className="flex-1 py-1.5 px-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 transition"
                                >
                                  <FolderOpen className="w-3.5 h-3.5" />
                                  <span>Drive File</span>
                                </button>
                                <label className="flex-1 py-1.5 px-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 transition cursor-pointer">
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>Local File</span>
                                  <input
                                    type="file"
                                    accept="audio/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      if (!file) return;
                                      const stemId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                                      await saveAudioBlobToIDB(stemId, file);
                                      const url = URL.createObjectURL(file);
                                      const newSource: AudioFileSource = {
                                        id: stemId,
                                        type: 'local',
                                        name: file.name,
                                        url,
                                        size: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
                                      };
                                      handleUpdateTrack(track.id, {
                                        stems: {
                                          ...track.stems,
                                          [styleKey]: newSource,
                                        },
                                      });
                                    }}
                                  />
                                </label>
                              </div>

                              {/* Artwork */}
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400 mb-1">
                                  <span>VARIATION ARTWORK</span>
                                  <button
                                    onClick={() => onOpenTarotGallery(track, styleKey)}
                                    className="text-amber-400 hover:underline flex items-center gap-1"
                                  >
                                    <Sparkles className="w-2.5 h-2.5" /> Choose Card
                                  </button>
                                </div>
                                <div className="flex gap-2 items-center">
                                  <img
                                    src={artwork}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    className="w-9 h-12 rounded-md object-cover border border-neutral-700 shrink-0"
                                  />
                                  <input
                                    type="text"
                                    value={track.artwork[styleKey] || ''}
                                    placeholder="Artwork image URL..."
                                    onChange={(e) =>
                                      handleUpdateTrack(track.id, {
                                        artwork: {
                                          ...track.artwork,
                                          [styleKey]: e.target.value,
                                        },
                                      })
                                    }
                                    className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-[11px] text-white focus:outline-none focus:border-amber-400"
                                  />
                                </div>
                              </div>

                              {/* Sync Offset */}
                              <div>
                                <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400 mb-1">
                                  <span>SYNC OFFSET</span>
                                  <span className="text-amber-400 font-bold tabular-nums">{offset}s</span>
                                </div>
                                <input
                                  type="range"
                                  min={-1.0}
                                  max={1.0}
                                  step={0.05}
                                  value={offset}
                                  onChange={(e) =>
                                    handleUpdateTrack(track.id, {
                                      syncOffsets: {
                                        ...track.syncOffsets,
                                        [styleKey]: parseFloat(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full h-1 bg-neutral-800 accent-amber-400 rounded cursor-pointer"
                                />
                              </div>

                              {/* Sonic Note */}
                              <textarea
                                rows={2}
                                value={track.descriptions[styleKey] || ''}
                                placeholder="Sonic variation note..."
                                onChange={(e) =>
                                  handleUpdateTrack(track.id, {
                                    descriptions: {
                                      ...track.descriptions,
                                      [styleKey]: e.target.value,
                                    },
                                  })
                                }
                                className="w-full bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-[11px] text-neutral-300 focus:outline-none focus:border-amber-400 resize-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: 9 VARIATION ENVIRONMENT SLOTS */}
      {activeTab === 'styles' && (
        <div className="space-y-6">
          <div>
            <h2 className="text-base font-semibold text-white">9 Parallel Sonic Environment Slots</h2>
            <p className="text-xs text-neutral-400">
              Customize default names, descriptions, and artwork for variations 1 through 9. Individual tracks can enable any subset of these slots.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {ALL_STYLE_KEYS.map((styleKey, idx) => {
              const style = album.styles[styleKey];
              return (
                <div
                  key={styleKey}
                  className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/70 flex flex-col space-y-3.5 shadow-xl"
                  style={{ borderTopColor: style.theme.primaryHex, borderTopWidth: '4px' }}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={style.coverArtwork}
                      alt={style.name}
                      referrerPolicy="no-referrer"
                      className="w-14 h-18 rounded-xl object-cover border border-neutral-700"
                    />
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono text-neutral-400 tabular-nums">
                        SLOT {idx + 1}
                      </span>
                      <h3 className="text-sm font-bold text-white truncate">{style.name}</h3>
                      <p className="text-xs text-neutral-400 truncate">{style.subtitle}</p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-neutral-400 mb-1">NAME</label>
                    <input
                      type="text"
                      value={style.name}
                      onChange={(e) => handleUpdateStyleMeta(styleKey, 'name', e.target.value)}
                      className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-neutral-400 mb-1">SUBTITLE</label>
                    <input
                      type="text"
                      value={style.subtitle}
                      onChange={(e) => handleUpdateStyleMeta(styleKey, 'subtitle', e.target.value)}
                      className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-neutral-400 mb-1">BADGE</label>
                    <input
                      type="text"
                      value={style.badge}
                      onChange={(e) => handleUpdateStyleMeta(styleKey, 'badge', e.target.value)}
                      className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-neutral-400 mb-1">COVER ARTWORK URL</label>
                    <input
                      type="text"
                      value={style.coverArtwork}
                      onChange={(e) => handleUpdateStyleMeta(styleKey, 'coverArtwork', e.target.value)}
                      className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-neutral-400 mb-1">DESCRIPTION</label>
                    <textarea
                      rows={2}
                      value={style.description}
                      onChange={(e) => handleUpdateStyleMeta(styleKey, 'description', e.target.value)}
                      className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-neutral-300 focus:outline-none focus:border-amber-400 resize-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: PERSISTENCE, EXPORT & ALBUM LOCK */}
      {activeTab === 'info' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5 bg-neutral-900/80 p-6 rounded-2xl border border-neutral-800 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white">Album Metadata & Persistence</h2>
                <p className="text-xs text-neutral-400">
                  Tracklists and local audio files persist in IndexedDB, and sync to your Firestore cloud account when signed in.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <HardDrive className="w-3.5 h-3.5" /> IndexedDB Active
                </span>
                {isSignedIn && (
                  <span className="inline-flex items-center gap-1.5 text-amber-300">
                    <Cloud className="w-3.5 h-3.5" /> Cloud Synced
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-neutral-400 mb-1">ALBUM TITLE</label>
                <input
                  type="text"
                  value={album.title}
                  onChange={(e) => handleUpdateAlbumMeta('title', e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono text-neutral-400 mb-1">ARTIST</label>
                  <input
                    type="text"
                    value={album.artist}
                    onChange={(e) => handleUpdateAlbumMeta('artist', e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono text-neutral-400 mb-1">YEAR</label>
                  <input
                    type="text"
                    value={album.year}
                    onChange={(e) => handleUpdateAlbumMeta('year', e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono text-neutral-400 mb-1">GENRE / EDITION</label>
                <input
                  type="text"
                  value={album.genre}
                  onChange={(e) => handleUpdateAlbumMeta('genre', e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="pt-4 border-t border-neutral-800 flex flex-wrap gap-3">
                <button
                  onClick={handleExportYAML}
                  className="flex items-center gap-2 px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-xl border border-neutral-700 transition"
                >
                  <FileCode className="w-4 h-4 text-purple-400" />
                  <span>Export album.yaml</span>
                </button>

                <button
                  onClick={handleExportJSON}
                  className="flex items-center gap-2 px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-xl border border-neutral-700 transition"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  <span>Export album.json</span>
                </button>

                <label className="flex items-center gap-2 px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-xl border border-neutral-700 transition cursor-pointer">
                  <Upload className="w-4 h-4 text-emerald-400" />
                  <span>Import (.yaml or .json)</span>
                  <input
                    type="file"
                    accept=".yaml,.yml,.json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Finalize & Lock Card */}
          <div className="lg:col-span-5 bg-neutral-900/80 p-6 rounded-2xl border border-neutral-800 shadow-xl flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 text-amber-400">
                <Lock className="w-5 h-5" />
                <h2 className="text-base font-bold text-white">Finalize & Lock Album</h2>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                When your tracklist, variations, stems, and artwork are complete, locking this album seals it as a standalone read-only web media player.
              </p>
              <ul className="text-xs text-neutral-400 space-y-1.5 list-disc pl-4">
                <li>Removes all access to Album Studio from navigation and player controls.</li>
                <li>Prevents any future edits to tracks, variations, stems, or artwork.</li>
                <li>Preserves full carousel playback and seamless variation switching.</li>
              </ul>
            </div>

            <button
              onClick={() => setShowLockModal(true)}
              className="w-full py-3 px-4 bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold rounded-xl transition flex items-center justify-center gap-2 shadow-lg"
            >
              <Lock className="w-4 h-4" />
              <span>Finalize & Lock Album Player</span>
            </button>
          </div>
        </div>
      )}

      {/* Lock Confirmation Modal */}
      {showLockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="max-w-md w-full bg-neutral-900 border border-neutral-700 rounded-2xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Lock & Finalize Album?</h3>
                <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                  Once locked, <strong className="text-white">Album Studio</strong> will be permanently hidden and no further changes can be made to <strong className="text-white">{album.title}</strong>.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2">
              <p className="text-[11px] text-neutral-400">
                Recommended: Download an archive copy before sealing the player.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={handleExportYAML}
                  className="flex-1 py-1.5 px-3 bg-neutral-800 hover:bg-neutral-700 text-white text-xs rounded-lg transition"
                >
                  Save .yaml Backup
                </button>
                <button
                  onClick={handleExportJSON}
                  className="flex-1 py-1.5 px-3 bg-neutral-800 hover:bg-neutral-700 text-white text-xs rounded-lg transition"
                >
                  Save .json Backup
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowLockModal(false)}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold rounded-xl transition"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowLockModal(false);
                  onLockAlbum();
                }}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold rounded-xl transition flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Confirm & Lock Album</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
