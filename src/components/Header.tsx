import React from 'react';
import { User } from 'firebase/auth';
import { FolderOpen, Lock, LogOut } from 'lucide-react';
import { Album } from '../types/album';

interface HeaderProps {
  album: Album;
  currentView: 'player' | 'maker';
  onSwitchView: (view: 'player' | 'maker') => void;
  user: User | null;
  hasDriveStems: boolean;
  accessToken: string | null;
  onOpenDriveModal: () => void;
  onSignOut: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  album,
  currentView,
  onSwitchView,
  user,
  hasDriveStems,
  accessToken,
  onOpenDriveModal,
  onSignOut,
}) => {
  const isLocked = Boolean(album.isLocked);

  return (
    <header className="w-full bg-neutral-950/85 border-b border-neutral-800/80 backdrop-blur-xl sticky top-0 z-30 px-4 sm:px-6 py-3">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 font-display">
            Multiplex
          </span>
          <span className="hidden sm:inline text-xs text-neutral-500 truncate max-w-[260px]">
            {album.title} · {album.artist}
          </span>
        </div>

        {/* Zone 2: Clean Text Navigation (Album Studio hidden permanently once locked) */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          {!isLocked ? (
            <>
              <button
                onClick={() => onSwitchView('player')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b-2 ${
                  currentView === 'player'
                    ? 'text-white border-amber-400'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                Player
              </button>
              <button
                onClick={() => onSwitchView('maker')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b-2 ${
                  currentView === 'maker'
                    ? 'text-white border-amber-400'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                Album Studio
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-neutral-400 whitespace-nowrap shrink-0">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Finalized Album Edition</span>
            </span>
          )}
          <a
            href="/"
            className="whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b-2 border-transparent text-neutral-400 hover:text-amber-300"
          >
            Radio View
          </a>
        </nav>

        {/* Zone 3: Primary Action (Cloud / Google Drive Connection) */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <div className="flex items-center gap-2.5">
              {(!isLocked || (hasDriveStems && !accessToken)) && (
                <button
                  onClick={onOpenDriveModal}
                  className="px-3.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700/80 rounded-lg text-xs font-medium transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                  <span>{hasDriveStems && !accessToken ? 'Reconnect Drive' : 'Drive Library'}</span>
                </button>
              )}

              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full border border-neutral-700 shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">
                  {user.displayName?.[0] || 'U'}
                </div>
              )}

              <button
                onClick={onSignOut}
                className="p-1.5 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 rounded-lg transition"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenDriveModal}
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Sign In & Sync</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
