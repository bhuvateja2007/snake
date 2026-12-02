// tslint:disable
/* eslint-disable */
import {
  HelpCircle,
  Home,
  Info,
  Menu,
  Play,
  RotateCw,
  Settings,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  CHROMA_THEMES,
  ChromaTheme,
  DifficultyTier,
  getConfig,
  STORAGE_KEYS,
  TOTAL_THEMES,
} from './constants';
import {
  computeTickMs,
  DIR_ANGLE,
  DIR_DELTA,
  Direction,
  FloatingPopup,
  getThemeForScore,
  GridPoint,
  interpolateTheme,
  OPPOSITE_DIR,
  Particle,
  prefersReducedMotion,
  safeReadStorage,
  safeWriteStorage,
  spawnFoodCell,
} from './chromaEngine';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  clamp,
  createFixedStepper,
  drawAsset,
  gameAudio,
  GameState,
  MenuOverlay,
  prepareCanvas,
  useAssets,
  useInput,
  useIsMobile,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
  useRpc,
} from './utils/usePlayground';

const BACKGROUND_MUSIC_URL = 'assets/audio/arcade_bgm.mp3';

const ASSETS_MANIFEST: Record<string, string> = {
  best_trophy: 'assets/images/best_trophy_icon.png',
  chroma_emblem: 'assets/images/chroma_emblem.png',
};

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

export interface TouchState {
  usingTouch: boolean;
}

const isCoarsePointer = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches ?? false);

const createTouchState = (usingTouch = isCoarsePointer()): TouchState => ({
  usingTouch,
});

