import {
  HelpCircle,
  Home,
  Info,
  Play,
  RotateCw,
  Settings,
  Shield,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import React from 'react';
import {
  CHROMA_THEMES,
  ChromaTheme,
  DifficultyTier,
  GAME_CONFIG,
} from '../game/constants';
import {RunStats} from '../game/chromaEngine';
import {ChromaEmblemIcon, TrophySvgIcon} from './GameIcons';
import {PWAInstallButton} from './PWAInstallButton';

interface StartOverlayProps {
  bestScore: number;
  difficulty: DifficultyTier;
  stats: RunStats;
  onStart: () => void;
  onOpenSettings: () => void;
  onOpenHowToPlay: () => void;
}

export const StartOverlay: React.FC<StartOverlayProps> = ({
  bestScore,
  difficulty,
  stats,
  onStart,
  onOpenSettings,
  onOpenHowToPlay,
}) => {
  return (
    <div
      data-testid="start-overlay"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-title">
      <div className="w-full max-w-md max-h-[calc(100dvh-24px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto touch-pan-y overscroll-contain flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-4 min-[360px]:p-5 sm:p-6 gap-3 sm:gap-3.5 shadow-2xl">
        <div className="flex flex-col items-center gap-2">
          <ChromaEmblemIcon className="w-14 h-14 min-[360px]:w-16 min-[360px]:h-16 sm:w-20 sm:h-20 [@media(max-height:540px)]:hidden" />
          <h1
            id="start-title"
            className="text-2xl min-[360px]:text-3xl sm:text-4xl font-extrabold tracking-tight text-center text-white"
            style={{fontFamily: GAME_CONFIG.displayFontFamily}}>
            CHROMA SNAKE
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 text-center max-w-xs">
            Evolve the arena across 10 color worlds every 5 fruit. Plays offline anytime.
          </p>
        </div>

        {/* Clean unboxed summary metadata */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-slate-300 tabular-nums">
          <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
            <TrophySvgIcon className="w-4 h-4" />
            Best {bestScore}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="capitalize">Speed: {difficulty}</span>
          {stats.gamesPlayed > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>{stats.gamesPlayed} runs</span>
            </>
          )}
        </div>

        {/* Primary Action */}
        <button
          type="button"
          autoFocus
          data-start="true"
          data-testid="start-button"
          onClick={onStart}
          className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-extrabold text-base sm:text-lg rounded-xl px-4 py-3 transition-colors flex items-center justify-center gap-2 shadow-lg whitespace-nowrap">
          <Play size={20} />
          <span>PLAY GAME</span>
        </button>

        {/* Secondary Actions */}
        <div className="w-full grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap">
            <Settings size={17} />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={onOpenHowToPlay}
            className="min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap">
            <HelpCircle size={17} />
            <span>How to Play</span>
          </button>
        </div>

        <PWAInstallButton variant="full" />

        <p className="text-[11px] text-slate-400 text-center [@media(max-height:480px)]:hidden">
          Arrow Keys / WASD or Swipe anywhere · Space Pause
        </p>
      </div>
    </div>
  );
};

interface PauseMenuOverlayProps {
  sfxMuted: boolean;
  musicMuted: boolean;
  assistOn: boolean;
  onResume: () => void;
  onRestart: () => void;
  onQuitToMenu: () => void;
  onToggleSfx: () => void;
  onToggleMusic: () => void;
  onToggleAssist: () => void;
  onOpenSettings: () => void;
  onOpenHowToPlay: () => void;
}

export const PauseMenuOverlay: React.FC<PauseMenuOverlayProps> = ({
  sfxMuted,
  musicMuted,
  assistOn,
  onResume,
  onRestart,
  onQuitToMenu,
  onToggleSfx,
  onToggleMusic,
  onToggleAssist,
  onOpenSettings,
  onOpenHowToPlay,
}) => {
  return (
    <div
      data-testid="pause-overlay"
      className="fixed inset-0 z-45 flex items-center justify-center bg-slate-950/80 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title">
      <div className="w-full max-w-md max-h-[calc(100dvh-24px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto touch-pan-y overscroll-contain flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-4 min-[360px]:p-5 gap-3 shadow-2xl">
        <h2
          id="pause-title"
          className="text-2xl sm:text-3xl font-extrabold tracking-tight text-center"
          style={{fontFamily: GAME_CONFIG.displayFontFamily}}>
          Game Paused
        </h2>

        <button
          type="button"
          autoFocus
          data-testid="pause-resume-button"
          onClick={onResume}
          className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-base rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 whitespace-nowrap">
          <Play size={18} />
          <span>Resume</span>
        </button>

        <div className="w-full grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="pause-restart-button"
            onClick={onRestart}
            className="min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap">
            <RotateCw size={16} />
            <span>Restart Run</span>
          </button>

          <button
            type="button"
            data-testid="pause-menu-button"
            onClick={onQuitToMenu}
            className="min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap">
            <Home size={16} />
            <span>Main Menu</span>
          </button>

          <button
            type="button"
            onClick={onToggleSfx}
            className="min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap">
            {sfxMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            <span>SFX: {sfxMuted ? 'Off' : 'On'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMusic}
            className="min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap">
            {musicMuted ? <VolumeX size={16} /> : <Zap size={16} />}
            <span>Music: {musicMuted ? 'Off' : 'On'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAssist}
            className={`min-h-[46px] rounded-xl px-3 py-2 font-bold text-xs sm:text-sm border flex items-center justify-center gap-1.5 whitespace-nowrap ${
              assistOn
                ? 'bg-emerald-700 hover:bg-emerald-600 border-emerald-400 text-white'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white'
            }`}>
            <Shield size={16} />
            <span>Assist: {assistOn ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap">
            <Settings size={16} />
            <span>Settings</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenHowToPlay}
          className="w-full min-h-[44px] bg-slate-800/70 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl px-3 py-2 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap">
          <Info size={16} />
          <span>How to Play & Themes</span>
        </button>
      </div>
    </div>
  );
};

interface SettingsOverlayProps {
  difficulty: DifficultyTier;
  sfxMuted: boolean;
  musicMuted: boolean;
  vibrationEnabled: boolean;
  assistOn: boolean;
  onSelectDifficulty: (tier: DifficultyTier) => void;
  onToggleSfx: () => void;
  onToggleMusic: () => void;
  onToggleVibration: () => void;
  onToggleAssist: () => void;
  onClose: () => void;
}

export const SettingsOverlay: React.FC<SettingsOverlayProps> = ({
  difficulty,
  sfxMuted,
  musicMuted,
  vibrationEnabled,
  assistOn,
  onSelectDifficulty,
  onToggleSfx,
  onToggleMusic,
  onToggleVibration,
  onToggleAssist,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-55 flex items-center justify-center bg-slate-950/85 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title">
      <div className="w-full max-w-md max-h-[calc(100dvh-24px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto touch-pan-y overscroll-contain flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-4 min-[360px]:p-5 gap-3.5 shadow-2xl">
        <h2
          id="settings-title"
          className="text-2xl font-extrabold text-center"
          style={{fontFamily: GAME_CONFIG.displayFontFamily}}>
          Settings
        </h2>

        <div className="w-full flex flex-col gap-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Difficulty Speed
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(['easy', 'normal', 'hard'] as DifficultyTier[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => onSelectDifficulty(tier)}
                className={`min-h-[46px] rounded-xl font-bold text-xs sm:text-sm capitalize border transition-colors ${
                  difficulty === tier
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-800 text-white border-slate-600 hover:bg-slate-700'
                }`}>
                {tier}
              </button>
            ))}
          </div>
        </div>

        <div className="w-full flex flex-col gap-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Audio, Controls & Assists
          </span>
          <div className="w-full grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleSfx}
              className="min-h-[46px] bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
              {sfxMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              <span>SFX: {sfxMuted ? 'Off' : 'On'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleMusic}
              className="min-h-[46px] bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
              {musicMuted ? <VolumeX size={15} /> : <Zap size={15} />}
              <span>Music: {musicMuted ? 'Off' : 'On'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleVibration}
              className="min-h-[46px] bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
              <span>Vibrate: {vibrationEnabled ? 'On' : 'Off'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleAssist}
              className={`min-h-[46px] border rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 ${
                assistOn
                  ? 'bg-emerald-700 hover:bg-emerald-600 border-emerald-400 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white'
              }`}>
              <Shield size={15} />
              <span>Assist: {assistOn ? 'On' : 'Off'}</span>
            </button>
          </div>
        </div>

        <PWAInstallButton variant="full" />

        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-base rounded-xl px-4 py-2 flex items-center justify-center gap-2">
          <X size={18} />
          <span>Close</span>
        </button>
      </div>
    </div>
  );
};

interface HowToPlayOverlayProps {
  onClose: () => void;
}

export const HowToPlayOverlay: React.FC<HowToPlayOverlayProps> = ({onClose}) => {
  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/88 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="howto-title">
      <div className="w-full max-w-md max-h-[calc(100dvh-24px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto touch-pan-y overscroll-contain flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-4 min-[360px]:p-5 gap-3.5 shadow-2xl">
        <h2
          id="howto-title"
          className="text-2xl font-extrabold text-center"
          style={{fontFamily: GAME_CONFIG.displayFontFamily}}>
          How to Play
        </h2>

        <div className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3.5 text-xs sm:text-sm text-slate-200 space-y-2">
          <p>
            <strong className="text-amber-300">Steer:</strong> Use{' '}
            <strong>Arrow Keys / WASD</strong> on desktop or{' '}
            <strong>Swipe anywhere</strong> across the screen on mobile.
          </p>
          <p>
            <strong className="text-amber-300">Score & Evolve:</strong> Eat fruit
            orbs to gain points and shift the entire world palette every{' '}
            <strong>5 points</strong>. Avoid the border and your own body.
          </p>
          <p>
            <strong className="text-amber-300">Offline & Updates:</strong> Your
            high score and settings save automatically on your device even
            without internet. Reconnecting to Wi-Fi checks for app updates.
          </p>
        </div>

        <div className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 flex flex-col gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
            10 Color Worlds
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {CHROMA_THEMES.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-600/60"
                style={{backgroundColor: t.bg, color: t.textPrimary}}>
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border"
                  style={{
                    backgroundColor: t.snakeHead,
                    borderColor: t.snakeOutline,
                  }}
                />
                <span className="truncate">
                  {t.minScore}+ {t.name}
                </span>
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-base rounded-xl px-4 py-2 flex items-center justify-center gap-2">
          <X size={18} />
          <span>Close</span>
        </button>
      </div>
    </div>
  );
};

interface EndGameOverlayProps {
  status: 'GAME_OVER' | 'VICTORY';
  score: number;
  bestScore: number;
  snakeLength: number;
  totalCells: number;
  activeTheme: ChromaTheme;
  newBestRun: boolean;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

export const EndGameOverlay: React.FC<EndGameOverlayProps> = ({
  status,
  score,
  bestScore,
  snakeLength,
  totalCells,
  activeTheme,
  newBestRun,
  onPlayAgain,
  onMainMenu,
}) => {
  const isVictory = status === 'VICTORY';

  return (
    <div
      data-testid="endgame-overlay"
      data-status={status}
      className="fixed inset-0 z-45 flex items-center justify-center bg-slate-950/82 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="endgame-title">
      <div className="w-full max-w-md max-h-[calc(100dvh-24px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto touch-pan-y overscroll-contain flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-4 min-[360px]:p-5 sm:p-6 gap-3.5 shadow-2xl">
        <div className="flex items-center gap-2.5">
          {(isVictory || newBestRun) && (
            <TrophySvgIcon className="w-8 h-8 shrink-0" />
          )}
          <h2
            id="endgame-title"
            className={`text-2xl sm:text-3xl font-extrabold text-center ${
              isVictory ? 'text-emerald-400' : 'text-rose-400'
            }`}
            style={{fontFamily: GAME_CONFIG.displayFontFamily}}>
            {isVictory ? 'PERFECT CLEAR!' : 'GAME OVER'}
          </h2>
        </div>

        {newBestRun && (
          <div className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs font-extrabold tracking-wide uppercase">
            New Personal Best!
          </div>
        )}

        {/* Frozen End-of-Run Snapshot */}
        <div className="w-full grid grid-cols-3 gap-2 text-center bg-slate-800 border border-slate-700 rounded-xl p-3 tabular-nums">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase text-slate-400 font-bold">
              Score
            </span>
            <span data-testid="endgame-score" className="text-xl font-extrabold text-white">
              {score}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] uppercase text-slate-400 font-bold">
              Best
            </span>
            <span className="text-xl font-extrabold text-amber-300">
              {bestScore}
            </span>
          </div>
          <div className="flex flex-col items-center">
            <span className="text-[10px] uppercase text-slate-400 font-bold">
              World
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-white mt-1">
              {activeTheme.name}
            </span>
          </div>
        </div>

        <p className="text-xs text-slate-400 tabular-nums">
          Final Length: {snakeLength} / {totalCells} cells
        </p>

        <div className="w-full grid grid-cols-1 gap-2">
          <button
            type="button"
            autoFocus
            data-start="true"
            data-testid="retry-button"
            onClick={onPlayAgain}
            className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-base rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 whitespace-nowrap">
            <RotateCw size={18} />
            <span>{isVictory ? 'PLAY AGAIN' : 'TRY AGAIN'}</span>
          </button>

          <button
            type="button"
            data-testid="endgame-main-menu"
            onClick={onMainMenu}
            className="w-full min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 font-bold text-sm rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 whitespace-nowrap">
            <Home size={18} />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};
