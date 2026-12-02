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
      className="w-full max-w-full flex items-center justify-between gap-3 px-3 sm:px-5 py-1.5 shrink-0 z-10 border-b transition-colors duration-500"
      style={{
        borderColor: theme.surfaceBorder,
        backgroundColor: theme.bg,
        color: theme.textPrimary,
      }}>
      {/* Live Mechanics Readouts: Tabular figures, clean world-matched framing */}
      <div className="flex items-center gap-3 sm:gap-5 min-w-0">
        <div
          className={`flex items-baseline gap-1.5 transition-transform duration-150 ${
            scoreBump ? 'scale-110' : 'scale-100'
          }`}>
          <span
            className="text-[10px] sm:text-xs font-bold uppercase tracking-wider opacity-75"
            style={{color: theme.textSecondary}}>
            Score
          </span>
          <span
            data-testid="hud-score"
            className="text-lg sm:text-2xl font-extrabold tabular-nums leading-none"
            style={{fontFamily: "'JetBrains Mono', monospace"}}>
            {score}
          </span>
        </div>

        <span aria-hidden="true" className="opacity-30 font-bold">
          /
        </span>

        <div className="flex items-center gap-1.5">
          <TrophySvgIcon className="w-4 h-4 shrink-0" />
          <span
            className="text-[10px] sm:text-xs font-bold uppercase tracking-wider opacity-75 max-[380px]:hidden"
            style={{color: theme.textSecondary}}>
            Best
          </span>
          <span
            data-testid="hud-best"
            className="text-base sm:text-xl font-bold tabular-nums leading-none"
            style={{fontFamily: "'JetBrains Mono', monospace"}}>
            {bestScore}
          </span>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold">
          <span aria-hidden="true" className="opacity-30">
            ·
          </span>
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 border"
            style={{
              backgroundColor: theme.snakeHead,
              borderColor: theme.snakeOutline,
            }}
          />
          <span data-testid="hud-theme">{theme.name}</span>
          <span aria-hidden="true" className="opacity-30">
            ·
          </span>
          <span className="capitalize" style={{color: theme.textSecondary}}>
            {difficulty} · {snakeLength}/{totalCells}
          </span>
        </div>

        {/* Compact mobile theme name */}
        <div className="flex sm:hidden items-center gap-1.5 text-xs font-bold truncate">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{backgroundColor: theme.snakeHead}}
          />
          <span className="truncate">{theme.name}</span>
        </div>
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
          className="min-h-[44px] px-3.5 py-2 rounded-xl border-2 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-transform active:scale-95 whitespace-nowrap shrink-0"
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
