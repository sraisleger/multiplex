import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  Search,
  Music,
  FolderOpen,
  Loader2,
  Check,
  Play,
  Pause,
  AlertCircle,
  Upload,
  LogOut,
  Zap,
} from 'lucide-react';
import { googleSignIn, logout } from '../services/firebaseAuth';
import {
  listDriveAudioFiles,
  getDriveAudioBlobUrl,
  formatFileSize,
  DriveAudioFile,
} from '../services/driveService';
import { ALL_STYLE_KEYS, StyleKey, Track, AudioFileSource, Album } from '../types/album';
import {
  detectStyleFromFileName,
  parseTrackFolderOrName,
  getTarotArtworkForTrack,
} from '../services/batchImporter';
import { saveAudioBlobToIDB } from '../services/storageService';

interface DriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  accessToken: string | null;
  onUserChange: (user: User | null, token: string | null) => void;
  targetTrack: Track | null;
  targetStyle: StyleKey | null;
  onSelectAudioSource: (trackId: string, style: StyleKey, source: AudioFileSource) => void;
  album: Album;
  onUpdateAlbum: (album: Album) => void;
}

export const DriveModal: React.FC<DriveModalProps> = ({
  isOpen,
  onClose,
  user,
  accessToken,
  onUserChange,
  targetTrack,
  targetStyle,
  onSelectAudioSource,
  album,
  onUpdateAlbum,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [files, setFiles] = useState<DriveAudioFile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isBatchMapping, setIsBatchMapping] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewAudio, setPreviewAudio] = useState<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (isOpen && accessToken) {
      loadFiles();
    }
    return () => {
      if (previewAudio) {
        previewAudio.pause();
      }
    };
  }, [isOpen, accessToken]);

  const loadFiles = async (query = searchQuery) => {
    if (!accessToken) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const result = await listDriveAudioFiles(accessToken, query);
      setFiles(result.files);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load audio files from Google Drive.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setErrorMessage(null);
    try {
      const result = await googleSignIn();
      if (result) {
        onUserChange(result.user, result.accessToken);
        const filesResult = await listDriveAudioFiles(result.accessToken, searchQuery);
        setFiles(filesResult.files);
      }
    } catch {
      setErrorMessage('Google Sign-In was cancelled or failed. Please try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (previewAudio) previewAudio.pause();
    await logout();
    onUserChange(null, null);
    setFiles([]);
  };

  const handleTogglePreview = async (file: DriveAudioFile) => {
    if (!accessToken) return;

    if (previewFileId === file.id && previewAudio) {
      if (previewAudio.paused) {
        previewAudio.play();
      } else {
        previewAudio.pause();
        setPreviewFileId(null);
      }
      return;
    }

    if (previewAudio) {
      previewAudio.pause();
    }

    setIsPreviewLoading(true);
    setPreviewFileId(file.id);

    try {
      const blobUrl = await getDriveAudioBlobUrl(accessToken, file.id);
      const audio = new Audio(blobUrl);
      audio.onended = () => setPreviewFileId(null);
      audio.onerror = () => {
        setErrorMessage(`Could not preview ${file.name}`);
        setPreviewFileId(null);
      };
      await audio.play();
      setPreviewAudio(audio);
    } catch {
      setPreviewFileId(null);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleAssignFile = async (file: DriveAudioFile) => {
    if (!targetTrack || !targetStyle || !accessToken) return;

    if (previewAudio) {
      previewAudio.pause();
    }

    setIsLoading(true);
    try {
      const blobUrl = await getDriveAudioBlobUrl(accessToken, file.id);
      const source: AudioFileSource = {
        id: `drive-${file.id}`,
        type: 'drive',
        name: file.name,
        fileId: file.id,
        url: blobUrl,
        size: formatFileSize(file.size),
      };

      onSelectAudioSource(targetTrack.id, targetStyle, source);
      onClose();
    } catch {
      setErrorMessage(`Failed to stream audio file: ${file.name}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAutoMapDriveTracks = async () => {
    if (!accessToken || files.length === 0) return;
    setIsBatchMapping(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const trackMap = new Map<
        string,
        {
          trackNumber: number;
          title: string;
          stems: Partial<Record<StyleKey, AudioFileSource | null>>;
        }
      >();

      let mappedCount = 0;

      for (const file of files) {
        const detectedStyle = detectStyleFromFileName(file.name);
        if (!detectedStyle) continue;

        const cleanName = file.name.replace(/[-_.][1-9]\.[a-zA-Z0-9]+$/, '');
        const { trackNumber, title } = parseTrackFolderOrName(cleanName);
        const key = `${trackNumber}-${title.toLowerCase()}`;

        if (!trackMap.has(key)) {
          trackMap.set(key, {
            trackNumber,
            title,
            stems: {},
          });
        }

        const entry = trackMap.get(key)!;
        entry.stems[detectedStyle] = {
          id: `drive-${file.id}`,
          type: 'drive',
          name: file.name,
          fileId: file.id,
          size: formatFileSize(file.size),
        };
        mappedCount++;
      }

      if (trackMap.size === 0) {
        setErrorMessage(
          'Could not find audio files with -1 through -9 in their names to auto-map.'
        );
        return;
      }

      const newTracks: Track[] = Array.from(trackMap.values())
        .sort((a, b) => a.trackNumber - b.trackNumber)
        .map((entry, idx) => {
          const activeVariations = ALL_STYLE_KEYS.filter((k) => Boolean(entry.stems[k]));
          const safeVars: StyleKey[] = activeVariations.length > 0 ? activeVariations : ['v1'];
          const artwork: Partial<Record<StyleKey, string>> = {};
          const syncOffsets: Partial<Record<StyleKey, number>> = {};
          const descriptions: Partial<Record<StyleKey, string>> = {};

          safeVars.forEach((vk) => {
            artwork[vk] = getTarotArtworkForTrack(entry.title, idx + 1, vk);
            syncOffsets[vk] = 0;
            descriptions[vk] = `Google Drive variation (-${vk.slice(1)})`;
          });

          return {
            id: `track-drive-batch-${idx + 1}-${Date.now()}`,
            trackNumber: idx + 1,
            title: entry.title,
            duration: 32,
            activeVariations: safeVars,
            stems: entry.stems,
            artwork,
            syncOffsets,
            descriptions,
          };
        });

      onUpdateAlbum({
        ...album,
        tracks: newTracks,
      });

      setSuccessMessage(
        `Auto-mapped ${newTracks.length} tracks (${mappedCount} stems) from Google Drive.`
      );
    } catch {
      setErrorMessage('Failed to auto-map Drive stems.');
    } finally {
      setIsBatchMapping(false);
    }
  };

  const handleLocalFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !targetTrack || !targetStyle) return;

    const stemId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await saveAudioBlobToIDB(stemId, file);
    const url = URL.createObjectURL(file);
    const source: AudioFileSource = {
      id: stemId,
      type: 'local',
      name: file.name,
      url,
      size: formatFileSize(file.size),
    };

    onSelectAudioSource(targetTrack.id, targetStyle, source);
    onClose();
  };

  if (!isOpen) return null;

  const isLocked = Boolean(album.isLocked);
  const targetStyleLabel = targetStyle
    ? targetTrack?.variationLabels?.[targetStyle] || album.styles[targetStyle]?.name
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="relative w-full max-w-2xl bg-neutral-900 border border-neutral-700/80 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-neutral-100">
        {/* Header */}
        <div className="px-6 py-5 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/60">
          <div>
            <div className="flex items-center gap-2">
              <FolderOpen className="w-5 h-5 text-amber-400" />
              <h2 className="text-lg font-semibold tracking-wide text-white">
                Cloud Sync & Google Drive Audio
              </h2>
            </div>
            {targetTrack && targetStyle && !isLocked && (
              <p className="text-xs text-neutral-400 mt-1">
                Assigning to <span className="text-amber-300 font-medium">{targetTrack.title}</span> ·{' '}
                <span className="text-neutral-200">{targetStyleLabel}</span>
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition"
          >
            ✕
          </button>
        </div>

        {/* Auth Bar */}
        <div className="px-6 py-3.5 bg-neutral-950/40 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2">
          {user ? (
            <div className="flex items-center gap-3">
              {user.photoURL ? (
                <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-7 h-7 rounded-full border border-neutral-700" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center text-xs font-bold">
                  {user.displayName?.[0] || 'U'}
                </div>
              )}
              <div className="text-xs">
                <p className="font-medium text-white">{user.displayName || user.email}</p>
                <p className="text-neutral-400 text-[11px]">
                  {accessToken ? 'Firestore + Google Drive connected' : 'Firestore connected · Click Reconnect Drive for audio'}
                </p>
              </div>
            </div>
          ) : (
            <div className="text-xs text-neutral-400">Sign in with Google to sync your album & Drive audio</div>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              {!accessToken ? (
                <button
                  onClick={handleSignIn}
                  disabled={isSigningIn}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-semibold transition"
                >
                  {isSigningIn ? 'Connecting...' : 'Reconnect Drive'}
                </button>
              ) : (
                !isLocked && (
                  <button
                    onClick={handleAutoMapDriveTracks}
                    disabled={isBatchMapping || files.length === 0}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 rounded-lg text-xs font-semibold transition"
                  >
                    {isBatchMapping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 text-amber-400" />}
                    <span>Auto-Map -1..-9 Files</span>
                  </button>
                )
              )}

              <button
                onClick={handleSignOut}
                className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 px-2.5 py-1.5 rounded-md transition"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign out
              </button>
            </div>
          ) : (
            <button
              onClick={handleSignIn}
              disabled={isSigningIn}
              className="inline-flex items-center gap-2 px-3 py-1.5 bg-white text-neutral-900 rounded-md text-xs font-medium hover:bg-neutral-100 transition shadow-sm disabled:opacity-50"
            >
              {isSigningIn && <Loader2 className="w-4 h-4 animate-spin text-neutral-700" />}
              <span>Sign in with Google</span>
            </button>
          )}
        </div>

        {/* Search */}
        {user && accessToken && !isLocked && (
          <div className="px-6 py-3 border-b border-neutral-800 bg-neutral-900 flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-neutral-400" />
              <input
                type="text"
                placeholder="Search audio by track title or file name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadFiles(searchQuery)}
                className="w-full bg-neutral-950 border border-neutral-700 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400 transition"
              />
            </div>
            <button
              onClick={() => loadFiles(searchQuery)}
              disabled={isLoading}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium rounded-lg transition disabled:opacity-50"
            >
              {isLoading ? 'Searching...' : 'Search'}
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {successMessage && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-xl text-emerald-200 text-xs flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-red-950/40 border border-red-800/60 rounded-xl text-red-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {!user || !accessToken ? (
            <div className="text-center py-10 px-4 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
                <Music className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">
                  {user ? 'Reconnect Google Drive Token' : 'Sign In with Google'}
                </h3>
                <p className="text-xs text-neutral-400 max-w-md mx-auto mt-1 leading-relaxed">
                  {user
                    ? 'Your album metadata is synced via Firestore. Refresh your Drive session to browse or stream Google Drive stems.'
                    : 'Sign in with Google to persist your album across sessions in Firestore and stream audio from Google Drive.'}
                </p>
              </div>
              <button
                onClick={handleSignIn}
                disabled={isSigningIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-neutral-100 text-neutral-900 rounded-xl text-sm font-medium transition shadow-lg"
              >
                {isSigningIn && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{user ? 'Reconnect Google Drive' : 'Sign in with Google'}</span>
              </button>
            </div>
          ) : isLocked ? (
            <div className="py-8 text-center text-xs text-neutral-400">
              Google Drive is connected for playback. This album is finalized and locked.
            </div>
          ) : isLoading ? (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
              <p className="text-xs text-neutral-400">Scanning Google Drive for audio files...</p>
            </div>
          ) : files.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Music className="w-10 h-10 text-neutral-600 mx-auto" />
              <p className="text-sm font-medium text-neutral-300">No audio files found</p>
              <button
                onClick={() => loadFiles('')}
                className="text-xs text-amber-400 hover:text-amber-300 underline"
              >
                Refresh all audio files
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {files.map((file) => {
                const isThisPreviewing = previewFileId === file.id;
                return (
                  <div
                    key={file.id}
                    className="group flex items-center justify-between p-3 rounded-xl bg-neutral-950/60 border border-neutral-800/80 hover:border-neutral-700 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0 pr-3">
                      <button
                        onClick={() => handleTogglePreview(file)}
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition ${
                          isThisPreviewing
                            ? 'bg-amber-500 text-black'
                            : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700 hover:text-white'
                        }`}
                      >
                        {isPreviewLoading && isThisPreviewing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isThisPreviewing ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4 ml-0.5" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{file.name}</p>
                        <p className="text-[11px] text-neutral-500">
                          {formatFileSize(file.size)} · {file.mimeType.replace('audio/', '')}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => handleAssignFile(file)}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold rounded-lg shrink-0 flex items-center gap-1.5 transition"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Select</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {!isLocked && (
            <div className="mt-6 pt-4 border-t border-neutral-800/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-neutral-300">Local Audio Import</span>
                <span className="text-[11px] text-neutral-500">Saved persistently in browser DB</span>
              </div>
              <label className="flex items-center justify-center gap-2 p-3 border border-dashed border-neutral-700 hover:border-amber-400/60 rounded-xl bg-neutral-950/40 hover:bg-neutral-950/80 cursor-pointer transition text-xs text-neutral-400 hover:text-neutral-200">
                <Upload className="w-4 h-4 text-amber-400" />
                <span>Pick an audio file from your computer (.mp3, .wav, .flac)</span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleLocalFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </div>

        <div className="px-6 py-3 bg-neutral-950/80 border-t border-neutral-800 flex items-center justify-between text-xs text-neutral-500">
          <span>Read-only Google Drive access</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
