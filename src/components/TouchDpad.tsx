import {ChevronDown, ChevronLeft, ChevronRight, ChevronUp} from 'lucide-react';
import React from 'react';
import {Direction} from '../game/chromaEngine';
import {ChromaTheme} from '../game/constants';

interface TouchDpadProps {
  theme: ChromaTheme;
  onSteer: (dir: Direction) => void;
}

export const TouchDpad: React.FC<TouchDpadProps> = ({theme, onSteer}) => {
  const btnStyle: React.CSSProperties = {
    backgroundColor: theme.surfaceBg,
    borderColor: theme.surfaceBorder,
    color: theme.textPrimary,
  };

  const handlePress = (dir: Direction) => (e: React.PointerEvent) => {
    e.preventDefault();
    onSteer(dir);
  };

  return (
    <div
      className="shrink-0 w-full flex items-center justify-center pb-2 pt-1 px-4"
      aria-label="Touch direction pad">
      <div className="grid grid-cols-3 gap-1.5 w-[168px]">
        <div />
        <button
          type="button"
          aria-label="Steer Up"
          onPointerDown={handlePress('up')}
          style={btnStyle}
          className="min-h-[48px] min-w-[48px] rounded-xl border-2 flex items-center justify-center active:scale-95 transition-transform touch-manipulation">
          <ChevronUp size={24} />
        </button>
        <div />

        <button
          type="button"
          aria-label="Steer Left"
          onPointerDown={handlePress('left')}
          style={btnStyle}
          className="min-h-[48px] min-w-[48px] rounded-xl border-2 flex items-center justify-center active:scale-95 transition-transform touch-manipulation">
          <ChevronLeft size={24} />
        </button>
        <button
          type="button"
          aria-label="Steer Down"
          onPointerDown={handlePress('down')}
          style={btnStyle}
          className="min-h-[48px] min-w-[48px] rounded-xl border-2 flex items-center justify-center active:scale-95 transition-transform touch-manipulation">
          <ChevronDown size={24} />
        </button>
        <button
          type="button"
          aria-label="Steer Right"
          onPointerDown={handlePress('right')}
          style={btnStyle}
          className="min-h-[48px] min-w-[48px] rounded-xl border-2 flex items-center justify-center active:scale-95 transition-transform touch-manipulation">
          <ChevronRight size={24} />
        </button>
      </div>
    </div>
  );
};
