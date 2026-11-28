import JSZip from 'jszip';
import YAML from 'yaml';
import { ALL_STYLE_KEYS, Album, AlbumStyleInfo, StyleKey, Track, AudioFileSource } from '../types/album';
import { formatFileSize } from './driveService';
import { TAROT_ARTWORKS } from './tarotGallery';
import { DEFAULT_STYLES, createDefaultStyleRecord } from './demoTracks';
import { saveAudioBlobToIDB } from './storageService';

export interface BatchImportResult {
  albumTitle?: string;
  artist?: string;
  year?: string;
  genre?: string;
  styles?: Record<StyleKey, AlbumStyleInfo>;
  detectedStyleKeys?: StyleKey[];
  tracks: Track[];
  warnings: string[];
}

function isIgnoredSystemEntry(path: string, name: string): boolean {
  const normalized = path.replace(/\\/g, '/');
  if (normalized.includes('__MACOSX/') || normalized.startsWith('__MACOSX')) return true;
  if (name.startsWith('._') || name === '.DS_Store') return true;
  return false;
}

/**
 * Detect which variation slot (-1 through -9) a file belongs to based on naming
 */
export function detectStyleFromFileName(fileName: string): StyleKey | null {
  const name = fileName.toLowerCase();
  const withoutExt = name.replace(/\.[a-z0-9]+$/i, '');

  // Priority 1: trailing -1..-9, _1.._9, .1...9 right before extension (works even if title ends with digits, e.g. track2-3.mp3)
  const trailingMatch = withoutExt.match(/[-_.]([1-9])$/i);
  if (trailingMatch) {
    const num = parseInt(trailingMatch[1], 10);
    if (num >= 1 && num <= 9) {
      return `v${num}` as StyleKey;
    }
  }

  // Priority 2: delimiter-bounded -1..-9 anywhere in filename
  const explicitMatch = name.match(/(?:^|[^0-9])[-_.]([1-9])(?:\.[a-z0-9]+|[-_.])/i);
  if (explicitMatch) {
    const num = parseInt(explicitMatch[1], 10);
    if (num >= 1 && num <= 9) {
      return `v${num}` as StyleKey;
    }
  }

  // Keyword fallbacks
  if (name.includes('acoustic') || name.includes('organic') || name.includes('folk') || name.includes('unplugged')) {
    return 'v1';
  }
  if (name.includes('studio') || name.includes('electro') || name.includes('synth') || name.includes('club')) {
    return 'v2';
  }
  if (name.includes('ambient') || name.includes('drone') || name.includes('ethereal') || name.includes('space')) {
    return 'v3';
  }
  if (name.includes('lofi') || name.includes('lo-fi') || name.includes('tape') || name.includes('cassette')) {
    return 'v4';
  }
  if (name.includes('orchestra') || name.includes('strings') || name.includes('cinematic') || name.includes('score')) {
    return 'v5';
  }
  if (name.includes('industrial') || name.includes('grit') || name.includes('overdrive')) {
    return 'v6';
  }
  if (name.includes('dub') || name.includes('sub')) {
    return 'v7';
  }
  if (name.includes('piano') || name.includes('nocturne') || name.includes('felt')) {
    return 'v8';
  }
  if (name.includes('choir') || name.includes('astral') || name.includes('vocal')) {
    return 'v9';
  }

  return null;
}

const LOWERCASE_TITLE_WORDS = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'for', 'nor', 'of', 'in', 'on', 'at', 'to', 'by']);

/**
 * Convert a preview filename (e.g. "entropy_&_atrophy-3.mp3" or "blind_love_atheist-2.mp3")
 * into a clean Album / Variation Style name ("Entropy & Atrophy", "Blind Love Atheist").
 */
