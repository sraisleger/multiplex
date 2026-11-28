/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
import { initAuth, logout } from './services/firebaseAuth';
import { getDriveAudioBlobUrl } from './services/driveService';
import { audioEngine } from './services/audioEngine';
import { Album, StyleKey, Track, AudioFileSource } from './types/album';
import { renderDemoStemAudio } from './services/demoTracks';
import {
  loadAlbumSyncFallback,
  loadAlbumFromIDB,
  saveAlbumLocally,
  getAudioBlobUrlFromIDB,
  loadAlbumFromFirestore,
  saveAlbumToFirestore,
} from './services/storageService';

import { ErrorBoundary } from './components/ErrorBoundary';
import { RadioDashboardPlayer } from './components/RadioDashboardPlayer';
import { DriveModal } from './components/DriveModal';

function RadioMultiplexApp() {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);

  const [album, setAlbum] = useState<Album>(() => loadAlbumSyncFallback());
  const firestoreCreatedAtRef = useRef<unknown>(undefined);
  const cloudSyncTimeoutRef = useRef<number | null>(null);

  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const initialStyle: StyleKey = loadAlbumSyncFallback().tracks[0]?.activeVariations?.[0] || 'v1';
  const [activeStyle, setActiveStyle] = useState<StyleKey>(initialStyle);
  const preferredStyleRef = useRef<StyleKey>(initialStyle);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(32);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isTuningStatic, setIsTuningStatic] = useState(false);
  const [tuningDurationMs, setTuningDurationMs] = useState(1400);

  const stemUrlCache = useRef<Map<string, string>>(new Map());
  const loadSeqRef = useRef(0);
  const tuningFlashTimerRef = useRef<number | null>(null);
  const onTrackEndRef = useRef<() => void>(() => {});
  const albumRef = useRef(album);
  albumRef.current = album;

  const triggerStaticGlow = useCallback((ms = 680) => {
    setTuningDurationMs(ms);
    setIsTuningStatic(true);
    if (tuningFlashTimerRef.current) {
      clearTimeout(tuningFlashTimerRef.current);
    }
    tuningFlashTimerRef.current = window.setTimeout(() => {
      setIsTuningStatic(false);
    }, ms);
  }, []);

  // Hydrate from IndexedDB on mount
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
          } else {
            await saveAlbumToFirestore(currentUser.uid, albumRef.current);
          }
        } catch (err) {
          console.warn('Could not sync from Firestore:', err);
        }
      },
      () => {
        setUser(null);
        setAccessToken(null);
        firestoreCreatedAtRef.current = undefined;
      }
    );
    return () => unsubscribe();
  }, []);

  // Initialize shared Web Audio engine with vintage radio tuner mode enabled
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
      onSyncDriftUpdate: () => {},
      onError: (err) => {
        console.warn('Audio engine error:', err);
      },
    });
    audioEngine.setRadioTunerMode(true);
    audioEngine.setCrossfadeDuration(0.45);

    return () => {
      if (tuningFlashTimerRef.current) clearTimeout(tuningFlashTimerRef.current);
      audioEngine.setRadioTunerMode(false);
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
                // Blob URL expired; restore from IndexedDB below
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

  const handleTuneStyle = useCallback(
    (style: StyleKey) => {
      if (!currentTrack?.activeVariations.includes(style) || style === activeStyle) return;
      const variations = currentTrack.activeVariations;
      const fromIdx = Math.max(0, variations.indexOf(activeStyle));
      const toIdx = Math.max(0, variations.indexOf(style));
      const distance = Math.abs(toIdx - fromIdx);
      const maxSpan = Math.max(1, variations.length - 1);
      // Scale smoothly from 1.0s (shortest adjacent step) up to 5.0s (full-dial sweep)
      const sweepMs = Math.round(1050 + (distance / maxSpan) * 3950);

      preferredStyleRef.current = style;
      setActiveStyle(style);
      triggerStaticGlow(sweepMs);
      audioEngine.switchStyle(style, sweepMs / 1000);
    },
    [activeStyle, currentTrack, triggerStaticGlow]
  );

  const handleStepStyle = useCallback(
    (direction: -1 | 1) => {
      const variations = currentTrack?.activeVariations?.length
        ? currentTrack.activeVariations
        : (['v1'] as StyleKey[]);
      if (variations.length <= 1) return;
      const currentIdx = Math.max(0, variations.indexOf(activeStyle));
      const nextIdx = (currentIdx + direction + variations.length) % variations.length;
      handleTuneStyle(variations[nextIdx]);
    },
    [activeStyle, currentTrack, handleTuneStyle]
  );

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      audioEngine.pause();
    } else {
      void audioEngine.play();
    }
  }, [isPlaying]);

  const handleSelectTrack = useCallback(
    (index: number, sweepDir: -1 | 0 | 1 = 0) => {
      if (index < 0 || index >= album.tracks.length || index === currentTrackIndex) return;
      const trackSweepMs = 520;
      triggerStaticGlow(trackSweepMs);
      if (isPlaying) {
        audioEngine.triggerTunerBurst(trackSweepMs / 1000, sweepDir, 0.28);
      }
      setCurrentTrackIndex(index);
    },
    [album.tracks.length, currentTrackIndex, isPlaying, triggerStaticGlow]
  );

  const handlePrevTrack = useCallback(() => {
    const prevIndex = currentTrackIndex > 0 ? currentTrackIndex - 1 : album.tracks.length - 1;
    handleSelectTrack(prevIndex, -1);
  }, [album.tracks.length, currentTrackIndex, handleSelectTrack]);

  const handleNextTrack = useCallback(() => {
    const nextIndex = currentTrackIndex < album.tracks.length - 1 ? currentTrackIndex + 1 : 0;
    handleSelectTrack(nextIndex, 1);
  }, [album.tracks.length, currentTrackIndex, handleSelectTrack]);

  useEffect(() => {
    onTrackEndRef.current = () => {
      const nextIndex = currentTrackIndex < album.tracks.length - 1 ? currentTrackIndex + 1 : 0;
      triggerStaticGlow(520);
      audioEngine.triggerTunerBurst(0.52, 1, 0.26);
      setCurrentTrackIndex(nextIndex);
    };
  }, [album.tracks.length, currentTrackIndex, triggerStaticGlow]);

  // Arrow keys + Spacebar dashboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isDriveModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevTrack();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNextTrack();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepStyle(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepStyle(1);
      } else if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNextTrack, handlePrevTrack, handleStepStyle, handleTogglePlay, isDriveModalOpen]);

  const handleSetVolume = (vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolume(clamped);
    if (isMuted && clamped > 0) {
      setIsMuted(false);
      audioEngine.setMuted(false);
    }
    audioEngine.setVolume(clamped);
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    audioEngine.setMuted(next);
  };

  const handleUpdateAlbum = useCallback(
    (newAlbum: Album) => {
      if (albumRef.current.isLocked) return;
      setAlbum(newAlbum);
      void saveAlbumLocally(newAlbum);
      if (user) {
        if (cloudSyncTimeoutRef.current) clearTimeout(cloudSyncTimeoutRef.current);
        cloudSyncTimeoutRef.current = window.setTimeout(() => {
          void saveAlbumToFirestore(user.uid, newAlbum, firestoreCreatedAtRef.current);
        }, 700);
      }
    },
    [user]
  );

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
          stems: { ...t.stems, [style]: source },
        };
      }
      return t;
    });
    handleUpdateAlbum({ ...album, tracks: updatedTracks });
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
  };

  const hasDriveStems = album.tracks.some((t) =>
    t.activeVariations.some((vk) => t.stems[vk]?.type === 'drive')
  );

  return (
    <div
      className="min-h-screen flex flex-col font-sans text-[#f2ece1] selection:bg-[#f29f46] selection:text-[#111216]"
      style={{
        background:
          'radial-gradient(ellipse at 45% 22%, #1b1d24 0%, #101217 58%, #090a0d 100%)',
      }}
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="w-full max-w-[1360px] mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-8 border-b border-white/[0.08]">
        <a
          href="/"
          className="font-gauge text-xl tracking-[0.16em] uppercase text-[#f6f1e7] whitespace-nowrap shrink-0"
        >
          Multiplex
        </a>

        <nav className="flex items-center gap-6 text-sm text-[#a6abb4]">
          <a
            href="/classic.html"
            className="hover:text-[#ffcf87] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Classic View
          </a>
          {hasDriveStems && (
            <button
              type="button"
              onClick={() => (user ? void handleSignOut() : setIsDriveModalOpen(true))}
              className="hover:text-[#ffcf87] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Sign Out Drive' : 'Connect Drive'}
            </button>
          )}
        </nav>

        <div className="shrink-0">
          <a
            href="/classic.html"
            className="px-4 py-2 rounded-lg text-xs font-medium bg-[#1d2027] hover:bg-[#272b34] text-[#f2ece1] border border-white/[0.12] transition-colors whitespace-nowrap shrink-0 inline-block"
          >
            Album Studio
          </a>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-start">
        <RadioDashboardPlayer
          album={album}
          currentTrack={currentTrack}
          currentTrackIndex={currentTrackIndex}
          activeStyle={activeStyle}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          volume={volume}
          isMuted={isMuted}
          isTuningStatic={isTuningStatic}
          tuningDurationMs={tuningDurationMs}
          onTogglePlay={handleTogglePlay}
          onSeek={(sec) => audioEngine.seek(sec)}
          onPrevTrack={handlePrevTrack}
          onNextTrack={handleNextTrack}
          onSelectTrack={(idx) => handleSelectTrack(idx, idx > currentTrackIndex ? 1 : -1)}
          onTuneStyle={handleTuneStyle}
          onStepStyle={handleStepStyle}
          onSetVolume={handleSetVolume}
          onToggleMute={handleToggleMute}
        />
      </main>

      <DriveModal
        isOpen={isDriveModalOpen}
        onClose={() => setIsDriveModalOpen(false)}
        user={user}
        accessToken={accessToken}
        onUserChange={(newUser, newToken) => {
          setUser(newUser);
          setAccessToken(newToken);
        }}
        targetTrack={currentTrack}
        targetStyle={activeStyle}
        onSelectAudioSource={handleAssignAudioSource}
        album={album}
        onUpdateAlbum={handleUpdateAlbum}
      />
    </div>
  );
}

export default function RadioApp() {
  return (
    <ErrorBoundary>
      <RadioMultiplexApp />
    </ErrorBoundary>
  );
}
