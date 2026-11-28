import React, { useState } from 'react';
import { Eye, Sparkles, X } from 'lucide-react';
import { TAROT_ARTWORKS, ArtworkAsset } from '../services/tarotGallery';
import { StyleKey, Track, Album } from '../types/album';

interface TarotGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  album: Album;
  currentTrack: Track;
  onAssignArtwork: (artworkUrl: string, targetType: 'trackStyle' | 'albumCover', styleKey: StyleKey) => void;
}

export const TarotGalleryModal: React.FC<TarotGalleryModalProps> = ({
  isOpen,
  onClose,
  album,
  currentTrack,
  onAssignArtwork,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'tarot' | 'environment' | 'gatefold' | 'spread'>('tarot');
  const [inspectedArtwork, setInspectedArtwork] = useState<ArtworkAsset | null>(null);

  if (!isOpen) return null;

  const filtered = TAROT_ARTWORKS.filter((item) => item.category === selectedCategory);

  const trackVariations = currentTrack.activeVariations?.length
    ? currentTrack.activeVariations
    : (['v1'] as StyleKey[]);

  const isWideTab = selectedCategory === 'gatefold' || selectedCategory === 'spread';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-5xl bg-neutral-900 border border-neutral-700/80 rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-neutral-100">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-wide text-white">
                Tarot Arcana & Multiplex Artwork
              </h2>
              <p className="text-xs text-neutral-400">
                Click any card to zoom, or click a variation button below a card to assign it.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Categories */}
        <div className="px-6 py-3 border-b border-neutral-800 bg-neutral-950/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 bg-neutral-900 p-1 rounded-xl border border-neutral-800 text-xs">
            {(
              [
                { id: 'tarot', label: `Tarot Cards (${TAROT_ARTWORKS.filter((a) => a.category === 'tarot').length})` },
                { id: 'environment', label: `Realms (${TAROT_ARTWORKS.filter((a) => a.category === 'environment').length})` },
                { id: 'gatefold', label: `Gatefolds (${TAROT_ARTWORKS.filter((a) => a.category === 'gatefold').length})` },
                { id: 'spread', label: `Spreads (${TAROT_ARTWORKS.filter((a) => a.category === 'spread').length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSelectedCategory(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
                  selectedCategory === tab.id
                    ? 'bg-neutral-800 text-amber-300 shadow'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-neutral-400">
            Track:{' '}
            <span className="font-semibold text-white">
              #{currentTrack.trackNumber} · {currentTrack.title}
            </span>
          </div>
        </div>

        {/* Scrollable Cards Wrapper (prevents flex height compression on multi-row grids) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6">
          <div
            className={
              isWideTab
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
                : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4'
            }
          >
            {filtered.map((item) => (
              <div
                key={item.id}
                className="group relative flex flex-col rounded-2xl bg-neutral-950/70 border border-neutral-800 hover:border-amber-400/60 overflow-hidden shadow-lg transition-all duration-200"
              >
                <div
                  onClick={() => setInspectedArtwork(item)}
                  className={`relative cursor-pointer overflow-hidden bg-neutral-950 ${
                    item.id === 'card_backing'
                      ? 'aspect-[2/3]'
                      : isWideTab
                        ? 'aspect-[16/10]'
                        : 'aspect-[2/3]'
                  }`}
                >
                  <img
                    src={item.url}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full ${
                      isWideTab && item.id !== 'card_backing' ? 'object-contain' : 'object-cover'
                    } group-hover:scale-105 transition-transform duration-500`}
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <span className="px-2 py-1 rounded bg-black/70 backdrop-blur-sm text-[11px] font-medium text-white flex items-center gap-1">
                      <Eye className="w-3 h-3" /> Zoom
                    </span>
                  </div>
                </div>

                <div className="p-3 flex flex-col flex-1 justify-between space-y-2">
                  <div>
                    <h4 className="text-xs font-bold text-white group-hover:text-amber-300 transition line-clamp-1">
                      {item.title}
                    </h4>
                    {item.symbolism && (
                      <p className="text-[10px] text-neutral-400 line-clamp-1 mt-0.5 font-mono">
                        {item.symbolism}
                      </p>
                    )}
                  </div>

                  {/* Dynamic 1..9 variation assignment buttons */}
                  <div className="pt-2 border-t border-neutral-800/80 flex flex-wrap gap-1">
                    {trackVariations.map((vk) => {
                      const style = album.styles[vk];
                      const label = currentTrack.variationLabels?.[vk] || style.name.split(' / ')[0];
                      return (
                        <button
                          key={vk}
                          onClick={() => onAssignArtwork(item.url, 'trackStyle', vk)}
                          className="px-2 py-1 rounded text-[9px] font-bold transition text-black hover:opacity-85 truncate max-w-full"
                          style={{ backgroundColor: style.theme.primaryHex }}
                          title={`Assign artwork to "${label}"`}
                        >
                          {label.slice(0, 12)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-neutral-950/80 border-t border-neutral-800 flex items-center justify-between text-xs text-neutral-400 shrink-0">
          <span>Click any card to zoom · Click a variation button below a card to assign it to the current song</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl transition"
          >
            Done
          </button>
        </div>
      </div>

      {/* Lightbox */}
      {inspectedArtwork && (
        <div
          onClick={() => setInspectedArtwork(null)}
          className="fixed inset-0 z-[60] bg-black/95 flex items-center justify-center p-4 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center bg-neutral-950 rounded-3xl border border-neutral-800 p-4 shadow-2xl"
          >
            <button
              onClick={() => setInspectedArtwork(null)}
              className="absolute top-4 right-4 p-2 bg-neutral-900 rounded-full text-neutral-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={inspectedArtwork.url}
              alt={inspectedArtwork.title}
              referrerPolicy="no-referrer"
              className="max-h-[65vh] w-auto object-contain rounded-xl shadow-2xl"
            />
            <div className="mt-4 text-center">
              <h3 className="text-lg font-bold text-white">{inspectedArtwork.title}</h3>
              <p className="text-xs text-amber-300 font-mono mt-0.5">{inspectedArtwork.symbolism}</p>
              <p className="text-xs text-neutral-400 mt-2 max-w-lg">{inspectedArtwork.description}</p>

              <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                {trackVariations.map((vk) => {
                  const style = album.styles[vk];
                  const label = currentTrack.variationLabels?.[vk] || style.name.split(' / ')[0];
                  return (
                    <button
                      key={vk}
                      onClick={() => {
                        onAssignArtwork(inspectedArtwork.url, 'trackStyle', vk);
                        setInspectedArtwork(null);
                      }}
                      className="px-3 py-1.5 text-black text-xs font-bold rounded-lg transition hover:opacity-90"
                      style={{ backgroundColor: style.theme.primaryHex }}
                    >
                      Set for {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