function useTouchMode(touch: React.MutableRefObject<TouchState>): boolean {
  const [showTouchControls, setShowTouchControls] = useState(isCoarsePointer);
  useEffect(() => {
    touch.current.usingTouch = isCoarsePointer();
    const onPointerDown = (e: PointerEvent) => {
      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      touch.current.usingTouch = isTouch;
      setShowTouchControls(isTouch);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.isComposing ||
        e.keyCode === 229 ||
        el?.isContentEditable ||
        el?.closest?.('input, textarea, select')
      ) {
        return;
      }
      if (
        e.key === 'Unidentified' ||
        e.key.startsWith('AudioVolume') ||
        e.key.startsWith('Media')
      ) {
        return;
      }
      touch.current.usingTouch = false;
      setShowTouchControls(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [touch]);
  return showTouchControls;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stepperRef = useRef<ReturnType<typeof createFixedStepper>>();
  const isMobile = useIsMobile();

  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');

  // --- ASSETS ---
  const {assets, isReady: assetsReady} = useAssets(ASSETS_MANIFEST);

  const canvasWidth = getConfig('baseCanvasWidth') as number;
  const canvasHeight = getConfig('baseCanvasHeight') as number;

  if (!stepperRef.current) {
    const stepMs = getConfig('stepMs');
    const maxSubSteps = getConfig('maxSubSteps');
    stepperRef.current = createFixedStepper(stepMs, maxSubSteps);
  }

  // Load Google Font for distinctive modern-vector typography
  useEffect(() => {
    const id = 'chroma-snake-fonts';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@600;700&family=Space+Grotesk:wght@500;700;800&display=swap';
    document.head.appendChild(link);
  }, []);

  // --- PERSISTENT PREFERENCES ---
  const [bestScore, setBestScore] = useState<number>(() =>
    Math.max(0, Number(safeReadStorage(STORAGE_KEYS.bestScore, 0)) || 0),
  );
  const [difficulty, setDifficulty] = useState<DifficultyTier>(() => {
    const saved = safeReadStorage<string>(STORAGE_KEYS.difficulty, 'normal');
    return saved === 'easy' || saved === 'hard' ? saved : 'normal';
  });
  const [vibrationEnabled, setVibrationEnabled] = useState<boolean>(() =>
    Boolean(safeReadStorage(STORAGE_KEYS.vibrationEnabled, true)),
  );
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => {
    const muted = Boolean(safeReadStorage(STORAGE_KEYS.sfxMuted, false));
    gameAudio.setMuted(muted);
    return muted;
  });
  const [musicMuted, setMusicMuted] = useState<boolean>(() =>
    Boolean(safeReadStorage(STORAGE_KEYS.musicMuted, false)),
  );
  const [assistOn, setAssistOn] = useState<boolean>(false);

  // Sync audio default volume from config
  useEffect(() => {
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
  }, []);

  // --- OVERLAY / MODAL STATE ---
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [themeToast, setThemeToast] = useState<{
    name: string;
    accent: string;
    accentText: string;
  } | null>(null);
  const [scoreBump, setScoreBump] = useState(false);
  const [newBestRun, setNewBestRun] = useState(false);
  const [snakeLengthUi, setSnakeLengthUi] = useState(
    getConfig('initialSnakeLength'),
  );

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      assetsReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = Math.min(initialLevel, TOTAL_THEMES);
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const isGameMenuOpenRef = useRef(isGameMenuOpen);
  isGameMenuOpenRef.current = isGameMenuOpen;
  const isHowToPlayOpenRef = useRef(isHowToPlayOpen);
  isHowToPlayOpenRef.current = isHowToPlayOpen;
  const isSettingsOpenRef = useRef(isSettingsOpen);
  isSettingsOpenRef.current = isSettingsOpen;
  const difficultyRef = useRef(difficulty);
  difficultyRef.current = difficulty;
  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;
  const vibrationRef = useRef(vibrationEnabled);
  vibrationRef.current = vibrationEnabled;
  const bestScoreRef = useRef(bestScore);
  bestScoreRef.current = bestScore;

  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);
  void showTouchControls;

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey =
      gameState.status !== 'START' ||
      isGameMenuOpen ||
      isHowToPlayOpen ||
      isSettingsOpen;
    (window as CustomWindow).canHandleBackKey = canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status, isGameMenuOpen, isHowToPlayOpen, isSettingsOpen]);

  // --- SIMULATION REFS (60fps zero-react-rerender simulation state) ---
  const snakeRef = useRef<GridPoint[]>([]);
  const prevSnakeRef = useRef<GridPoint[]>([]);
  const dirRef = useRef<Direction>('right');
  const turnQueueRef = useRef<Direction[]>([]);
  const foodRef = useRef<GridPoint>({x: 14, y: 10});
  const tickAccumMsRef = useRef(0);
  const currentTickMsRef = useRef(120);
  const launchGraceRef = useRef(0);
  const dyingTimerRef = useRef(0);
  const shakeTimerRef = useRef(0);
  const crashFlashRef = useRef(0);
  const assistGraceUsedRef = useRef(false);
  const scoreRef = useRef(startScore);
  const elapsedTimeRef = useRef(0);

  // Theme interpolation refs
  const activeThemeIdxRef = useRef(getThemeForScore(startScore).index);
  const themeFromRef = useRef<ChromaTheme>(getThemeForScore(startScore).theme);
  const themeToRef = useRef<ChromaTheme>(getThemeForScore(startScore).theme);
  const themeFadeProgressRef = useRef(1);
  const blendedThemeRef = useRef<ChromaTheme>(
    getThemeForScore(startScore).theme,
  );

  // VFX refs
  const particlesRef = useRef<Particle[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const toastTimeoutRef = useRef<number | null>(null);
  const bumpTimeoutRef = useRef<number | null>(null);

  const inputRef = useInput(canvasRef, true, {
    width: canvasWidth,
    height: canvasHeight,
  });

  const triggerHaptic = useCallback((pattern: number | number[]) => {
    if (!vibrationRef.current) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Ignore unsupported environments
    }
  }, []);

  const showThemeBanner = useCallback((theme: ChromaTheme) => {
    if (toastTimeoutRef.current !== null) {
      window.clearTimeout(toastTimeoutRef.current);
    }
    setThemeToast({
      name: theme.name,
      accent: theme.accent,
      accentText: theme.accentText,
    });
    toastTimeoutRef.current = window.setTimeout(() => {
      setThemeToast(null);
      toastTimeoutRef.current = null;
    }, 2200);
  }, []);

  const clearRunTimers = useCallback(() => {
    if (toastTimeoutRef.current !== null) {
      window.clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = null;
    }
    if (bumpTimeoutRef.current !== null) {
      window.clearTimeout(bumpTimeoutRef.current);
      bumpTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => () => clearRunTimers(), [clearRunTimers]);

  // Seed initial board visuals even on START screen
  const seedBoardState = useCallback((scoreValue: number) => {
    const gridSize = getConfig('gridSize');
    const initialLen = Math.max(2, getConfig('initialSnakeLength'));
    const cy = Math.floor(gridSize / 2);
    const headX = Math.max(initialLen, Math.floor(gridSize * 0.35));
    const initialSnake: GridPoint[] = [];
    for (let i = 0; i < initialLen; i += 1) {
      initialSnake.push({x: headX - i, y: cy});
    }
    snakeRef.current = initialSnake;
    prevSnakeRef.current = initialSnake.map((p) => ({...p}));
    dirRef.current = 'right';
    turnQueueRef.current = [];
    foodRef.current = spawnFoodCell(initialSnake, gridSize) ?? {
      x: Math.min(gridSize - 2, headX + 5),
      y: cy,
    };
    tickAccumMsRef.current = 0;
    currentTickMsRef.current = computeTickMs(
      difficultyRef.current,
      scoreValue,
      assistOnRef.current,
    );
    dyingTimerRef.current = 0;
    shakeTimerRef.current = 0;
    crashFlashRef.current = 0;
    assistGraceUsedRef.current = false;
    particlesRef.current = [];
    popupsRef.current = [];
    scoreRef.current = scoreValue;
    setSnakeLengthUi(initialSnake.length);

    const {theme, index} = getThemeForScore(scoreValue);
    activeThemeIdxRef.current = index;
    themeFromRef.current = theme;
    themeToRef.current = theme;
    themeFadeProgressRef.current = 1;
    blendedThemeRef.current = theme;
  }, []);

  useEffect(() => {
    seedBoardState(startScore);
  }, [seedBoardState, startScore]);

  // Starts a run cleanly
  const startRun = useCallback(
    (level: number, score: number) => {
      clearRunTimers();
      setThemeToast(null);
      setScoreBump(false);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsSettingsOpen(false);

      const safeScore = Math.max(0, score);
      const {index} = getThemeForScore(safeScore);
      const derivedLevel = Math.max(level, index + 1);

      levelStartScoreRef.current = safeScore;
      prevLevelRef.current = derivedLevel;
      runWonRef.current = false;
      setNewBestRun(false);

      seedBoardState(safeScore);
      launchGraceRef.current = getConfig('launchGraceSec');

      setGameState({
        status: 'PLAYING',
        level: derivedLevel,
        score: safeScore,
      });

      gameAudio.playConfirmSelect();
      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk, clearRunTimers, seedBoardState],
  );

  const initGame = useCallback(() => {
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current);
    } else {
      startRun(1, 0);
    }
  }, [startRun, persistenceEnabled]);

  const resetGame = useCallback(() => {
    startRun(1, 0);
  }, [startRun]);

  const quitToMenu = useCallback(() => {
    clearRunTimers();
    setThemeToast(null);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsSettingsOpen(false);
    seedBoardState(0);
    setGameState({
      status: 'START',
      score: 0,
      level: 1,
    });
    gameAudio.playCrispClick();
  }, [clearRunTimers, seedBoardState]);

  // --- PLAYGROUND SDK LIFECYCLE ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Report pause state when Game Menu opens/closes during PLAYING
  useEffect(() => {
    if (gameState.status === 'PLAYING' && sdk?.pauseStateChanged) {
      sdk.pauseStateChanged(isGameMenuOpen || isHowToPlayOpen || isSettingsOpen);
    }
  }, [isGameMenuOpen, isHowToPlayOpen, isSettingsOpen, gameState.status, sdk]);

  // Victory & Defeat sound stingers (must be placed AFTER gameState declaration)
  useEffect(() => {
    if (gameState.status === 'GAME_OVER') {
      gameAudio.playDefeatMotif();
    } else if (gameState.status === 'VICTORY') {
      gameAudio.playVictoryFanfare();
    }
  }, [gameState.status]);

  // Auto-start when ?autoplay is in URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  // Queue a direction cleanly into the 2-step turn buffer
  const queueDirection = useCallback((nextDir: Direction) => {
    if (
      gameStateRef.current.status !== 'PLAYING' ||
      isGameMenuOpenRef.current ||
      isHowToPlayOpenRef.current ||
      isSettingsOpenRef.current ||
      dyingTimerRef.current > 0
    ) {
      return;
    }

    const queue = turnQueueRef.current;
    const referenceDir =
      queue.length > 0 ? queue[queue.length - 1] : dirRef.current;

    // Release launch grace early once the player steers after a brief buffer
    if (launchGraceRef.current > 0) {
      if (OPPOSITE_DIR[nextDir] !== dirRef.current) {
        launchGraceRef.current = 0;
      }
    }

    if (nextDir === referenceDir || OPPOSITE_DIR[nextDir] === referenceDir) {
      return;
    }
    if (queue.length < 2) {
      queue.push(nextDir);
    }
  }, []);

  // Responsive 4-way swipe detector anywhere on the play surface (zero virtual arrow buttons)
  useEffect(() => {
    let activePointerId: number | null = null;
    let x0 = 0;
    let y0 = 0;
    let turnedInGesture = false;

    const onPointerDown = (e: PointerEvent) => {
      if (
        gameStateRef.current.status !== 'PLAYING' ||
        isGameMenuOpenRef.current ||
        isHowToPlayOpenRef.current ||
        isSettingsOpenRef.current
      ) {
        return;
      }
      const target = e.target as Element | null;
      if (
        target?.closest(
          'header, button, [data-overlay-container], [data-playground-modal]',
        )
      ) {
        return;
      }
      if (activePointerId !== null && !e.isPrimary) return;
      activePointerId = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      turnedInGesture = false;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      if (
        gameStateRef.current.status !== 'PLAYING' ||
        isGameMenuOpenRef.current ||
        isHowToPlayOpenRef.current ||
        isSettingsOpenRef.current
      ) {
        return;
      }
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      const threshold = turnedInGesture
        ? getConfig('swipeThresholdPx') + 8
        : getConfig('swipeThresholdPx');

      if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;

      const dir: Direction =
        Math.abs(dx) > Math.abs(dy)
          ? dx > 0
            ? 'right'
            : 'left'
          : dy > 0
            ? 'down'
            : 'up';

      queueDirection(dir);
      // Reset anchor so quick multi-turn swipes (e.g., Up -> Left) work in one fluid gesture
      x0 = e.clientX;
      y0 = e.clientY;
      turnedInGesture = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === activePointerId) {
        activePointerId = null;
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [queueDirection]);

  // Keyboard directional edge input, Space pause toggle, and Escape menu toggle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const key = e.key;
      const code = e.code;

      // Escape key closes sub-modals first, or toggles Game Menu / returns to START
      if (key === 'Escape' || code === 'Escape') {
        if (isHowToPlayOpenRef.current) {
          e.preventDefault();
          setIsHowToPlayOpen(false);
          gameAudio.playCrispClick();
          return;
        }
        if (isSettingsOpenRef.current) {
          e.preventDefault();
          setIsSettingsOpen(false);
          gameAudio.playCrispClick();
          return;
        }
        const status = gameStateRef.current.status;
        if (status === 'PLAYING') {
          e.preventDefault();
          setIsGameMenuOpen((prev) => !prev);
          gameAudio.playCrispClick();
          return;
        }
        if (status === 'GAME_OVER' || status === 'VICTORY') {
          e.preventDefault();
          quitToMenu();
          return;
        }
        if (status === 'START') {
          exitChat({}).catch(() => {});
          return;
        }
      }

      // Space pauses/resumes during active gameplay (when no sub-modal is open)
      if (
        (key === ' ' || code === 'Space') &&
        gameStateRef.current.status === 'PLAYING' &&
        !isHowToPlayOpenRef.current &&
        !isSettingsOpenRef.current
      ) {
        if (!isGameMenuOpenRef.current) {
          e.preventDefault();
          setIsGameMenuOpen(true);
          gameAudio.playCrispClick();
          return;
        }
      }

      // Active directional controls (active across all devices every frame)
      if (
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current &&
        !isHowToPlayOpenRef.current &&
        !isSettingsOpenRef.current
      ) {
        if (key === 'ArrowUp' || key === 'w' || key === 'W' || code === 'KeyW') {
          e.preventDefault();
          if (!e.repeat) queueDirection('up');
        } else if (
          key === 'ArrowDown' ||
          key === 's' ||
          key === 'S' ||
          code === 'KeyS'
        ) {
          e.preventDefault();
          if (!e.repeat) queueDirection('down');
        } else if (
          key === 'ArrowLeft' ||
          key === 'a' ||
          key === 'A' ||
          code === 'KeyA'
        ) {
          e.preventDefault();
          if (!e.repeat) queueDirection('left');
        } else if (
          key === 'ArrowRight' ||
          key === 'd' ||
          key === 'D' ||
          code === 'KeyD'
        ) {
          e.preventDefault();
          if (!e.repeat) queueDirection('right');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [queueDirection, quitToMenu, exitChat]);

  // Auto-pause when tab/app becomes hidden (GDD Fairness Tools)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (
        document.hidden &&
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current
      ) {
        setIsGameMenuOpen(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Spawn food-eat or collision particle burst
  const spawnBurst = useCallback(
    (gridX: number, gridY: number, color: string, count: number) => {
      const gridSize = getConfig('gridSize');
      const pad = 28;
      const cellSize = (canvasWidth - pad * 2) / gridSize;
      const cx = pad + (gridX + 0.5) * cellSize;
      const cy = pad + (gridY + 0.5) * cellSize;
      const reduced = prefersReducedMotion();
      const total = reduced ? Math.min(4, count) : count;

      for (let i = 0; i < total; i += 1) {
        const angle = (Math.PI * 2 * i) / total + (Math.random() - 0.5) * 0.4;
        const speed = 70 + Math.random() * 140;
        particlesRef.current.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 3.5 + Math.random() * 4,
          color,
          alpha: 1,
          life: 0,
          maxLife: 0.38 + Math.random() * 0.18,
        });
      }
    },
    [canvasWidth],
  );

  // --- MAIN FIXED-STEP UPDATE ---
  const update = (deltaTime: number) => {
    elapsedTimeRef.current += deltaTime;

    // Advance theme cross-fade smoothly even across states
    if (themeFadeProgressRef.current < 1) {
      const fadeSec = prefersReducedMotion()
        ? 0.01
        : Math.max(0.05, getConfig('themeTransitionSec'));
      themeFadeProgressRef.current = Math.min(
        1,
        themeFadeProgressRef.current + deltaTime / fadeSec,
      );
      blendedThemeRef.current = interpolateTheme(
        themeFromRef.current,
        themeToRef.current,
        themeFadeProgressRef.current,
      );
    }

    // Update particles & floating popups
    if (particlesRef.current.length > 0) {
      const nextParticles: Particle[] = [];
      for (let i = 0; i < particlesRef.current.length; i += 1) {
        const p = particlesRef.current[i];
        p.life += deltaTime;
        if (p.life < p.maxLife) {
          p.x += p.vx * deltaTime;
          p.y += p.vy * deltaTime;
          p.vx *= 0.92;
          p.vy *= 0.92;
          p.alpha = 1 - p.life / p.maxLife;
          nextParticles.push(p);
        }
      }
      particlesRef.current = nextParticles;
    }

    if (popupsRef.current.length > 0) {
      const nextPopups: FloatingPopup[] = [];
      for (let i = 0; i < popupsRef.current.length; i += 1) {
        const pop = popupsRef.current[i];
        pop.life += deltaTime;
        if (pop.life < pop.maxLife) {
          pop.y -= 42 * deltaTime;
          nextPopups.push(pop);
        }
      }
      popupsRef.current = nextPopups;
    }

    if (shakeTimerRef.current > 0) {
      shakeTimerRef.current = Math.max(0, shakeTimerRef.current - deltaTime);
    }
    if (crashFlashRef.current > 0) {
      crashFlashRef.current = Math.max(0, crashFlashRef.current - deltaTime * 3);
    }

    // Freeze simulation if not actively playing or paused by menu/modals
    if (
      gameStateRef.current.status !== 'PLAYING' ||
      isGameMenuOpenRef.current ||
      isHowToPlayOpenRef.current ||
      isSettingsOpenRef.current
    ) {
      return;
    }

    // Handle crash impact pause before Game Over screen
    if (dyingTimerRef.current > 0) {
      dyingTimerRef.current -= deltaTime;
      if (dyingTimerRef.current <= 0) {
        dyingTimerRef.current = 0;
        setGameState((prev) => ({...prev, status: 'GAME_OVER'}));
      }
      return;
    }

    // Brief post-start READY launch gap before auto-moving
    if (launchGraceRef.current > 0) {
      launchGraceRef.current = Math.max(0, launchGraceRef.current - deltaTime);
      return;
    }

    // Keep inputRef read so gamepad/helper polling remains clean
    const input = inputRef.current;
    void input;

    const tickMs = computeTickMs(
      difficultyRef.current,
      scoreRef.current,
      assistOnRef.current,
    );
    currentTickMsRef.current = tickMs;
    tickAccumMsRef.current += deltaTime * 1000;

    const gridSize = getConfig('gridSize');

    while (tickAccumMsRef.current >= tickMs) {
      tickAccumMsRef.current -= tickMs;

      const snake = snakeRef.current;
      if (snake.length === 0) break;

      if (turnQueueRef.current.length > 0) {
        const nextTurn = turnQueueRef.current.shift()!;
        if (OPPOSITE_DIR[nextTurn] !== dirRef.current) {
          dirRef.current = nextTurn;
        }
      }

      const delta = DIR_DELTA[dirRef.current];
      const head = snake[0];
      const nextHead: GridPoint = {
        x: head.x + delta.x,
        y: head.y + delta.y,
      };

      const food = foodRef.current;
      const willEat = nextHead.x === food.x && nextHead.y === food.y;

      const hitsWall =
        nextHead.x < 0 ||
        nextHead.x >= gridSize ||
        nextHead.y < 0 ||
        nextHead.y >= gridSize;

      // Tail moves out on the same tick unless eating
      const bodyLimit = willEat ? snake.length : snake.length - 1;
      let hitsSelf = false;
      for (let i = 0; i < bodyLimit; i += 1) {
        if (snake[i].x === nextHead.x && snake[i].y === nextHead.y) {
          hitsSelf = true;
          break;
        }
      }

      if (hitsWall || hitsSelf) {
        // Assist mode gives 1 grace tick if unused so player has one beat to steer clear
        if (assistOnRef.current && !assistGraceUsedRef.current) {
          assistGraceUsedRef.current = true;
          tickAccumMsRef.current = 0;
          break;
        }

        // Trigger impact juice & Game Over after brief flash
        dyingTimerRef.current = prefersReducedMotion() ? 0.05 : 0.28;
        shakeTimerRef.current = prefersReducedMotion() ? 0 : 0.32;
        crashFlashRef.current = 1;
        spawnBurst(head.x, head.y, blendedThemeRef.current.food, 16);
        gameAudio.playMeleePunch();
        triggerHaptic([30, 40, 30]);
        tickAccumMsRef.current = 0;
        break;
      }

      assistGraceUsedRef.current = false;

      // Snapshot previous segment coordinates for smooth sub-tick interpolation
      prevSnakeRef.current = snake.map((p) => ({...p}));

      const nextSnake = [nextHead, ...snake];
      if (!willEat) {
        nextSnake.pop();
      }
      snakeRef.current = nextSnake;

      if (willEat) {
        const nextScore = scoreRef.current + 1;
        scoreRef.current = nextScore;
        setSnakeLengthUi(nextSnake.length);

        // Personal Best check
        if (nextScore > bestScoreRef.current) {
          bestScoreRef.current = nextScore;
          setBestScore(nextScore);
          setNewBestRun(true);
          safeWriteStorage(STORAGE_KEYS.bestScore, nextScore);
        }

        // Score HUD bump
        setScoreBump(true);
        if (bumpTimeoutRef.current !== null) {
          window.clearTimeout(bumpTimeoutRef.current);
        }
        bumpTimeoutRef.current = window.setTimeout(() => {
          setScoreBump(false);
          bumpTimeoutRef.current = null;
        }, 180);

        // Theme evolution check (every 5 points)
        const {theme: nextTheme, index: nextIdx} = getThemeForScore(nextScore);
        const themeChanged = nextIdx > activeThemeIdxRef.current;
        if (themeChanged) {
          activeThemeIdxRef.current = nextIdx;
          themeFromRef.current = blendedThemeRef.current;
          themeToRef.current = nextTheme;
          themeFadeProgressRef.current = 0;
          showThemeBanner(nextTheme);
          gameAudio.playPowerupChime();
        } else {
          gameAudio.playCoinPickup();
        }

        triggerHaptic(12);

        // Food pop particles + floating +1
        const pad = 28;
        const cellSize = (canvasWidth - pad * 2) / gridSize;
        spawnBurst(food.x, food.y, blendedThemeRef.current.food, 12);
        popupsRef.current.push({
          x: pad + (food.x + 0.5) * cellSize,
          y: pad + (food.y + 0.3) * cellSize,
          text: '+1',
          color: nextTheme.textPrimary,
          life: 0,
          maxLife: 0.65,
        });

        const nextLevel = Math.min(TOTAL_THEMES, nextIdx + 1);
        const totalCells = gridSize * gridSize;

        if (nextSnake.length >= totalCells) {
          // Perfect Clear Victory! Set VICTORY directly without LEVEL_COMPLETE.
          spawnBurst(nextHead.x, nextHead.y, nextTheme.accent, 28);
          setGameState({
            status: 'VICTORY',
            score: nextScore,
            level: nextLevel,
          });
          tickAccumMsRef.current = 0;
          break;
        } else {
          const nextFood = spawnFoodCell(nextSnake, gridSize);
          if (nextFood) {
            foodRef.current = nextFood;
          }
          setGameState((prev) => ({
            ...prev,
            score: nextScore,
            level: nextLevel,
          }));
        }
      }
    }
  };

  // --- CANVAS RENDERER ---
  const draw = (ctx: CanvasRenderingContext2D) => {
    prepareCanvas(ctx, canvasWidth, canvasHeight);
    const theme = blendedThemeRef.current;
    const gridSize = getConfig('gridSize');
    const pad = 28;
    const boardSize = canvasWidth - pad * 2;
    const cellSize = boardSize / gridSize;
    const reduced = prefersReducedMotion();

    // 1. Outer Arena Background
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    ctx.save();

    // Screen shake during crash impact
    if (shakeTimerRef.current > 0 && !reduced) {
      const mag = (shakeTimerRef.current / 0.32) * 8;
      const sx = (Math.random() - 0.5) * 2 * mag;
      const sy = (Math.random() - 0.5) * 2 * mag;
      ctx.translate(sx, sy);
    }

    // 2. Board Shadow & Surface
    ctx.save();
    ctx.shadowColor = theme.isDark
      ? 'rgba(0, 0, 0, 0.45)'
      : 'rgba(15, 23, 42, 0.12)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    drawRoundedRectPath(ctx, pad, pad, boardSize, boardSize, 18);
    ctx.fillStyle = theme.boardBg;
    ctx.fill();
    ctx.restore();

    // Clip grid lines inside rounded board
    ctx.save();
    drawRoundedRectPath(ctx, pad, pad, boardSize, boardSize, 18);
    ctx.clip();

    // 3. Subtle Grid Lines
    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < gridSize; i += 1) {
      const pos = Math.round(pad + i * cellSize) + 0.5;
      ctx.moveTo(pos, pad);
      ctx.lineTo(pos, pad + boardSize);
      ctx.moveTo(pad, pos);
      ctx.lineTo(pad + boardSize, pos);
    }
    ctx.stroke();

    // Subtle decorative emblem watermark on START screen
    if (gameStateRef.current.status === 'START' && assets['chroma_emblem']) {
      ctx.save();
      ctx.globalAlpha = 0.08;
      const emblemAspect = getConfig('assetChromaEmblemAspectRatio');
      const emblemH = boardSize * 0.42;
      const emblemW = emblemH * emblemAspect;
      drawAsset(
        ctx,
        assets['chroma_emblem'],
        pad + (boardSize - emblemW) / 2,
        pad + (boardSize - emblemH) / 2,
        emblemW,
        emblemH,
        () => {},
      );
      ctx.restore();
    }

    // 4. Food Orb with glow, leaf, and non-color sparkle cue
    const food = foodRef.current;
    if (food) {
      const fx = pad + (food.x + 0.5) * cellSize;
      const fy = pad + (food.y + 0.5) * cellSize;
      const pulse = reduced
        ? 1
        : 1 + 0.08 * Math.sin(elapsedTimeRef.current * 5.2);
      const baseR = Math.max(4, cellSize * 0.34 * pulse);

      // Soft outer glow
      const glowR = Math.max(0, baseR * 1.9);
      const glowGrad = ctx.createRadialGradient(
        fx,
        fy,
        Math.max(0, baseR * 0.2),
        fx,
        fy,
        glowR,
      );
      glowGrad.addColorStop(0, theme.foodGlow);
      glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(fx, fy, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Main berry orb
      ctx.fillStyle = theme.food;
      ctx.beginPath();
      ctx.arc(fx, fy, baseR, 0, Math.PI * 2);
      ctx.fill();

      // Crisp dark/theme outline for high contrast
      ctx.strokeStyle = theme.snakeOutline;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Specular highlight arc
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(
        fx - baseR * 0.32,
        fy - baseR * 0.32,
        Math.max(1, baseR * 0.24),
        0,
        Math.PI * 2,
      );
      ctx.fill();

      // Small angled leaf accent
      ctx.save();
      ctx.translate(fx + baseR * 0.2, fy - baseR * 0.78);
      ctx.rotate(-0.45);
      ctx.fillStyle = theme.foodLeaf;
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        Math.max(1, baseR * 0.38),
        Math.max(1, baseR * 0.2),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();

      // Rotating 4-point sparkle (distinct silhouette cue)
      if (!reduced) {
        const sparkAngle = elapsedTimeRef.current * 2.2;
        const sx = fx + baseR * 0.92 * Math.cos(sparkAngle);
        const sy = fy + baseR * 0.92 * Math.sin(sparkAngle);
        ctx.strokeStyle = theme.textPrimary;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx - 3.5, sy);
        ctx.lineTo(sx + 3.5, sy);
        ctx.moveTo(sx, sy - 3.5);
        ctx.lineTo(sx, sy + 3.5);
        ctx.stroke();
      }
    }

    // 5. Interpolated Vector Serpent
    const snake = snakeRef.current;
    const prevSnake = prevSnakeRef.current;
    if (snake.length > 0) {
      const canInterp =
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current &&
        !isHowToPlayOpenRef.current &&
        !isSettingsOpenRef.current &&
        dyingTimerRef.current <= 0 &&
        launchGraceRef.current <= 0 &&
        prevSnake.length > 0;

      const t = canInterp
        ? clamp(tickAccumMsRef.current / Math.max(1, currentTickMsRef.current), 0, 1)
        : 1;

      const pts: {x: number; y: number}[] = [];
      for (let i = 0; i < snake.length; i += 1) {
        const curr = snake[i];
        const prev = prevSnake[Math.min(i, prevSnake.length - 1)] ?? curr;
        const ix = prev.x + (curr.x - prev.x) * t;
        const iy = prev.y + (curr.y - prev.y) * t;
        pts.push({
          x: pad + (ix + 0.5) * cellSize,
          y: pad + (iy + 0.5) * cellSize,
        });
      }

      // Draw continuous outlined serpent spine
      if (pts.length > 1) {
        // Outer outline stroke
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = theme.snakeOutline;
        ctx.lineWidth = cellSize * 0.82;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();

        // Inner colored body stroke
        ctx.strokeStyle = theme.snakeBody;
        ctx.lineWidth = cellSize * 0.68;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();

        // Subtle rhythmic segment nodes along the spine
        for (let i = pts.length - 1; i >= 1; i -= 1) {
          const taper =
            i >= pts.length - 2 ? 0.72 + (pts.length - 1 - i) * 0.14 : 1;
          const segR = Math.max(2, cellSize * 0.24 * taper);
          ctx.fillStyle =
            i % 2 === 0 ? theme.snakeHead : theme.snakeBody;
          ctx.globalAlpha = 0.35;
          ctx.beginPath();
          ctx.arc(pts[i].x, pts[i].y, segR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Draw expressive Snake Head with food-tracking eyes
      const headPt = pts[0];
      const headAngle = DIR_ANGLE[dirRef.current];
      const foodPxX = pad + (food.x + 0.5) * cellSize;
      const foodPxY = pad + (food.y + 0.5) * cellSize;
      const lookAngle = Math.atan2(foodPxY - headPt.y, foodPxX - headPt.x);

      ctx.save();
      ctx.translate(headPt.x, headPt.y);
      ctx.rotate(headAngle);

      const hw = cellSize * 0.92;
      const hh = cellSize * 0.86;
      drawRoundedRectPath(ctx, -hw / 2, -hh / 2, hw, hh, hh * 0.44);
      ctx.fillStyle = theme.snakeHead;
      ctx.fill();
      ctx.strokeStyle = theme.snakeOutline;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Eyes positioned forward on head
      const eyeOffsetX = hw * 0.16;
      const eyeOffsetY = hh * 0.24;
      const eyeRadius = Math.max(2, cellSize * 0.14);
      const pupilRadius = Math.max(1.2, eyeRadius * 0.55);

      // Compute pupil offset in head-local coordinates so eyes track the food orb
      const localLookAngle = lookAngle - headAngle;
      const pupilShift = eyeRadius * 0.32;
      const px = Math.cos(localLookAngle) * pupilShift;
      const py = Math.sin(localLookAngle) * pupilShift;

      for (const side of [-1, 1]) {
        ctx.fillStyle = theme.snakeEye;
        ctx.beginPath();
        ctx.arc(eyeOffsetX, side * eyeOffsetY, eyeRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = theme.snakeOutline;
        ctx.beginPath();
        ctx.arc(
          eyeOffsetX + px,
          side * eyeOffsetY + py,
          pupilRadius,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      ctx.restore();
    }

    // 6. Particles & Floating Popups
    for (let i = 0; i < particlesRef.current.length; i += 1) {
      const p = particlesRef.current[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0, p.radius), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < popupsRef.current.length; i += 1) {
      const pop = popupsRef.current[i];
      const alpha = 1 - pop.life / pop.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `800 ${Math.round(cellSize * 0.58)}px 'Space Grotesk', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    // Crash flash overlay inside board
    if (crashFlashRef.current > 0) {
      ctx.fillStyle = `rgba(239, 68, 68, ${(crashFlashRef.current * 0.28).toFixed(3)})`;
      ctx.fillRect(pad, pad, boardSize, boardSize);
    }

    ctx.restore(); // End board clip

    // 7. Crisp Lethal Arena Border
    drawRoundedRectPath(ctx, pad, pad, boardSize, boardSize, 18);
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.restore(); // End shake transform
  };

  // --- GAME LOOP (Empty deps, ref-cached update/draw) ---
  const updateRef = useRef(update);
  const drawRef = useRef(draw);
  updateRef.current = update;
  drawRef.current = draw;

  useEffect(() => {
    let raf = 0;
    const loop = (time: number) => {
      stepperRef.current?.(time, (dt) => updateRef.current(dt));
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) drawRef.current(ctx);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const currentThemeData = getThemeForScore(gameState.score);
  const activeTheme = currentThemeData.theme;
  const totalCells = getConfig('gridSize') * getConfig('gridSize');
  const isMusicPlaying =
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isSettingsOpen;

  const trophyAspect = getConfig('assetBestTrophyAspectRatio');
  const emblemAspect = getConfig('assetChromaEmblemAspectRatio');

  const toggleSfx = () => {
    const nextMuted = gameAudio.toggleMute();
    setSfxMuted(nextMuted);
    safeWriteStorage(STORAGE_KEYS.sfxMuted, nextMuted);
    if (!nextMuted) gameAudio.playCrispClick();
  };

  const toggleMusic = () => {
    const nextMuted = !musicMuted;
    setMusicMuted(nextMuted);
    safeWriteStorage(STORAGE_KEYS.musicMuted, nextMuted);
    gameAudio.playCrispClick();
  };

  const toggleVibration = () => {
    const next = !vibrationEnabled;
    setVibrationEnabled(next);
    safeWriteStorage(STORAGE_KEYS.vibrationEnabled, next);
    gameAudio.playCrispClick();
    if (next) triggerHaptic(15);
  };

  const selectDifficulty = (tier: DifficultyTier) => {
    setDifficulty(tier);
    safeWriteStorage(STORAGE_KEYS.difficulty, tier);
    gameAudio.playCrispClick();
  };

  return (
    <div
      className="fixed inset-0 overflow-hidden touch-none flex flex-col select-none transition-colors duration-500"
      style={{
        backgroundColor: activeTheme.bg,
        color: activeTheme.textPrimary,
        fontFamily: getConfig('fontFamily'),
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}>
      {!assetsReady && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 text-white">
          <div className="text-lg font-bold tracking-wide">
            Loading Chroma Snake...
          </div>
        </div>
      )}

      <BackgroundMusic
        url={BACKGROUND_MUSIC_URL}
        isPlaying={isMusicPlaying}
        isMuted={musicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* Dedicated Single Top HUD Header */}
      <header
        className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 shrink-0 z-10 border-b transition-colors duration-500"
        style={{
          borderColor: activeTheme.pillBorder,
          backgroundColor: activeTheme.bg,
        }}>
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {/* Score Pill */}
          <div
            className={`px-2 py-0.5 rounded-full border text-[11px] sm:text-xs font-bold whitespace-nowrap flex items-center gap-1 transition-transform duration-150 ${
              scoreBump ? 'scale-110' : 'scale-100'
            }`}
            style={{
              backgroundColor: activeTheme.pillBg,
              borderColor: activeTheme.pillBorder,
              fontFamily: "'JetBrains Mono', monospace",
            }}>
            <span>Score:</span>
            <span>{gameState.score}</span>
          </div>

          {/* Best Score Pill with Trophy Asset */}
          <div
            className="px-2 py-0.5 rounded-full border text-[11px] sm:text-xs font-bold whitespace-nowrap flex items-center gap-1"
            style={{
              backgroundColor: activeTheme.pillBg,
              borderColor: activeTheme.pillBorder,
              fontFamily: "'JetBrains Mono', monospace",
            }}>
            <img
              src="assets/images/best_trophy_icon.png"
              alt="Best"
              style={{height: '14px', width: `${14 * trophyAspect}px`}}
              className="object-contain shrink-0"
            />
            <span className="max-[400px]:hidden">Best:</span>
            <span>{bestScore}</span>
          </div>

          {/* Active Theme Pill */}
          <div
            className="px-2 py-0.5 rounded-full border text-[11px] sm:text-xs font-bold whitespace-nowrap flex items-center gap-1.5"
            style={{
              backgroundColor: activeTheme.pillBg,
              borderColor: activeTheme.pillBorder,
            }}>
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border"
              style={{
                backgroundColor: activeTheme.snakeHead,
                borderColor: activeTheme.snakeOutline,
              }}
            />
            <span className="max-[400px]:hidden opacity-75">Theme:</span>
            <span>{activeTheme.name}</span>
          </div>

          {/* Board Fill / Difficulty Pill (hidden on ultra-narrow 360px phones) */}
          <div
            className="max-[400px]:hidden px-2 py-0.5 rounded-full border text-[10px] sm:text-xs font-semibold whitespace-nowrap capitalize"
            style={{
              backgroundColor: activeTheme.pillBg,
              borderColor: activeTheme.pillBorder,
              color: activeTheme.textSecondary,
            }}>
            {difficulty} • {snakeLengthUi}/{totalCells}
          </div>
        </div>

        {/* Top-Right Reserved Exclusively for Menu Button */}
        <button
          type="button"
          aria-label="Open Game Menu"
          onClick={() => {
            gameAudio.playCrispClick();
            setIsGameMenuOpen(true);
          }}
          className="shrink-0 min-h-[40px] sm:min-h-[44px] px-3 py-1 rounded-lg border font-bold text-xs flex items-center gap-1.5 transition-transform active:scale-95"
          style={{
            backgroundColor: activeTheme.accent,
            color: activeTheme.accentText,
            borderColor: activeTheme.boardBorder,
          }}>
          <Menu size={16} />
          <span>Menu</span>
        </button>
      </header>

      {/* Playable Square Canvas Area */}
      {assetsReady && (
        <main
          className="flex-1 w-full min-h-0 relative flex items-center justify-center p-1.5 sm:p-3"
          style={{containerType: 'size'}}>
          <canvas
            ref={canvasRef}
            width={canvasWidth}
            height={canvasHeight}
            style={{
              aspectRatio: `${canvasWidth} / ${canvasHeight}`,
              width: 'min(100cqw, 100cqh)',
            }}
            className="h-auto max-w-full max-h-full block rounded-2xl touch-none"
          />

          {/* Non-blocking Theme Shift Toast */}
          {themeToast && gameState.status === 'PLAYING' && (
            <div
              className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full shadow-lg border font-extrabold text-xs sm:text-sm tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-bounce"
              style={{
                backgroundColor: themeToast.accent,
                color: themeToast.accentText,
                borderColor: 'rgba(255,255,255,0.35)',
              }}>
              <Sparkles size={15} />
              <span>NEW THEME: {themeToast.name.toUpperCase()}</span>
            </div>
          )}

          {/* Non-blocking Post-Start READY Beat */}
          {gameState.status === 'PLAYING' &&
            launchGraceRef.current > 0 &&
            !isGameMenuOpen && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <div
                  className="px-4 py-2 rounded-2xl border-2 shadow-xl font-extrabold text-sm sm:text-base tracking-wider uppercase"
                  style={{
                    backgroundColor: activeTheme.accent,
                    color: activeTheme.accentText,
                    borderColor: activeTheme.boardBorder,
                  }}>
                  {isMobile
                    ? 'Swipe Anywhere to Steer'
                    : 'Ready — Arrows / WASD'}
                </div>
              </div>
            )}
        </main>
      )}

      {/* START SCREEN */}
      {gameState.status === 'START' && !autoStartPending && assetsReady && (
          <MenuOverlay tone="neutral" zIndex={40} autoFocus={!isSettingsOpen && !isHowToPlayOpen}>
            <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
              {/* Emblem & Title */}
              <div className="flex flex-col items-center gap-2 [@media(max-height:450px)]:gap-1">
                <img
                  src="assets/images/chroma_emblem.png"
                  alt="Chroma Snake Emblem"
                  style={{height: '68px', width: `${68 * emblemAspect}px`}}
                  className="object-contain [@media(max-height:450px)]:hidden drop-shadow-md"
                />
                <h1 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black tracking-tight text-center text-white">
                  CHROMA SNAKE
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 text-center line-clamp-2 [@media(max-height:450px)]:hidden">
                  Grow longer and evolve the world through 10 vibrant color
                  themes every 5 points.
                </p>
              </div>

              {/* Best Score & Difficulty Badge Row */}
              <div className="flex flex-wrap items-center justify-center gap-2 [@media(max-height:450px)]:hidden">
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-xs font-bold text-amber-300">
                  <img
                    src="assets/images/best_trophy_icon.png"
                    alt="Best Trophy"
                    style={{height: '16px', width: `${16 * trophyAspect}px`}}
                    className="object-contain"
                  />
                  <span>Best: {bestScore}</span>
                </div>
                <div className="px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 capitalize">
                  Speed: {difficulty}
                </div>
              </div>

              {/* Primary CTA placed ABOVE secondary controls */}
              <button
                type="button"
                onClick={initGame}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm rounded-xl px-4 py-2.5 [@media(max-height:450px)]:py-2 transition-colors flex items-center justify-center gap-2 shadow-lg">
                <Play size={20} />
                <span>PLAY GAME</span>
              </button>

              {/* Secondary Grid */}
              <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsSettingsOpen(true);
                  }}
                  className="min-h-[48px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-sm flex items-center justify-center gap-1.5">
                  <Settings size={17} />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsHowToPlayOpen(true);
                  }}
                  className="min-h-[48px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-sm flex items-center justify-center gap-1.5">
                  <HelpCircle size={17} />
                  <span>How to Play</span>
                </button>
              </div>

              <p className="text-[11px] text-slate-400 text-center [@media(max-height:450px)]:hidden">
                Arrow Keys / WASD or Swipe anywhere to steer • Space to Pause
              </p>
            </div>
          </MenuOverlay>
        )}

      {/* GAME MENU / PAUSE OVERLAY */}
      {isGameMenuOpen && (
        <MenuOverlay tone="neutral" zIndex={45} autoFocus={!isHowToPlayOpen && !isSettingsOpen}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2 className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl leading-tight font-black tracking-tight text-center">
              Game Menu
            </h2>

            {/* Row 1: ONLY Resume is full-width */}
            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsGameMenuOpen(false);
              }}
              className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm rounded-xl px-4 py-2.5 [@media(max-height:450px)]:py-2 flex items-center justify-center gap-2">
              <Play size={18} />
              <span>Resume</span>
            </button>

            {/* Rows 2-4: 2-column grid for all secondary actions */}
            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsGameMenuOpen(false);
                  startRun(
                    gameStateRef.current.level,
                    levelStartScoreRef.current,
                  );
                }}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <RotateCw size={16} />
                <span>Try Level Again</span>
              </button>

              <button
                type="button"
                onClick={quitToMenu}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <Home size={16} />
                <span>Quit to Menu</span>
              </button>

              <button
                type="button"
                onClick={toggleSfx}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                {sfxMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                <span>SFX: {sfxMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={toggleMusic}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                {musicMuted ? <VolumeX size={16} /> : <Zap size={16} />}
                <span>Music: {musicMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAssistOn((prev) => !prev);
                }}
                className={`min-h-[48px] rounded-xl px-3 py-2 font-bold text-xs sm:text-sm border flex items-center justify-center gap-1.5 ${
                  assistOn
                    ? 'bg-emerald-700 hover:bg-emerald-600 border-emerald-400 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white'
                }`}>
                <Shield size={16} />
                <span>Assist: {assistOn ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-xl px-3 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <Info size={16} />
                <span>How to Play</span>
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* SETTINGS SUB-MODAL */}
      {isSettingsOpen && (
        <MenuOverlay tone="neutral" zIndex={55}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-2 shadow-2xl">
            <h2 className="text-2xl [@media(max-height:450px)]:text-xl font-black text-center">
              Settings
            </h2>

            {/* Difficulty Selector */}
            <div className="w-full flex flex-col gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Difficulty Speed
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['easy', 'normal', 'hard'] as DifficultyTier[]).map(
                  (tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => selectDifficulty(tier)}
                      className={`min-h-[48px] rounded-xl font-bold text-xs sm:text-sm capitalize border transition-colors ${
                        difficulty === tier
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-slate-800 text-white border-slate-600 hover:bg-slate-700'
                      }`}>
                      {tier}
                    </button>
                  ),
                )}
              </div>
            </div>

            {/* Audio & Haptics */}
            <div className="w-full grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={toggleSfx}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl px-2 py-2 font-bold text-xs flex items-center justify-center gap-1">
                <span>SFX: {sfxMuted ? 'Off' : 'On'}</span>
              </button>
              <button
                type="button"
                onClick={toggleMusic}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl px-2 py-2 font-bold text-xs flex items-center justify-center gap-1">
                <span>Music: {musicMuted ? 'Off' : 'On'}</span>
              </button>
              <button
                type="button"
                onClick={toggleVibration}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl px-2 py-2 font-bold text-xs flex items-center justify-center gap-1">
                <span>Vibrate: {vibrationEnabled ? 'On' : 'Off'}</span>
              </button>
            </div>

            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsSettingsOpen(false);
              }}
              className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base rounded-xl px-4 py-2 flex items-center justify-center gap-2">
              <X size={18} />
              <span>Close</span>
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* HOW TO PLAY SUB-MODAL (heavily dims underlying Game Menu) */}
      {isHowToPlayOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/75 pointer-events-none"
            style={{zIndex: 58}}
          />
          <MenuOverlay tone="neutral" zIndex={60}>
            <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-2 shadow-2xl">
              <h2 className="text-2xl [@media(max-height:450px)]:text-xl font-black text-center">
                How to Play
              </h2>

              <div className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-xs sm:text-sm text-slate-200 flex flex-col gap-2">
                <p>
                  <strong className="text-amber-300">Steer:</strong> Use{' '}
                  <strong>Arrow Keys / WASD</strong> or{' '}
                  <strong>Swipe anywhere</strong> on the board to turn cleanly.
                </p>
                <p>
                  <strong className="text-amber-300">Goal:</strong> Eat fruit
                  orbs to grow longer, score points, and avoid hitting the outer
                  arena border or your own body. Fill all 400 cells for a
                  Perfect Clear!
                </p>
                <p>
                  <strong className="text-amber-300">Pause:</strong> Press{' '}
                  <strong>Space</strong>, <strong>Esc</strong>, or tap{' '}
                  <strong>Menu</strong>.
                </p>
              </div>

              {/* 10-Theme Progression Chips */}
              <div className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 flex flex-col gap-1.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Color Theme Evolution (Every 5 Food)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CHROMA_THEMES.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border border-slate-600"
                      style={{backgroundColor: t.bg, color: t.textPrimary}}>
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{backgroundColor: t.snakeHead}}
                      />
                      {t.minScore}+ {t.name}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                autoFocus
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(false);
                }}
                className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base rounded-xl px-4 py-2 flex items-center justify-center gap-2">
                <X size={18} />
                <span>Close</span>
              </button>
            </div>
          </MenuOverlay>
        </>
      )}

      {/* GAME OVER & VICTORY OVERLAY */}
      {(gameState.status === 'GAME_OVER' || gameState.status === 'VICTORY') && (
        <MenuOverlay
          tone={gameState.status === 'VICTORY' ? 'victory' : 'danger'}
          zIndex={45}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="flex items-center gap-2">
              {(gameState.status === 'VICTORY' || newBestRun) && (
                <img
                  src="assets/images/best_trophy_icon.png"
                  alt="Trophy"
                  style={{height: '32px', width: `${32 * trophyAspect}px`}}
                  className="object-contain shrink-0"
                />
              )}
              <h2
                className={`text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-black text-center ${
                  gameState.status === 'VICTORY'
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}>
                {gameState.status === 'VICTORY' ? 'PERFECT CLEAR!' : 'GAME OVER'}
              </h2>
            </div>

            {newBestRun && (
              <div className="px-3 py-0.5 rounded-full bg-amber-400 text-slate-950 text-xs font-black tracking-wide uppercase">
                New Personal Best!
              </div>
            )}

            {/* Summary Stats */}
            <div className="w-full grid grid-cols-3 gap-2 text-center bg-slate-800 border border-slate-700 rounded-xl p-2.5 [@media(max-height:450px)]:p-1.5">
              <div className="flex flex-col">
                <span className="text-[10px] uppercase text-slate-400 font-bold">
                  Score
                </span>
                <span className="text-lg sm:text-xl font-black text-white">
                  {gameState.score}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] uppercase text-slate-400 font-bold">
                  Best
                </span>
                <span className="text-lg sm:text-xl font-black text-amber-300">
                  {bestScore}
                </span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[10px] uppercase text-slate-400 font-bold">
                  Theme
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1 mt-0.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                    style={{backgroundColor: activeTheme.snakeHead}}
                  />
                  {activeTheme.name}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                data-testid="start-button"
                onClick={
                  gameState.status === 'VICTORY' ? resetGame : initGame
                }
                className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base rounded-xl px-4 py-2.5 flex items-center justify-center gap-2">
                <RotateCw size={18} />
                <span>
                  {gameState.status === 'VICTORY' ? 'PLAY AGAIN' : 'TRY AGAIN'}
                </span>
              </button>

              <button
                type="button"
                onClick={quitToMenu}
                className="w-full min-h-[48px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 font-bold text-sm rounded-xl px-4 py-2.5 flex items-center justify-center gap-2">
                <Home size={18} />
                <span>Main Menu</span>
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}
    </div>
  );
}
