import React, { useState } from 'react';
import {
  Archive,
  FolderOpen,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Music,
  ArrowRight,
  Download,
} from 'lucide-react';
import {
  importFromZipFile,
  importFromDirectoryFiles,
  exportAlbumToYaml,
  BatchImportResult,
} from '../services/batchImporter';
import { Album } from '../types/album';

interface BatchImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  album: Album;
  onApplyImport: (imported: BatchImportResult) => void;
}

export const BatchImportModal: React.FC<BatchImportModalProps> = ({
  isOpen,
  onClose,
  album,
  onApplyImport,
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [importResult, setImportResult] = useState<BatchImportResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'import' | 'yaml'>('import');

  if (!isOpen) return null;

  const handleZipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const result = await importFromZipFile(file);
      setImportResult(result);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to extract zip file.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDirectoryChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const result = await importFromDirectoryFiles(files);
      setImportResult(result);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to process directory files.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmApply = () => {
    if (!importResult) return;
    onApplyImport(importResult);
    onClose();
  };

  const handleDownloadYaml = () => {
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-4xl bg-neutral-900 border border-neutral-700/80 rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-neutral-100">
        <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/70">
          <div className="flex items-center gap-2.5">
            <Archive className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-wide text-white">
                Batch Audio & Folder Importer
              </h2>
              <p className="text-xs text-neutral-400">
                Map 1 to 9 parallel variations per track from a folder or .zip using -1 through -9 suffixes.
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

        <div className="px-6 py-2.5 border-b border-neutral-800 bg-neutral-950/40 flex items-center gap-2">
          <button
            onClick={() => setActiveTab('import')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'import' ? 'bg-neutral-800 text-amber-300 shadow' : 'text-neutral-400 hover:text-white'
            }`}
          >
            Folder / Zip Import
          </button>
          <button
            onClick={() => setActiveTab('yaml')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'yaml' ? 'bg-neutral-800 text-purple-300 shadow' : 'text-neutral-400 hover:text-white'
            }`}
          >
            YAML Configuration
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {errorMessage && (
            <div className="p-3 bg-red-950/50 border border-red-800 rounded-xl text-red-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {activeTab === 'import' ? (
            <div className="space-y-6">
              {!importResult ? (
                <>
                  <div className="p-4 rounded-2xl bg-neutral-950/60 border border-neutral-800/80 space-y-2 text-xs">
                    <h3 className="font-bold text-amber-400 flex items-center gap-1.5">
                      <Music className="w-4 h-4" /> Recommended Folder Structure (0-PREVIEWS + 1..N Tracks)
                    </h3>
                    <p className="text-neutral-300 leading-relaxed">
                      Add a <code className="text-amber-300 bg-neutral-900 px-1 py-0.5 rounded">0-PREVIEWS/</code> folder to automatically name each album variation (<code className="text-amber-300 bg-neutral-900 px-1 py-0.5 rounded">-1</code> through <code className="text-amber-300 bg-neutral-900 px-1 py-0.5 rounded">-9</code>) across every song:
                    </p>
                    <pre className="p-3 rounded-xl bg-black font-mono text-[11px] text-neutral-300 overflow-x-auto border border-neutral-800">
{`MULTIPLEX_AUDIO/
├── 0-PREVIEWS/
│   ├── meanwhile-1.mp3
│   ├── blind_love_atheist-2.mp3
│   └── entropy_&_atrophy-3.mp3
├── 1-song_title/
│   ├── song_title-1.mp3
│   ├── song_title-2.mp3
│   └── song_title-3.mp3
└── 2-another_song/ ... (up to -9)`}
                    </pre>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="p-6 rounded-2xl border-2 border-dashed border-neutral-700 hover:border-amber-400/80 bg-neutral-950/40 hover:bg-neutral-950/80 cursor-pointer transition flex flex-col items-center justify-center text-center space-y-3 group">
                      <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
                        <Archive className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white group-hover:text-amber-300 transition">
                          Upload Zipped Archive (.zip)
                        </h4>
                        <p className="text-xs text-neutral-400 mt-1">
                          Audio stems are saved persistently in IndexedDB
                        </p>
                      </div>
                      <span className="px-3 py-1 bg-neutral-800 text-neutral-200 text-xs font-medium rounded-lg">
                        Select .zip File
                      </span>
                      <input
                        type="file"
                        accept=".zip,application/zip"
                        onChange={handleZipFileChange}
                        className="hidden"
                      />
                    </label>

                    <label className="p-6 rounded-2xl border-2 border-dashed border-neutral-700 hover:border-purple-400/80 bg-neutral-950/40 hover:bg-neutral-950/80 cursor-pointer transition flex flex-col items-center justify-center text-center space-y-3 group">
                      <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center">
                        <FolderOpen className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white group-hover:text-purple-300 transition">
                          Select Local Folder
                        </h4>
                        <p className="text-xs text-neutral-400 mt-1">
                          Pick your entire album folder from disk
                        </p>
                      </div>
                      <span className="px-3 py-1 bg-neutral-800 text-neutral-200 text-xs font-medium rounded-lg">
                        Browse Folder...
                      </span>
                      <input
                        type="file"
                        // @ts-expect-error webkitdirectory is standard in Chromium/modern browsers
                        webkitdirectory="true"
                        directory="true"
                        multiple
                        onChange={handleDirectoryChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-emerald-950/30 border border-emerald-800/60 rounded-2xl">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      <div>
                        <h3 className="text-sm font-bold text-emerald-200">
                          Parsed {importResult.tracks.length} Tracks
                        </h3>
                        <p className="text-xs text-neutral-400">
                          {importResult.albumTitle || album.title} · {importResult.artist || album.artist}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => setImportResult(null)}
                      className="text-xs text-neutral-400 hover:text-white underline"
                    >
                      Choose another folder
                    </button>
                  </div>

                  {importResult.detectedStyleKeys && importResult.detectedStyleKeys.length > 0 && importResult.styles && (
                    <div className="p-3.5 bg-neutral-950/80 border border-amber-500/30 rounded-2xl space-y-2">
                      <p className="text-[11px] font-mono text-amber-400 uppercase tracking-wider">
                        Album Variation Names Detected from 0-PREVIEWS
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {importResult.detectedStyleKeys.map((sk) => {
                          const s = importResult.styles?.[sk];
                          if (!s) return null;
                          return (
                            <span
                              key={sk}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-900 border border-neutral-700 text-xs text-white"
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: s.theme.primaryHex }}
                              />
                              <span className="font-mono text-[10px] text-neutral-400">-{sk.slice(1)}</span>
                              <span className="font-semibold">{s.name}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {importResult.tracks.map((t) => (
                      <div
                        key={t.id}
                        className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-6 h-6 rounded bg-neutral-800 text-amber-400 font-mono font-bold flex items-center justify-center tabular-nums">
                            {String(t.trackNumber).padStart(2, '0')}
                          </span>
                          <span className="font-bold text-white">{t.title}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {t.activeVariations.map((vk) => {
                            const styleName = importResult.styles?.[vk]?.name;
                            return (
                              <span
                                key={vk}
                                className="px-2 py-0.5 rounded text-[10px] font-mono bg-neutral-800 text-amber-300 tabular-nums"
                                title={styleName || `Variation ${vk.slice(1)}`}
                              >
                                -{vk.slice(1)} {styleName && importResult.detectedStyleKeys?.includes(vk) ? `· ${styleName}` : '✓'}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 flex items-center justify-end gap-3">
                    <button
                      onClick={onClose}
                      className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleConfirmApply}
                      className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold rounded-xl flex items-center gap-2 transition"
                    >
                      <span>Apply Tracks to Album</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {isProcessing && (
                <div className="py-12 text-center space-y-3">
                  <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
                  <p className="text-xs text-neutral-300">Extracting audio stems & persisting to IndexedDB...</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">YAML Album Configuration</h3>
                  <p className="text-xs text-neutral-400">
                    Export <code className="text-amber-300">album.yaml</code> for permanent archiving.
                  </p>
                </div>

                <button
                  onClick={handleDownloadYaml}
                  className="px-3.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-neutral-700 transition"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>Download album.yaml</span>
                </button>
              </div>

              <pre className="p-4 rounded-2xl bg-black border border-neutral-800 font-mono text-[11px] text-neutral-300 overflow-x-auto max-h-80 leading-relaxed">
                {exportAlbumToYaml(album)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