export function formatPreviewVariationName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  const withoutSuffix = withoutExt.replace(/[-_.]([1-9])$/, '');
  const spaced = withoutSuffix.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return 'Untitled Variation';

  const words = spaced.split(' ');
  return words
    .map((word, idx) => {
      if (word === '&' || word === '+') return word;
      // Preserve short all-caps tokens like II, III, EDM
      if (word.length <= 4 && word === word.toUpperCase() && /[A-Z]/.test(word)) {
        return word;
      }
      const lower = word.toLowerCase();
      if (idx > 0 && idx < words.length - 1 && LOWERCASE_TITLE_WORDS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Extract track number, clean title, and preview flag from folder or file name
 */
export function parseTrackFolderOrName(name: string): { trackNumber: number; title: string; isPreview: boolean } {
  const clean = name.replace(/\.[a-zA-Z0-9]+$/, '').trim();
  const match = clean.match(/^(\d+)[\s._-]+(.*)$/);
  if (match) {
    const num = parseInt(match[1], 10);
    const rawTitle = match[2].replace(/[_-]+/g, ' ').trim();
    const isPreview = num === 0 || /^previews?$/i.test(rawTitle);
    const title = isPreview ? 'Previews' : rawTitle || `Track ${num}`;
    return { trackNumber: num, title, isPreview };
  }

  const normalized = clean.replace(/[_-]+/g, ' ').trim();
  const isPreview = /^previews?$/i.test(normalized);
  return {
    trackNumber: isPreview ? 0 : 1,
    title: isPreview ? 'Previews' : normalized,
    isPreview,
  };
}

/**
 * Pick default tarot card artwork for a track based on its title, index, and variation
 */
export function getTarotArtworkForTrack(title: string, trackIndex: number, style: StyleKey): string {
  const lower = title.toLowerCase();
  const cards = TAROT_ARTWORKS.filter((a) => a.category === 'tarot' || a.category === 'environment');

  if (lower.includes('contrition')) {
    if (style === 'v1') return '/assets/aistudio/contrition_5ae7df98.webp';
    if (style === 'v2') return '/ace_of_swords.png';
    if (style === 'v3') return '/death.png';
    return '/the_tower.png';
  }
  if (lower.includes('absolution')) return '/assets/aistudio/absolution_371732ba.webp';
  if (lower.includes('watcher') || lower.includes('all seeing')) return '/assets/aistudio/watchers_b11cce37.webp';
  if (lower.includes('vulture')) return '/assets/aistudio/vultures_97f86d8f.webp';
  if (lower.includes('void')) return '/assets/aistudio/the_void_4c6bdda4.webp';
  if (lower.includes('non-believer') || lower.includes('nonbeliever')) return '/assets/aistudio/the_nonbelievers_6f5acff0.webp';
  if (lower.includes('gondolier')) return '/assets/aistudio/the_gondolier_50626401.webp';
  if (lower.includes('countess')) return '/assets/aistudio/the_countess_2e98dc1d.webp';
  if (lower.includes('bardo')) return '/assets/aistudio/the_bardo_e7d8b803.webp';
  if (lower.includes('syzygy')) return '/assets/aistudio/syzygy_6bfe2f9e.webp';
  if (lower.includes('samsara')) return '/assets/aistudio/samsara_37e493d4.webp';
  if (lower.includes('rumination')) return '/assets/aistudio/rumination_blues_02128c1b.webp';
  if (lower.includes('eurydice')) return '/assets/aistudio/eurydice_db6d5598.webp';
  if (lower.includes('grifter')) return '/assets/aistudio/the_grifter_6a1ff37c.webp';
  if (lower.includes('thief')) return '/assets/aistudio/the_thief_5f004197.webp';
  if (lower.includes('next move') || lower.includes('move')) {
    if (style === 'v1') return '/the_lovers.png';
    if (style === 'v2') return '/the_devil.png';
    return '/voodoo.png';
  }
  if (lower.includes('saloon')) return '/the_saloon.png';
  if (lower.includes('wasteland')) return '/the_wasteland.png';
  if (lower.includes('purgatory')) return '/purgatory.png';
  if (lower.includes('voodoo')) return '/voodoo.png';
  if (lower.includes('underground')) return '/the_underground.png';
  if (lower.includes('devil')) return '/the_devil.png';
  if (lower.includes('death')) return '/death.png';
  if (lower.includes('tower')) return '/the_tower.png';

  const styleNum = ALL_STYLE_KEYS.indexOf(style);
  const idx = (Math.abs(trackIndex) * 3 + Math.max(0, styleNum)) % cards.length;
  return cards[idx].url;
}

/**
 * Parse an extracted or selected file list into tracks with 1..9 variations each.
 * Supports a 0-PREVIEWS/ folder whose filenames (e.g. meanwhile-1.mp3) dictate the Album/Style names across the project.
 */
export async function processFileListIntoTracks(
  files: { path: string; file: File | Blob; name: string }[]
): Promise<BatchImportResult> {
  const warnings: string[] = [];
  const trackMap = new Map<
    string,
    {
      trackNumber: number;
      title: string;
      isPreview: boolean;
      stems: Partial<Record<StyleKey, AudioFileSource | null>>;
      artwork: Partial<Record<StyleKey, string>>;
    }
  >();

  let yamlConfig: any = null;
  const cleanFiles = files.filter((f) => !isIgnoredSystemEntry(f.path, f.name));

  for (const item of cleanFiles) {
    const lowerName = item.name.toLowerCase();
    if (lowerName.endsWith('.yaml') || lowerName.endsWith('.yml')) {
      try {
        const text = await (item.file as File).text();
        yamlConfig = YAML.parse(text);
      } catch {
        warnings.push(`Could not parse YAML configuration from ${item.name}`);
      }
    } else if (lowerName === 'album.json' || lowerName === 'config.json') {
      try {
        const text = await (item.file as File).text();
        yamlConfig = JSON.parse(text);
      } catch {
        warnings.push(`Could not parse JSON configuration from ${item.name}`);
      }
    }
  }

  const audioExtensions = ['.mp3', '.wav', '.m4a', '.flac', '.ogg', '.aac'];
  const audioFiles = cleanFiles.filter((f) =>
    audioExtensions.some((ext) => f.name.toLowerCase().endsWith(ext))
  );

  if (audioFiles.length === 0) {
    throw new Error('No audio files (.mp3, .wav, .m4a, .flac) found in the selected folder or archive.');
  }

  const previewStyleNames: Partial<Record<StyleKey, { name: string; sourceFileName: string }>> = {};

  for (const item of audioFiles) {
    const parts = item.path.replace(/\\/g, '/').split('/').filter(Boolean);
    let folderName = '';
    if (parts.length >= 2) {
      folderName = parts[parts.length - 2];
    } else {
      folderName = item.name.replace(/[-_.][1-9]\.[a-zA-Z0-9]+$/, '');
    }

    const { trackNumber, title, isPreview } = parseTrackFolderOrName(folderName);
    const key = isPreview ? '0-__previews__' : `${trackNumber}-${title.toLowerCase()}`;

    if (!trackMap.has(key)) {
      trackMap.set(key, {
        trackNumber: isPreview ? 0 : trackNumber,
        title,
        isPreview,
        stems: {},
        artwork: {},
      });
    }

    const trackEntry = trackMap.get(key)!;
    let targetStyle = detectStyleFromFileName(item.name);

    if (!targetStyle) {
      targetStyle = ALL_STYLE_KEYS.find((k) => !trackEntry.stems[k]) || null;
    }

    if (!targetStyle) {
      warnings.push(`More than 9 variations found in ${folderName}: skipped ${item.name}`);
      continue;
    }

    if (isPreview) {
      const styleName = formatPreviewVariationName(item.name);
      previewStyleNames[targetStyle] = { name: styleName, sourceFileName: item.name };
    }

    const stemId = `local-batch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    await saveAudioBlobToIDB(stemId, item.file);
    const blobUrl = URL.createObjectURL(item.file);

    const source: AudioFileSource = {
      id: stemId,
      type: 'local',
      name: item.name,
      url: blobUrl,
      size: formatFileSize(item.file.size),
      duration: 32,
    };

    trackEntry.stems[targetStyle] = source;
    trackEntry.artwork[targetStyle] = getTarotArtworkForTrack(title, trackNumber, targetStyle);
  }

  // Build final style definitions: DEFAULT_STYLES <- yamlConfig?.styles <- 0-PREVIEWS filenames
  const mergedStyles = createDefaultStyleRecord();
  if (yamlConfig?.styles) {
    ALL_STYLE_KEYS.forEach((k) => {
      const yStyle = yamlConfig.styles[k];
      if (yStyle) {
        mergedStyles[k] = {
          ...mergedStyles[k],
          ...yStyle,
          theme: {
            ...mergedStyles[k].theme,
            ...(yStyle.theme || {}),
          },
          tags: Array.isArray(yStyle.tags) ? [...yStyle.tags] : mergedStyles[k].tags,
        };
      }
    });
  }

  const detectedStyleKeys: StyleKey[] = [];
  ALL_STYLE_KEYS.forEach((k) => {
    const previewMeta = previewStyleNames[k];
    if (previewMeta) {
      detectedStyleKeys.push(k);
      const base = DEFAULT_STYLES[k];
      mergedStyles[k] = {
        ...mergedStyles[k],
        name: previewMeta.name,
        subtitle: `Album Edition ${k.slice(1)}`,
        badge: `Style -${k.slice(1)}`,
        description: `${previewMeta.name} — sonic style defined by ${previewMeta.sourceFileName} in Previews.`,
        theme: { ...base.theme },
      };
    }
  });

  const sortedEntries = Array.from(trackMap.values()).sort((a, b) => {
    if (a.isPreview !== b.isPreview) return a.isPreview ? -1 : 1;
    return a.trackNumber - b.trackNumber;
  });

  let nextNonPreviewNumber = 1;
  const tracksList: Track[] = sortedEntries.map((entry) => {
    const assignedNumber = entry.isPreview ? 0 : nextNonPreviewNumber++;
    const activeVariations = ALL_STYLE_KEYS.filter((k) => Boolean(entry.stems[k]));
    const safeVariations: StyleKey[] = activeVariations.length > 0 ? activeVariations : ['v1'];
    const syncOffsets: Partial<Record<StyleKey, number>> = {};
    const descriptions: Partial<Record<StyleKey, string>> = {};

    safeVariations.forEach((k) => {
      syncOffsets[k] = 0;
      const styleLabel = mergedStyles[k]?.name || `Variation ${k.slice(1)}`;
      descriptions[k] = entry.isPreview
        ? `Track 0 Preview for "${styleLabel}" (-${k.slice(1)}). Selecting this sets the album variation.`
        : `${styleLabel} (-${k.slice(1)})`;
    });

    return {
      id: `track-batch-${assignedNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      trackNumber: assignedNumber,
      title: entry.title,
      duration: 32,
      activeVariations: safeVariations,
      stems: entry.stems,
      artwork: entry.artwork,
      syncOffsets,
      descriptions,
    };
  });

  return {
    albumTitle: yamlConfig?.title,
    artist: yamlConfig?.artist,
    year: yamlConfig?.year,
    genre: yamlConfig?.genre,
    styles: mergedStyles,
    detectedStyleKeys,
    tracks: tracksList,
    warnings,
  };
}

export async function importFromZipFile(zipFile: File): Promise<BatchImportResult> {
  const zip = await JSZip.loadAsync(zipFile);
  const files: { path: string; file: Blob; name: string }[] = [];

  const promises: Promise<void>[] = [];

  zip.forEach((relativePath, zipEntry) => {
    if (zipEntry.dir) return;
    const name = zipEntry.name.split('/').pop() || zipEntry.name;
    if (isIgnoredSystemEntry(relativePath, name)) return;
    const p = zipEntry.async('blob').then((blob) => {
      files.push({
        path: relativePath,
        file: blob,
        name,
      });
    });
    promises.push(p);
  });

  await Promise.all(promises);
  return processFileListIntoTracks(files);
}

export async function importFromDirectoryFiles(fileList: FileList): Promise<BatchImportResult> {
  const files: { path: string; file: File; name: string }[] = [];

  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i];
    const path = file.webkitRelativePath || file.name;
    if (isIgnoredSystemEntry(path, file.name)) continue;
    files.push({
      path,
      file,
      name: file.name,
    });
  }

  return processFileListIntoTracks(files);
}

