import {
  CHROMA_THEMES,
  ChromaTheme,
  DifficultyTier,
  GAME_CONFIG,
} from './constants';

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface GridPoint {
  x: number;
  y: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface RunStats {
  gamesPlayed: number;
  totalFood: number;
  highestThemeIndex: number;
}

export const DIR_DELTA: Record<Direction, GridPoint> = {
  up: {x: 0, y: -1},
  down: {x: 0, y: 1},
  left: {x: -1, y: 0},
  right: {x: 1, y: 0},
};

export const OPPOSITE_DIR: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export const DIR_ANGLE: Record<Direction, number> = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeTickMs(
  difficulty: DifficultyTier,
  score: number,
  assistOn: boolean,
): number {
  const safeScore = Math.max(0, score);
  const scalePerFood = GAME_CONFIG.speedScalePerFoodMs;

  let base: number = GAME_CONFIG.normalBaseTickMs; // 160ms
  let minTick: number = GAME_CONFIG.normalMinTickMs; // 105ms
  let speedFactor = 1.0;

  if (difficulty === 'easy') {
    base = 210;
    minTick = 145;
    speedFactor = 0.9;
  } else if (difficulty === 'hard') {
    base = 120;
    minTick = 80;
    speedFactor = 1.1;
  }

  let tick = Math.max(minTick, base - safeScore * scalePerFood * speedFactor);
  if (assistOn) {
    tick *= 1.15;
  }
  return Math.round(tick);
}

export function detectSwipeDirection(
  dx: number,
  dy: number,
  thresholdPx: number = GAME_CONFIG.swipeThresholdPx,
  dominanceRatio: number = GAME_CONFIG.swipeDominanceRatio,
): Direction | null {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const major = Math.max(absX, absY);
  const minor = Math.min(absX, absY);

  if (major < thresholdPx) {
    return null;
  }
  // Reject ambiguous near-45-degree diagonal finger drift until one axis dominates
  if (minor > 0 && major < minor * dominanceRatio) {
    return null;
  }

  if (absX > absY) {
    return dx > 0 ? 'right' : 'left';
  }
  return dy > 0 ? 'down' : 'up';
}

export function getThemeForScore(score: number): {
  theme: ChromaTheme;
  index: number;
} {
  const perTheme = Math.max(1, GAME_CONFIG.foodPerTheme);
  const safeScore = Math.max(0, Math.floor(score));
  const index = Math.min(
    CHROMA_THEMES.length - 1,
    Math.floor(safeScore / perTheme),
  );
  return {
    theme: CHROMA_THEMES[index],
    index,
  };
}

function parseHexColor(hex: string): [number, number, number] | null {
  const clean = hex.trim();
  if (!clean.startsWith('#')) return null;
  const raw = clean.slice(1);
  if (raw.length === 3) {
    const r = parseInt(raw[0] + raw[0], 16);
    const g = parseInt(raw[1] + raw[1], 16);
    const b = parseInt(raw[2] + raw[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  if (raw.length === 6) {
    const r = parseInt(raw.slice(0, 2), 16);
    const g = parseInt(raw.slice(2, 4), 16);
    const b = parseInt(raw.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  return null;
}

function lerpHex(from: string, to: string, t: number): string {
  const a = parseHexColor(from);
  const b = parseHexColor(to);
  if (!a || !b) return t >= 0.5 ? to : from;
  const clamped = clamp(t, 0, 1);
  const r = Math.round(a[0] + (b[0] - a[0]) * clamped);
  const g = Math.round(a[1] + (b[1] - a[1]) * clamped);
  const bl = Math.round(a[2] + (b[2] - a[2]) * clamped);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

export function interpolateTheme(
  from: ChromaTheme,
  to: ChromaTheme,
  t: number,
): ChromaTheme {
  const p = clamp(t, 0, 1);
  if (p <= 0) return from;
  if (p >= 1) return to;

  return {
    id: p >= 0.5 ? to.id : from.id,
    name: p >= 0.5 ? to.name : from.name,
    minScore: p >= 0.5 ? to.minScore : from.minScore,
    isDark: p >= 0.5 ? to.isDark : from.isDark,
    bg: lerpHex(from.bg, to.bg, p),
    boardBg: lerpHex(from.boardBg, to.boardBg, p),
    boardBorder: lerpHex(from.boardBorder, to.boardBorder, p),
    gridLine: lerpHex(from.gridLine, to.gridLine, p),
    snakeHead: lerpHex(from.snakeHead, to.snakeHead, p),
    snakeBody: lerpHex(from.snakeBody, to.snakeBody, p),
    snakeOutline: lerpHex(from.snakeOutline, to.snakeOutline, p),
    snakeEye: lerpHex(from.snakeEye, to.snakeEye, p),
    food: lerpHex(from.food, to.food, p),
    foodGlow: p >= 0.5 ? to.foodGlow : from.foodGlow,
    foodLeaf: lerpHex(from.foodLeaf, to.foodLeaf, p),
    accent: lerpHex(from.accent, to.accent, p),
    accentText: lerpHex(from.accentText, to.accentText, p),
    textPrimary: lerpHex(from.textPrimary, to.textPrimary, p),
    textSecondary: lerpHex(from.textSecondary, to.textSecondary, p),
    surfaceBg: lerpHex(from.surfaceBg, to.surfaceBg, p),
    surfaceBorder: lerpHex(from.surfaceBorder, to.surfaceBorder, p),
  };
}

export function spawnFoodCell(
  snake: GridPoint[],
  gridSize: number,
  rng: () => number = Math.random,
): GridPoint | null {
  const occupied = new Set<string>();
  for (let i = 0; i < snake.length; i += 1) {
    occupied.add(`${snake[i].x},${snake[i].y}`);
  }

  const emptyCells: GridPoint[] = [];
  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      if (!occupied.has(`${x},${y}`)) {
        emptyCells.push({x, y});
      }
    }
  }

  if (emptyCells.length === 0) return null;
  const idx = Math.min(
    emptyCells.length - 1,
    Math.max(0, Math.floor(rng() * emptyCells.length)),
  );
  return emptyCells[idx];
}

export function enqueueDirection(
  queue: Direction[],
  currentDir: Direction,
  nextDir: Direction,
  maxQueue = 2,
): Direction[] {
  const refDir = queue.length > 0 ? queue[queue.length - 1] : currentDir;
  if (nextDir === refDir || OPPOSITE_DIR[nextDir] === refDir) {
    return queue;
  }
  if (queue.length >= maxQueue) {
    return queue;
  }
  return [...queue, nextDir];
}

export interface EnqueueTurnResult {
  accepted: boolean;
  nextQueue: Direction[];
}

export function tryEnqueueTurn(
  queue: Direction[],
  currentDir: Direction,
  nextDir: Direction,
  maxQueue = 2,
): EnqueueTurnResult {
  const refDir = queue.length > 0 ? queue[queue.length - 1] : currentDir;
  if (OPPOSITE_DIR[nextDir] === refDir) {
    return {accepted: false, nextQueue: queue};
  }
  if (nextDir === refDir) {
    return {accepted: true, nextQueue: queue};
  }
  if (queue.length >= maxQueue) {
    return {accepted: false, nextQueue: queue};
  }
  return {accepted: true, nextQueue: [...queue, nextDir]};
}

export type GestureChannel = 'touch' | 'pointer';

export interface SwipeGestureState {
  activeChannel: GestureChannel | null;
  activeId: number | null;
  anchorX: number;
  anchorY: number;
  lastGestureDir: Direction | null;
}

export interface SwipeGestureConfig {
  thresholdPx: number;
  turnThresholdPx: number;
  dominanceRatio: number;
  turnDominanceRatio: number;
  continueResetPx: number;
}

export const DEFAULT_SWIPE_GESTURE_CONFIG: SwipeGestureConfig = {
  thresholdPx: GAME_CONFIG.swipeThresholdPx,
  turnThresholdPx: GAME_CONFIG.swipeTurnThresholdPx,
  dominanceRatio: GAME_CONFIG.swipeDominanceRatio,
  turnDominanceRatio: 1.3,
  continueResetPx: 12,
};

export function createSwipeGestureState(): SwipeGestureState {
  return {
    activeChannel: null,
    activeId: null,
    anchorX: 0,
    anchorY: 0,
    lastGestureDir: null,
  };
}

export function beginSwipeGesture(
  state: SwipeGestureState,
  channel: GestureChannel,
  id: number,
  x: number,
  y: number,
): SwipeGestureState {
  // Strict multi-touch & cross-channel isolation: ignore secondary touches/pointers
  if (state.activeChannel !== null) {
    return state;
  }
  return {
    activeChannel: channel,
    activeId: id,
    anchorX: x,
    anchorY: y,
    lastGestureDir: null,
  };
}

export function advanceSwipeGesture(
  state: SwipeGestureState,
  channel: GestureChannel,
  id: number,
  cx: number,
  cy: number,
  acceptDirection: (dir: Direction) => boolean,
  config: SwipeGestureConfig = DEFAULT_SWIPE_GESTURE_CONFIG,
): SwipeGestureState {
  if (state.activeChannel !== channel || state.activeId !== id) {
    return state;
  }

  const dx = cx - state.anchorX;
  const dy = cy - state.anchorY;

  if (state.lastGestureDir === null) {
    const dir = detectSwipeDirection(
      dx,
      dy,
      config.thresholdPx,
      config.dominanceRatio,
    );
    if (!dir) {
      return state;
    }
    if (!acceptDirection(dir)) {
      return state;
    }
    return {
      ...state,
      lastGestureDir: dir,
      anchorX: cx,
      anchorY: cy,
    };
  }

  // Advance BOTH anchor coordinates together whenever progress clearly continues
  // along lastGestureDir so natural thumb curvature never accumulates perpendicular drift.
  let along = 0;
  let perp = 0;
  if (state.lastGestureDir === 'right') {
    along = dx;
    perp = Math.abs(dy);
  } else if (state.lastGestureDir === 'left') {
    along = -dx;
    perp = Math.abs(dy);
  } else if (state.lastGestureDir === 'down') {
    along = dy;
    perp = Math.abs(dx);
  } else {
    along = -dy;
    perp = Math.abs(dx);
  }

  if (
    along >= config.continueResetPx &&
    along >= perp * config.dominanceRatio
  ) {
    return {
      ...state,
      anchorX: cx,
      anchorY: cy,
    };
  }

  const turnDir = detectSwipeDirection(
    dx,
    dy,
    config.turnThresholdPx,
    config.turnDominanceRatio,
  );
  if (turnDir && turnDir !== state.lastGestureDir) {
    if (acceptDirection(turnDir)) {
      return {
        ...state,
        lastGestureDir: turnDir,
        anchorX: cx,
        anchorY: cy,
      };
    }
  }

  return state;
}

export function endSwipeGesture(
  state: SwipeGestureState,
  channel: GestureChannel,
  id: number,
  acceptDirection?: (dir: Direction) => boolean,
  endX?: number,
  endY?: number,
  config: SwipeGestureConfig = DEFAULT_SWIPE_GESTURE_CONFIG,
): SwipeGestureState {
  if (state.activeChannel !== channel || state.activeId !== id) {
    return state;
  }
  if (acceptDirection && endX !== undefined && endY !== undefined) {
    advanceSwipeGesture(
      state,
      channel,
      id,
      endX,
      endY,
      acceptDirection,
      config,
    );
  }
  return createSwipeGestureState();
}

export interface TickStepOutcome {
  outcome: 'moved' | 'ate' | 'collision' | 'victory';
  nextSnake: GridPoint[];
  nextDir: Direction;
  remainingQueue: Direction[];
  nextFood: GridPoint | null;
  reason?: 'wall' | 'self';
}

export function stepSnakeTick(
  snake: GridPoint[],
  currentDir: Direction,
  turnQueue: Direction[],
  food: GridPoint,
  gridSize: number,
  rng: () => number = Math.random,
): TickStepOutcome {
  if (snake.length === 0) {
    return {
      outcome: 'collision',
      nextSnake: snake,
      nextDir: currentDir,
      remainingQueue: [],
      nextFood: food,
      reason: 'wall',
    };
  }

  let nextDir = currentDir;
  const remainingQueue = [...turnQueue];
  if (remainingQueue.length > 0) {
    const candidate = remainingQueue.shift()!;
    if (OPPOSITE_DIR[candidate] !== currentDir) {
      nextDir = candidate;
    }
  }

  const delta = DIR_DELTA[nextDir];
  const head = snake[0];
  const nextHead: GridPoint = {
    x: head.x + delta.x,
    y: head.y + delta.y,
  };

  const willEat = nextHead.x === food.x && nextHead.y === food.y;

  const hitsWall =
    nextHead.x < 0 ||
    nextHead.x >= gridSize ||
    nextHead.y < 0 ||
    nextHead.y >= gridSize;

  if (hitsWall) {
    return {
      outcome: 'collision',
      nextSnake: snake,
      nextDir,
      remainingQueue,
      nextFood: food,
      reason: 'wall',
    };
  }

  // Tail moves out of the last cell on the same tick unless eating
  const bodyLimit = willEat ? snake.length : snake.length - 1;
  for (let i = 0; i < bodyLimit; i += 1) {
    if (snake[i].x === nextHead.x && snake[i].y === nextHead.y) {
      return {
        outcome: 'collision',
        nextSnake: snake,
        nextDir,
        remainingQueue,
        nextFood: food,
        reason: 'self',
      };
    }
  }

  const nextSnake = [nextHead, ...snake];
  if (!willEat) {
    nextSnake.pop();
    return {
      outcome: 'moved',
      nextSnake,
      nextDir,
      remainingQueue,
      nextFood: food,
    };
  }

  const totalCells = gridSize * gridSize;
  if (nextSnake.length >= totalCells) {
    return {
      outcome: 'victory',
      nextSnake,
      nextDir,
      remainingQueue,
      nextFood: null,
    };
  }

  const nextFood = spawnFoodCell(nextSnake, gridSize, rng);
  return {
    outcome: nextFood ? 'ate' : 'victory',
    nextSnake,
    nextDir,
    remainingQueue,
    nextFood,
  };
}

export function safeReadStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function safeWriteStorage<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface CanvasPoint {
  x: number;
  y: number;
}

export function interpolateSnakePoints(
  snake: GridPoint[],
  prevSnake: GridPoint[],
  t: number,
  pad: number,
  cellSize: number,
): CanvasPoint[] {
  const pts: CanvasPoint[] = [];
  interpolateSnakePointsInto(pts, snake, prevSnake, t, pad, cellSize);
  return pts;
}

export function interpolateSnakePointsInto(
  out: CanvasPoint[],
  snake: GridPoint[],
  prevSnake: GridPoint[],
  t: number,
  pad: number,
  cellSize: number,
): void {
  const p = clamp(t, 0, 1);
  const len = snake.length;
  out.length = len;
  for (let i = 0; i < len; i += 1) {
    const curr = snake[i];
    const prev =
      prevSnake.length > 0
        ? (prevSnake[Math.min(i, prevSnake.length - 1)] ?? curr)
        : curr;
    const ix = prev.x + (curr.x - prev.x) * p;
    const iy = prev.y + (curr.y - prev.y) * p;
    const px = pad + (ix + 0.5) * cellSize;
    const py = pad + (iy + 0.5) * cellSize;
    if (out[i]) {
      out[i].x = px;
      out[i].y = py;
    } else {
      out[i] = {x: px, y: py};
    }
  }
}

export function interpolateHeadAngle(
  prevDir: Direction,
  currentDir: Direction,
  t: number,
): number {
  const toAngle = DIR_ANGLE[currentDir];
  if (prevDir === currentDir) {
    return toAngle;
  }
  const fromAngle = DIR_ANGLE[prevDir];
  const rawDiff = toAngle - fromAngle;
  const twoPi = Math.PI * 2;
  const shortestDiff =
    (((rawDiff + Math.PI) % twoPi) + twoPi) % twoPi - Math.PI;
  const u = clamp(t * 2.2, 0, 1);
  const eased = u * u * (3 - 2 * u);
  return fromAngle + shortestDiff * eased;
}

export function computeSegmentNodeRadius(
  index: number,
  totalSegments: number,
  cellSize: number,
): number {
  const taper =
    index >= totalSegments - 2
      ? 0.72 + (totalSegments - 1 - index) * 0.14
      : 1;
  return Math.max(2, cellSize * 0.24 * taper);
}
