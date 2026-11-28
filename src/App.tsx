/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
import { initAuth, logout } from './services/firebaseAuth';
import { getDriveAudioBlobUrl } from './services/driveService';
import { audioEngine, CrossfadeDuration } from './services/audioEngine';
import { ALL_STYLE_KEYS, Album, StyleKey, Track, AudioFileSource } from './types/album';
import { createDefaultStyleRecord, renderDemoStemAudio } from './services/demoTracks';
import {
  loadAlbumSyncFallback,
  loadAlbumFromIDB,
  saveAlbumLocally,
  getAudioBlobUrlFromIDB,
  loadAlbumFromFirestore,
  saveAlbumToFirestore,
} from './services/storageService';
import { BatchImportResult } from './services/batchImporter';

import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { MultiplexPlayer } from './components/MultiplexPlayer';
import { AudioControls } from './components/AudioControls';
import { AlbumMaker } from './components/AlbumMaker';
import { DriveModal } from './components/DriveModal';
import { TarotGalleryModal } from './components/TarotGalleryModal';
import { BatchImportModal } from './components/BatchImportModal';

function MultiplexApp() {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [driveTargetTrack, setDriveTargetTrack] = useState<Track | null>(null);
  const [driveTargetStyle, setDriveTargetStyle] = useState<StyleKey | null>(null);

  const [isTarotModalOpen, setIsTarotModalOpen] = useState(false);
  const [tarotTargetTrack, setTarotTargetTrack] = useState<Track | null>(null);

  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);

  // Album State: sync load from localStorage, hydrated immediately by IndexedDB and Firestore
  const [album, setAlbum] = useState<Album>(() => loadAlbumSyncFallback());
  const [isCloudSynced, setIsCloudSynced] = useState(false);
  const firestoreCreatedAtRef = useRef<unknown>(undefined);
  const cloudSyncTimeoutRef = useRef<number | null>(null);

  // UI View: 'player' or 'maker' (forced to 'player' when album.isLocked === true)
  const [currentView, setCurrentView] = useState<'player' | 'maker'>('player');

  // Playback State
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const initialStyle: StyleKey = loadAlbumSyncFallback().tracks[0]?.activeVariations?.[0] || 'v1';
  const [preferredStyle, setPreferredStyle] = useState<StyleKey>(initialStyle);
  const [activeStyle, setActiveStyle] = useState<StyleKey>(initialStyle);
  const preferredStyleRef = useRef<StyleKey>(initialStyle);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(32);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [crossfadeDuration, setCrossfadeDuration] = useState<CrossfadeDuration>(0.15);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [syncDriftMs, setSyncDriftMs] = useState(0);

  const stemUrlCache = useRef<Map<string, string>>(new Map());
  const loadSeqRef = useRef(0);
  const onTrackEndRef = useRef<() => void>(() => {});
  const albumRef = useRef(album);
  albumRef.current = album;

  // Hydrate from IndexedDB on mount (survives page reloads & >5MB configs)
  useEffect(() => {
    let active = true;
    loadAlbumFromIDB().then((idbAlbum) => {
      if (active && idbAlbum && !user) {
        setAlbum(idbAlbum);
      }
    });
    return () => {
      active = false;
    };
  }, [user]);

  // Enforce lock state: never allow 'maker' view if album.isLocked is true
  useEffect(() => {
    if (album.isLocked && currentView === 'maker') {
      setCurrentView('player');
    }
  }, [album.isLocked, currentView]);

  // Persist album to IndexedDB + localStorage + debounced Firestore sync
  const persistAlbum = useCallback(
    (nextAlbum: Album, immediateCloud = false) => {
      setAlbum(nextAlbum);
      void saveAlbumLocally(nextAlbum);

      if (user) {
        if (cloudSyncTimeoutRef.current) {
          clearTimeout(cloudSyncTimeoutRef.current);
        }
        const runCloudSave = async () => {
          try {
            await saveAlbumToFirestore(user.uid, nextAlbum, firestoreCreatedAtRef.current);
            setIsCloudSynced(true);
          } catch (err) {
            console.warn('Firestore save warning:', err);
          }
        };

        if (immediateCloud) {
          void runCloudSave();
        } else {
          cloudSyncTimeoutRef.current = window.setTimeout(runCloudSave, 700);
        }
      }
    },
    [user]
  );

  const handleUpdateAlbum = useCallback(
    (newAlbum: Album) => {
      if (albumRef.current.isLocked) return; // Terminal lock guard
      persistAlbum(newAlbum, false);
    },
    [persistAlbum]
  );

  const handleLockAlbum = useCallback(() => {
    const lockedAlbum: Album = {
      ...albumRef.current,
      isLocked: true,
      lockedAt: new Date().toISOString(),
    };
    persistAlbum(lockedAlbum, true);
    setCurrentView('player');
  }, [persistAlbum]);

  const handleUnlockAlbum = useCallback(() => {
    const unlockedAlbum: Album = {
      ...albumRef.current,
      isLocked: false,
      lockedAt: undefined,
    };
    persistAlbum(unlockedAlbum, true);
  }, [persistAlbum]);

  // Auth & Firestore cloud hydration
  useEffect(() => {
    const unsubscribe = initAuth(
      async (currentUser, token) => {
        setUser(currentUser);
        setAccessToken(token);

        try {
          const cloudRecord = await loadAlbumFromFirestore(currentUser.uid);
          if (cloudRecord) {
            firestoreCreatedAtRef.current = cloudRecord.createdAt;
            setAlbum(cloudRecord.album);
            void saveAlbumLocally(cloudRecord.album);
            setIsCloudSynced(true);
          } else {
            // Seed user's Firestore doc with current local album
            await saveAlbumToFirestore(currentUser.uid, albumRef.current);
            setIsCloudSynced(true);
          }
        } catch (err) {
          console.warn('Could not sync from Firestore:', err);
        }
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setIsCloudSynced(false);
        firestoreCreatedAtRef.current = undefined;
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    onTrackEndRef.current = () => {
      setCurrentTrackIndex((prev) => (prev < album.tracks.length - 1 ? prev + 1 : 0));
    };
  }, [album.tracks.length]);

  useEffect(() => {
    audioEngine.init({
      onTimeUpdate: (time, dur) => {
        setCurrentTime(time);
        if (dur > 0) setDuration(dur);
      },
      onPlayStateChange: (playing) => {
        setIsPlaying(playing);
      },
      onTrackEnd: () => {
        onTrackEndRef.current();
      },
      onSyncDriftUpdate: (drift) => {
        setSyncDriftMs(drift);
      },
      onError: (err) => {
        console.warn('Audio engine error:', err);
      },
    });

    return () => {
      audioEngine.destroy();
    };
  }, []);

  const currentTrack = album.tracks[currentTrackIndex] || album.tracks[0];

  const loadTrackStems = useCallback(
    async (track: Track) => {
      if (!track) return;
      const mySeq = ++loadSeqRef.current;
      setCurrentTime(0);

      const resolvedUrls: Partial<Record<StyleKey, string | null>> = {};
      const styles = track.activeVariations?.length ? track.activeVariations : (['v1'] as StyleKey[]);

      await Promise.all(
        styles.map(async (style) => {
          const stem = track.stems[style];
          let resolved: string | null = null;

          if (stem?.type === 'drive' && stem.fileId && accessToken) {
            try {
              resolved = await getDriveAudioBlobUrl(accessToken, stem.fileId);
            } catch (e) {
              console.error(`Error loading Drive stem for ${style}:`, e);
            }
          } else if (stem?.type === 'local') {
            if (stem.url && stem.url.startsWith('blob:')) {
              try {
                const res = await fetch(stem.url);
                if (res.ok) resolved = stem.url;
              } catch {
                // Blob URL expired across reload; restore from IndexedDB below
              }
            }
            if (!resolved && stem.id) {
              resolved = await getAudioBlobUrlFromIDB(stem.id);
            }
          } else if (stem?.type === 'url' && stem.url) {
            resolved = stem.url;
          }

          if (!resolved) {
            const cacheKey = `demo-${track.trackNumber}-${style}`;
            let url = stemUrlCache.current.get(cacheKey);
            if (!url) {
              try {
                url = await renderDemoStemAudio(style, track.trackNumber - 1, track.duration || 32);
                stemUrlCache.current.set(cacheKey, url);
              } catch (err) {
                console.error(`Failed to synthesize stem ${cacheKey}:`, err);
              }
            }
            resolved = url || null;
          }

          resolvedUrls[style] = resolved;
        })
      );

      if (mySeq !== loadSeqRef.current) return;

      const preferred = preferredStyleRef.current;
      const targetStyle = styles.includes(preferred) ? preferred : styles[0];
      setActiveStyle(targetStyle);

      await audioEngine.loadTrack(track, resolvedUrls, targetStyle);
    },
    [accessToken]
  );

  const stemSignature = currentTrack
    ? `${currentTrack.id}|${currentTrack.activeVariations.join(',')}|${currentTrack.activeVariations
        .map((k) => currentTrack.stems[k]?.id || '')
        .join('|')}`
    : '';

  useEffect(() => {
    if (currentTrack) {
      void loadTrackStems(currentTrack);
    }
  }, [stemSignature, accessToken, loadTrackStems]);

  const handleStyleSwitch = (style: StyleKey) => {
    if (!currentTrack.activeVariations.includes(style)) return;
    preferredStyleRef.current = style;
    setPreferredStyle(style);
    setActiveStyle(style);
    audioEngine.switchStyle(style);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      audioEngine.pause();
    } else {
      void audioEngine.play();
    }
  };

  const handleSeek = (seconds: number) => {
    audioEngine.seek(seconds);
  };

  const handlePrevTrack = () => {
    if (currentTime > 3) {
      audioEngine.seek(0);
      return;
    }
    const prevIndex = currentTrackIndex > 0 ? currentTrackIndex - 1 : album.tracks.length - 1;
    setCurrentTrackIndex(prevIndex);
  };

  const handleNextTrack = () => {
    const nextIndex = currentTrackIndex < album.tracks.length - 1 ? currentTrackIndex + 1 : 0;
    setCurrentTrackIndex(nextIndex);
  };

  const handleSelectTrack = (index: number) => {
    if (index >= 0 && index < album.tracks.length) {
      setCurrentTrackIndex(index);
    }
  };

  const handleSetVolume = (vol: number) => {
    setVolume(vol);
    audioEngine.setVolume(vol);
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    audioEngine.setMuted(next);
  };

  const handleSetCrossfadeDuration = (dur: CrossfadeDuration) => {
    setCrossfadeDuration(dur);
    audioEngine.setCrossfadeDuration(dur);
  };

  const handleSetPlaybackRate = (rate: number) => {
    setPlaybackRate(rate);
    audioEngine.setPlaybackRate(rate);
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setIsCloudSynced(false);
  };

  const handleOpenDriveModal = (track?: Track, style?: StyleKey) => {
    setDriveTargetTrack(track || currentTrack);
    setDriveTargetStyle(style || activeStyle);
    setIsDriveModalOpen(true);
  };

  const handleAssignAudioSource = (trackId: string, style: StyleKey, source: AudioFileSource) => {
    if (album.isLocked) return;
    const updatedTracks = album.tracks.map((t) => {
      if (t.id === trackId) {
        const activeVariations = t.activeVariations.includes(style)
          ? t.activeVariations
          : [...t.activeVariations, style];
        return {
          ...t,
          activeVariations,
          stems: {
            ...t.stems,
            [style]: source,
          },
        };
      }
      return t;
    });

    handleUpdateAlbum({
      ...album,
      tracks: updatedTracks,
    });
  };

  const handleOpenTarotGallery = (trackOrStyle?: Track | StyleKey) => {
    if (album.isLocked) return;
    if (typeof trackOrStyle === 'string') {
      setTarotTargetTrack(currentTrack);
    } else if (trackOrStyle) {
      setTarotTargetTrack(trackOrStyle);
    } else {
      setTarotTargetTrack(currentTrack);
    }
    setIsTarotModalOpen(true);
  };

  const handleAssignTarotArtwork = (
    artworkUrl: string,
    targetType: 'trackStyle' | 'albumCover',
    styleKey: StyleKey
  ) => {
    if (album.isLocked) return;
    if (targetType === 'albumCover') {
      handleUpdateAlbum({
        ...album,
        styles: {
          ...album.styles,
          [styleKey]: {
            ...album.styles[styleKey],
            coverArtwork: artworkUrl,
          },
        },
      });
    } else {
      const targetTrackId = tarotTargetTrack ? tarotTargetTrack.id : currentTrack.id;
      const updatedTracks = album.tracks.map((t) => {
        if (t.id === targetTrackId) {
          return {
            ...t,
            artwork: {
              ...t.artwork,
              [styleKey]: artworkUrl,
            },
          };
        }
        return t;
      });

      handleUpdateAlbum({
        ...album,
        tracks: updatedTracks,
      });
    }
  };

  const handleApplyBatchImport = (imported: BatchImportResult) => {
    if (album.isLocked) return;
    const baseStyles = createDefaultStyleRecord();
    if (imported.styles) {
      ALL_STYLE_KEYS.forEach((key) => {
        const importedStyle = imported.styles?.[key];
        if (importedStyle) {
          baseStyles[key] = {
            ...baseStyles[key],
            ...importedStyle,
            theme: {
              ...baseStyles[key].theme,
              ...(importedStyle.theme || {}),
            },
            tags: Array.isArray(importedStyle.tags) ? [...importedStyle.tags] : baseStyles[key].tags,
          };
        }
      });
    }

    const newAlbum: Album = {
      ...album,
      title: imported.albumTitle || album.title,
      artist: imported.artist || album.artist,
      year: imported.year || album.year,
      genre: imported.genre || album.genre,
      styles: baseStyles,
      tracks: imported.tracks,
    };

    handleUpdateAlbum(newAlbum);
    setCurrentTrackIndex(0);
    const firstTrack = imported.tracks[0];
    if (firstTrack?.activeVariations?.length) {
      const nextPreferred = firstTrack.activeVariations.includes(preferredStyleRef.current)
        ? preferredStyleRef.current
        : firstTrack.activeVariations[0];
      preferredStyleRef.current = nextPreferred;
      setPreferredStyle(nextPreferred);
      setActiveStyle(nextPreferred);
    }
  };

  const hasDriveStems = album.tracks.some((t) =>
    t.activeVariations.some((vk) => t.stems[vk]?.type === 'drive')
  );

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-sans selection:bg-amber-500 selection:text-black">
      <Header
        album={album}
        currentView={album.isLocked ? 'player' : currentView}
        onSwitchView={(view) => {
          if (!album.isLocked) setCurrentView(view);
        }}
        user={user}
        hasDriveStems={hasDriveStems}
        accessToken={accessToken}
        onOpenDriveModal={() => handleOpenDriveModal()}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 flex flex-col">
        {currentView === 'player' || album.isLocked ? (
          <MultiplexPlayer
            album={album}
            currentTrack={currentTrack}
            currentTrackIndex={currentTrackIndex}
            activeStyle={activeStyle}
            preferredStyle={preferredStyle}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            onStyleSwitch={handleStyleSwitch}
            onTogglePlay={handleTogglePlay}
            onPrevTrack={handlePrevTrack}
            onNextTrack={handleNextTrack}
            onSelectTrack={handleSelectTrack}
            onOpenMaker={() => {
              if (!album.isLocked) setCurrentView('maker');
            }}
            onUnlockAlbum={handleUnlockAlbum}
            onOpenTarotGallery={(styleKey) => handleOpenTarotGallery(styleKey)}
          />
        ) : (
          <AlbumMaker
            album={album}
            isCloudSynced={isCloudSynced}
            isSignedIn={Boolean(user)}
            onUpdateAlbum={handleUpdateAlbum}
            onLockAlbum={handleLockAlbum}
            onOpenDriveModal={(track, style) => handleOpenDriveModal(track, style)}
            onOpenBatchModal={() => setIsBatchModalOpen(true)}
            onOpenTarotGallery={(track) => handleOpenTarotGallery(track)}
            onClose={() => setCurrentView('player')}
            onSelectTrackToPlay={(idx) => {
              setCurrentTrackIndex(idx);
              setCurrentView('player');
            }}
            currentTrackIndex={currentTrackIndex}
          />
        )}
      </main>

      <AudioControls
        album={album}
        currentTrack={currentTrack}
        activeStyle={activeStyle}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        isMuted={isMuted}
        crossfadeDuration={crossfadeDuration}
        playbackRate={playbackRate}
        syncDriftMs={syncDriftMs}
        onTogglePlay={handleTogglePlay}
        onSeek={handleSeek}
        onPrevTrack={handlePrevTrack}
        onNextTrack={handleNextTrack}
        onSetVolume={handleSetVolume}
        onToggleMute={handleToggleMute}
        onStyleSwitch={handleStyleSwitch}
        onSetCrossfadeDuration={handleSetCrossfadeDuration}
        onSetPlaybackRate={handleSetPlaybackRate}
      />

      <DriveModal
        isOpen={isDriveModalOpen}
        onClose={() => setIsDriveModalOpen(false)}
        user={user}
        accessToken={accessToken}
        onUserChange={(newUser, newToken) => {
          setUser(newUser);
          setAccessToken(newToken);
        }}
        targetTrack={driveTargetTrack}
        targetStyle={driveTargetStyle}
        onSelectAudioSource={handleAssignAudioSource}
        album={album}
        onUpdateAlbum={handleUpdateAlbum}
      />

      {!album.isLocked && (
        <>
          <TarotGalleryModal
            isOpen={isTarotModalOpen}
            onClose={() => setIsTarotModalOpen(false)}
            album={album}
            currentTrack={tarotTargetTrack || currentTrack}
            onAssignArtwork={handleAssignTarotArtwork}
          />

          <BatchImportModal
            isOpen={isBatchModalOpen}
            onClose={() => setIsBatchModalOpen(false)}
            album={album}
            onApplyImport={handleApplyBatchImport}
          />
        </>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MultiplexApp />
    </ErrorBoundary>
  );
}