export function exportAlbumToYaml(album: Album): string {
  const stylesOut: Record<string, unknown> = {};
  ALL_STYLE_KEYS.forEach((key) => {
    const s = album.styles[key];
    if (s) {
      stylesOut[key] = {
        name: s.name,
        subtitle: s.subtitle,
        badge: s.badge,
        coverArtwork: s.coverArtwork,
        tags: s.tags,
      };
    }
  });

  const cleanObj = {
    title: album.title,
    artist: album.artist,
    year: album.year,
    genre: album.genre,
    isLocked: Boolean(album.isLocked),
    styles: stylesOut,
    tracks: album.tracks.map((t) => {
      const stemsOut: Record<string, unknown> = {};
      t.activeVariations.forEach((k) => {
        const stem = t.stems[k];
        stemsOut[k] = stem ? { name: stem.name, type: stem.type } : null;
      });
      return {
        trackNumber: t.trackNumber,
        title: t.title,
        artist: t.artist,
        duration: t.duration,
        activeVariations: t.activeVariations,
        variationLabels: t.variationLabels,
        syncOffsets: t.syncOffsets,
        artwork: t.artwork,
        descriptions: t.descriptions,
        stems: stemsOut,
      };
    }),
  };

  return YAML.stringify(cleanObj);
}
