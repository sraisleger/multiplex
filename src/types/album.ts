export const ALL_STYLE_KEYS = [
  'v1',
  'v2',
  'v3',
  'v4',
  'v5',
  'v6',
  'v7',
  'v8',
  'v9',
] as const;

export type StyleKey = (typeof ALL_STYLE_KEYS)[number];

export type AudioSourceType = 'drive' | 'local' | 'demo' | 'url';

export interface AudioFileSource {
  id: string;
  type: AudioSourceType;
  name: string;
  url?: string;
  fileId?: string; // Google Drive fileId if applicable
  size?: string;
  duration?: number;
}

export interface AlbumStyleInfo {
  key: StyleKey;
  name: string;
  subtitle: string;
  badge: string;
  description: string;
  theme: {
    name: string;
    primaryHex: string;
    accentHex: string;
    glowHex: string;
    gradientBg: string;
    borderGlow: string;
    tagBg: string;
    tagText: string;
  };
  coverArtwork: string;
  tags: string[];
}

export interface Track {
  id: string;
  trackNumber: number;
  title: string;
  artist?: string;
  duration: number; // approximate or detected duration
  activeVariations: StyleKey[]; // 1..9 variations enabled for this specific track
  variationLabels?: Partial<Record<StyleKey, string>>; // optional per-track variation label overrides
  stems: Partial<Record<StyleKey, AudioFileSource | null>>;
  artwork: Partial<Record<StyleKey, string>>; // image URL for each variation
  syncOffsets: Partial<Record<StyleKey, number>>; // seconds offset for razor-sharp alignment
  descriptions: Partial<Record<StyleKey, string>>; // sonic environment notes
  segmentKind?: 'music' | 'commercial' | 'narrative'; // optional broadcast segment classification
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  year: string;
  genre: string;
  isLocked?: boolean;
  lockedAt?: string;
  styles: Record<StyleKey, AlbumStyleInfo>;
  tracks: Track[];
}

export interface AudioEngineState {
  isPlaying: boolean;
  activeStyle: StyleKey;
  currentTrackIndex: number;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  crossfadeDuration: number;
  playbackRate: number;
  isLoading: boolean;
  syncDriftMs: number;
}
