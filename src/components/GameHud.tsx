import {Menu, Wifi, WifiOff} from 'lucide-react';
import React from 'react';
import {ChromaTheme, DifficultyTier} from '../game/constants';
import {useOnlineStatus} from '../utils/usePWA';
import {TrophySvgIcon} from './GameIcons';

interface GameHudProps {
  score: number;
  bestScore: number;
  snakeLength: number;
  totalCells: number;
  theme: ChromaTheme;
  difficulty: DifficultyTier;
  scoreBump: boolean;
  onOpenMenu: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  score,
  bestScore,
  snakeLength,
  totalCells,
  theme,
  difficulty,
  scoreBump,
  onOpenMenu,
}) => {
  const isOnline = useOnlineStatus();

  return (
    <header
      className="w-full max-w-full flex items-center justify-between gap-2 min-[380px]:gap-3 px-2.5 min-[380px]:px-4 sm:px-5 py-1.5 [@media(max-height:480px)]:py-1 shrink-0 z-10 border-b transition-colors duration-500"
      style={{
        borderColor: theme.surfaceBorder,
        backgroundColor: theme.bg,
        color: theme.textPrimary,
      }}>
      {/* Live Mechanics Readouts: Tabular figures, clean world-matched framing */}
      <div className="flex items-center gap-1.5 min-[360px]:gap-2.5 sm:gap-5 min-w-0 flex-1">
        <div
          className={`flex items-baseline gap-1 min-[360px]:gap-1.5 shrink-0 transition-transform duration-150 ${
            scoreBump ? 'scale-110' : 'scale-100'
          }`}>
          <span
            className="text-[9px] min-[360px]:text-[10px] sm:text-xs font-bold uppercase tracking-wider opacity-75"
            style={{color: theme.textSecondary}}>
            Score
          </span>
          <span
            data-testid="hud-score"
            className="text-base min-[360px]:text-lg sm:text-2xl font-extrabold tabular-nums leading-none"
            style={{fontFamily: "'JetBrains Mono', monospace"}}>
            {score}
          </span>
        </div>

        <span aria-hidden="true" className="opacity-30 font-bold shrink-0">
          /
        </span>

        <div className="flex items-center gap-1 min-[360px]:gap-1.5 shrink-0">
          <TrophySvgIcon className="w-3.5 h-3.5 min-[360px]:w-4 min-[360px]:h-4 shrink-0" />
          <span
            className="text-[10px] sm:text-xs font-bold uppercase tracking-wider opacity-75 max-[399px]:hidden"
            style={{color: theme.textSecondary}}>
            Best
          </span>
          <span
            data-testid="hud-best"
            className="text-sm min-[360px]:text-base sm:text-xl font-bold tabular-nums leading-none"
            style={{fontFamily: "'JetBrains Mono', monospace"}}>
            {bestScore}
          </span>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold min-w-0">
          <span aria-hidden="true" className="opacity-30">
            ·
          </span>
          <span data-testid="hud-theme" className="font-bold truncate">
            {theme.name}
          </span>
          <span aria-hidden="true" className="opacity-30">
            ·
          </span>
          <span
            className="capitalize whitespace-nowrap"
            style={{color: theme.textSecondary}}>
            {difficulty} · {snakeLength}/{totalCells}
          </span>
        </div>

        {/* Compact mobile world name (clean, no dot, gracefully truncates on 320px) */}
        <span
          data-testid="hud-theme-mobile"
          className="sm:hidden text-[11px] min-[360px]:text-xs font-bold truncate min-w-0">
          {theme.name}
        </span>
      </div>

      {/* Right Zone: Connectivity Icon + Menu Action */}
      <div className="flex items-center gap-2 shrink-0">
        <span
          title={isOnline ? 'Online' : 'Offline Mode'}
          aria-label={isOnline ? 'Online' : 'Offline Mode'}
          className="hidden sm:inline-flex items-center gap-1 text-xs font-medium opacity-75">
          {isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
        </span>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Game Menu"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenMenu();
          }}
          className="min-h-[40px] sm:min-h-[44px] [@media(max-height:480px)]:min-h-[36px] px-2.5 min-[360px]:px-3.5 py-1.5 sm:py-2 rounded-xl border-2 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0"
          style={{
            backgroundColor: theme.accent,
            color: theme.accentText,
            borderColor: theme.boardBorder,
          }}>
          <Menu size={16} />
          <span>Menu</span>
        </button>
      </div>
    </header>
  );
};
