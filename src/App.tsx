import {Sparkles} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ConnectivityBanner} from './components/ConnectivityBanner';
import {GameHud} from './components/GameHud';
import {
  EndGameOverlay,
  HowToPlayOverlay,
  PauseMenuOverlay,
  SettingsOverlay,
  StartOverlay,
} from './components/GameOverlays';
import {
  advanceSwipeGesture,
  beginSwipeGesture,
  CanvasPoint,
  clamp,
  computeSegmentNodeRadius,
  computeTickMs,
  createSwipeGestureState,
  DEFAULT_SWIPE_GESTURE_CONFIG,
  Direction,
  endSwipeGesture,
  FloatingPopup,
  getThemeForScore,
  GridPoint,
  interpolateHeadAngle,
  interpolateSnakePointsInto,
  interpolateTheme,
  OPPOSITE_DIR,
  Particle,
  RunStats,
  safeReadStorage,
  safeWriteStorage,
  spawnFoodCell,
  stepSnakeTick,
  SwipeGestureState,
  tryEnqueueTurn,
} from './game/chromaEngine';
import {
  ChromaTheme,
  DifficultyTier,
  GAME_CONFIG,
  getConfig,
  STORAGE_KEYS,
} from './game/constants';
import {
  computeOptimalBackingSize,
  detectDeviceCapabilities,
  getQualitySettings,
  QualitySettings,
  QualityTier,
  quantizeFadeStep,
  resolveQualityTier,
  stepDownQualityTier,
} from './game/qualityProfile';
import {
  advanceDeathTimer,
  canPauseRun,
  canSteerRun,
  canStepSimulation,
  createRunLifecycleState,
  EndOutcome,
  forceFinishDying,
  RunLifecycleState,
  StartOrigin,
  tryBeginCollisionDeath,
  tryCompleteVictory,
  tryExitToMenu,
  tryRecordSessionOutcome,
  tryStartRun,
} from './game/runLifecycle';
import {gameAudio} from './utils/gameAudio';

type GameStatus = 'START' | 'PLAYING' | 'GAME_OVER' | 'VICTORY';

interface GameState {
  status: GameStatus;
  score: number;
  level: number;
}

interface BurstRing {
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

function prepareCanvas(
  ctx: CanvasRenderingContext2D,
  logicalWidth: number,
  logicalHeight: number,
  cssWidth: number,
  cssHeight: number,
  maxDpr: number,
): number {
  const deviceDpr = window.devicePixelRatio || 1;
  const {width: targetW, height: targetH} = computeOptimalBackingSize(
    cssWidth,
    cssHeight,
    deviceDpr,
    maxDpr,
    logicalWidth,
    logicalHeight,
  );
  if (ctx.canvas.width !== targetW || ctx.canvas.height !== targetH) {
    ctx.canvas.width = targetW;
    ctx.canvas.height = targetH;
  }
  const scaleX = targetW / logicalWidth;
  const scaleY = targetH / logicalHeight;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  return scaleX;
}

function compactArrayInPlace<T>(items: T[], keepFn: (item: T) => boolean): void {
  let writeIdx = 0;
  for (let i = 0; i < items.length; i += 1) {
    if (keepFn(items[i])) {
      if (writeIdx !== i) {
        items[writeIdx] = items[i];
      }
      writeIdx += 1;
    }
  }
  items.length = writeIdx;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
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

function traceSerpentSpine(
  ctx: CanvasRenderingContext2D,
  pts: CanvasPoint[],
): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  const firstMidX = (pts[0].x + pts[1].x) * 0.5;
  const firstMidY = (pts[0].y + pts[1].y) * 0.5;
  ctx.lineTo(firstMidX, firstMidY);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const midX = (pts[i].x + pts[i + 1].x) * 0.5;
    const midY = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    key: string;
  } | null>(null);

  const canvasWidth = getConfig('baseCanvasWidth');
  const canvasHeight = getConfig('baseCanvasHeight');
  const gridSize = getConfig('gridSize');
  const boardPad = getConfig('boardPaddingPx');
  const totalCells = gridSize * gridSize;

  // --- PERSISTENT PREFERENCES & STATS ---
  const [bestScore, setBestScore] = useState<number>(() =>
    Math.max(0, Number(safeReadStorage(STORAGE_KEYS.bestScore, 0)) || 0),
  );
  const [stats, setStats] = useState<RunStats>(() =>
    safeReadStorage<RunStats>(STORAGE_KEYS.stats, {
      gamesPlayed: 0,
      totalFood: 0,
      highestThemeIndex: 0,
    }),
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
  const [musicMuted, setMusicMuted] = useState<boolean>(() => {
    const muted = Boolean(safeReadStorage(STORAGE_KEYS.musicMuted, false));
    gameAudio.setMusicMuted(muted);
    return muted;
  });
  const [assistOn, setAssistOn] = useState<boolean>(() =>
    Boolean(safeReadStorage(STORAGE_KEYS.assistEnabled, false)),
  );

  // Sync audio defaults
  useEffect(() => {
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
    gameAudio.setMusicVolume(getConfig('defaultMusicVolume'));
  }, []);

  // --- MODAL / HUD STATE ---
  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: 0,
    level: 1,
  });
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
  const [snakeLengthUi, setSnakeLengthUi] = useState<number>(
    getConfig('initialSnakeLength'),
  );

  // Refs synced for 60fps loop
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
  const statsRef = useRef(stats);
  statsRef.current = stats;

  // --- AUTHORITATIVE RUN LIFECYCLE & SIMULATION REFS ---
  const lifecycleRef = useRef<RunLifecycleState>(createRunLifecycleState());
  const submittedSessionsRef = useRef<Set<number>>(new Set());
  const snakeRef = useRef<GridPoint[]>([]);
  const prevSnakeRef = useRef<GridPoint[]>([]);
  const dirRef = useRef<Direction>('right');
  const prevDirRef = useRef<Direction>('right');
  const turnQueueRef = useRef<Direction[]>([]);
  const gestureStateRef = useRef<SwipeGestureState>(createSwipeGestureState());
  const foodRef = useRef<GridPoint>({x: 14, y: 10});
  const tickAccumMsRef = useRef(0);
  const activeStepDurationMsRef = useRef(
    computeTickMs('normal', 0, false),
  );
  const launchGraceRef = useRef(0);
  const shakeTimerRef = useRef(0);
  const crashFlashRef = useRef(0);
  const assistGraceUsedRef = useRef(false);
  const scoreRef = useRef(0);
  const elapsedTimeRef = useRef(0);

  // Theme interpolation refs
  const activeThemeIdxRef = useRef(0);
  const themeFromRef = useRef<ChromaTheme>(getThemeForScore(0).theme);
  const themeToRef = useRef<ChromaTheme>(getThemeForScore(0).theme);
  const themeFadeProgressRef = useRef(1);
  const blendedThemeRef = useRef<ChromaTheme>(getThemeForScore(0).theme);

  // Device-adaptive quality & zero-alloc rendering refs
  const reducedMotionRef = useRef<boolean>(false);
  const qualityTierRef = useRef<QualityTier>('high');
  const qualitySettingsRef = useRef<QualitySettings>(getQualitySettings('high'));
  const canvasCssSizeRef = useRef<{width: number; height: number}>({
    width: canvasWidth,
    height: canvasHeight,
  });
  const snakePtsScratchRef = useRef<CanvasPoint[]>([]);
  const dirtyDrawRef = useRef<boolean>(true);
  const slowFrameStreakRef = useRef<number>(0);

  // VFX refs
  const particlesRef = useRef<Particle[]>([]);
  const ringsRef = useRef<BurstRing[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const toastTimeoutRef = useRef<number | null>(null);
  const bumpTimeoutRef = useRef<number | null>(null);

  // Track reduced-motion media query & device capabilities without per-frame DOM queries
  useEffect(() => {
    const syncQuality = () => {
      const caps = detectDeviceCapabilities();
      reducedMotionRef.current = Boolean(caps.reducedMotion);
      const tier = resolveQualityTier(caps);
      qualityTierRef.current = tier;
      qualitySettingsRef.current = getQualitySettings(tier);
      dirtyDrawRef.current = true;
    };

    syncQuality();

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    mq?.addEventListener?.('change', syncQuality);
    window.addEventListener('resize', syncQuality);
    return () => {
      mq?.removeEventListener?.('change', syncQuality);
      window.removeEventListener('resize', syncQuality);
    };
  }, []);

  // Measure actual canvas CSS size so low-end high-DPR phones don't supersample unused pixels
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvasCssSizeRef.current = {width: rect.width, height: rect.height};
        dirtyDrawRef.current = true;
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  // Sync document.body.dataset.state for predictable state parity
  useEffect(() => {
    let bodyState = 'title';
    if (gameState.status === 'START') {
      bodyState = 'title';
    } else if (gameState.status === 'PLAYING') {
      bodyState =
        isGameMenuOpen || isSettingsOpen || isHowToPlayOpen
          ? 'paused'
          : 'playing';
    } else {
      bodyState = 'gameover';
    }
    document.body.dataset.state = bodyState;
    dirtyDrawRef.current = true;
  }, [gameState.status, isGameMenuOpen, isSettingsOpen, isHowToPlayOpen]);

  // Sync procedural arcade background music (only while actively playing and not dying/paused)
  useEffect(() => {
    const playing =
      gameState.status === 'PLAYING' &&
      lifecycleRef.current.phase === 'ACTIVE' &&
      !isGameMenuOpen &&
      !isHowToPlayOpen &&
      !isSettingsOpen;
    gameAudio.syncMusicPlaying(playing);
  }, [gameState.status, isGameMenuOpen, isHowToPlayOpen, isSettingsOpen]);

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

  const seedBoardState = useCallback(
    (scoreValue: number) => {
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
      prevDirRef.current = 'right';
      turnQueueRef.current = [];
      gestureStateRef.current = createSwipeGestureState();
      foodRef.current = spawnFoodCell(initialSnake, gridSize) ?? {
        x: Math.min(gridSize - 2, headX + 5),
        y: cy,
      };
      tickAccumMsRef.current = 0;
      activeStepDurationMsRef.current = computeTickMs(
        difficultyRef.current,
        scoreValue,
        assistOnRef.current,
      );
      shakeTimerRef.current = 0;
      crashFlashRef.current = 0;
      assistGraceUsedRef.current = false;
      particlesRef.current = [];
      ringsRef.current = [];
      popupsRef.current = [];
      scoreRef.current = scoreValue;
      setSnakeLengthUi(initialSnake.length);

      const {theme, index} = getThemeForScore(scoreValue);
      activeThemeIdxRef.current = index;
      themeFromRef.current = theme;
      themeToRef.current = theme;
      themeFadeProgressRef.current = 1;
      blendedThemeRef.current = theme;
      dirtyDrawRef.current = true;
    },
    [gridSize],
  );

  useEffect(() => {
    seedBoardState(0);
  }, [seedBoardState]);

  const commitTerminalOutcome = useCallback(
    (
      outcome: EndOutcome,
      sessionId: number,
      scoreOverride?: number,
      levelOverride?: number,
    ) => {
      if (
        !tryRecordSessionOutcome(
          submittedSessionsRef.current,
          lifecycleRef.current,
          sessionId,
          outcome,
        )
      ) {
        return;
      }

      gestureStateRef.current = createSwipeGestureState();
      turnQueueRef.current = [];
      tickAccumMsRef.current = 0;
      isGameMenuOpenRef.current = false;
      isHowToPlayOpenRef.current = false;
      isSettingsOpenRef.current = false;
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsSettingsOpen(false);

      const finalScore = scoreOverride ?? scoreRef.current;
      const finalLevel = levelOverride ?? gameStateRef.current.level;
      const nextGameState: GameState = {
        status: outcome,
        score: finalScore,
        level: finalLevel,
      };
      gameStateRef.current = nextGameState;
      setGameState(nextGameState);
      gameAudio.syncMusicPlaying(false);
      dirtyDrawRef.current = true;

      if (outcome === 'GAME_OVER') {
        gameAudio.playDefeatMotif();
      } else {
        gameAudio.playVictoryFanfare();
      }
    },
    [],
  );

  const startRunWithOrigin = useCallback(
    (origin: StartOrigin) => {
      const startTransition = tryStartRun(lifecycleRef.current, origin, {
        isMenuOpen: isGameMenuOpenRef.current,
      });
      if (!startTransition.accepted) {
        return;
      }
      lifecycleRef.current = startTransition.nextState;

      gameAudio.unlock();
      clearRunTimers();
      isGameMenuOpenRef.current = false;
      isHowToPlayOpenRef.current = false;
      isSettingsOpenRef.current = false;
      setThemeToast(null);
      setScoreBump(false);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsSettingsOpen(false);
      setNewBestRun(false);

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      seedBoardState(0);
      launchGraceRef.current = getConfig('launchGraceSec');
      const nextGameState: GameState = {
        status: 'PLAYING',
        score: 0,
        level: 1,
      };
      gameStateRef.current = nextGameState;
      setGameState(nextGameState);
      gameAudio.playConfirmSelect();

      const nextStats: RunStats = {
        ...statsRef.current,
        gamesPlayed: statsRef.current.gamesPlayed + 1,
      };
      statsRef.current = nextStats;
      setStats(nextStats);
      safeWriteStorage(STORAGE_KEYS.stats, nextStats);
    },
    [clearRunTimers, seedBoardState],
  );

  const startFromTitle = useCallback(
    () => startRunWithOrigin('title'),
    [startRunWithOrigin],
  );
  const restartFromEnd = useCallback(
    () => startRunWithOrigin('end_screen'),
    [startRunWithOrigin],
  );
  const restartFromPause = useCallback(
    () => startRunWithOrigin('pause_restart'),
    [startRunWithOrigin],
  );

  const quitToMenu = useCallback(() => {
    const exitTransition = tryExitToMenu(lifecycleRef.current);
    if (!exitTransition.accepted) {
      return;
    }
    lifecycleRef.current = exitTransition.nextState;

    clearRunTimers();
    isGameMenuOpenRef.current = false;
    isHowToPlayOpenRef.current = false;
    isSettingsOpenRef.current = false;
    setThemeToast(null);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsSettingsOpen(false);
    seedBoardState(0);

    const nextGameState: GameState = {status: 'START', score: 0, level: 1};
    gameStateRef.current = nextGameState;
    setGameState(nextGameState);
    gameAudio.syncMusicPlaying(false);
    gameAudio.playCrispClick();
  }, [clearRunTimers, seedBoardState]);

  // Support ?autostart=1 or ?autoplay query parameter
  const hasAutoplayedRef = useRef(false);
  useEffect(() => {
    if (hasAutoplayedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.has('autoplay')) {
      hasAutoplayedRef.current = true;
      startRunWithOrigin('autostart');
    }
  }, [startRunWithOrigin]);

  const queueDirection = useCallback((nextDir: Direction): boolean => {
    const anyModalOpen =
      isGameMenuOpenRef.current ||
      isHowToPlayOpenRef.current ||
      isSettingsOpenRef.current;
    if (!canSteerRun(lifecycleRef.current, anyModalOpen)) {
      return false;
    }

    const result = tryEnqueueTurn(
      turnQueueRef.current,
      dirRef.current,
      nextDir,
      2,
    );
    if (!result.accepted) {
      return false;
    }

    gameAudio.unlock();

    if (
      launchGraceRef.current > 0 &&
      OPPOSITE_DIR[nextDir] !== dirRef.current
    ) {
      launchGraceRef.current = 0;
    }

    turnQueueRef.current = result.nextQueue;
    return true;
  }, []);

  const isActivelySteering =
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isSettingsOpen;

  useEffect(() => {
    if (!isActivelySteering) {
      gestureStateRef.current = createSwipeGestureState();
    }
  }, [isActivelySteering]);

  // Unified, deterministic swipe-anywhere steering (Touch + Mouse/Pen fallback)
  useEffect(() => {
    const swipeConfig = {
      ...DEFAULT_SWIPE_GESTURE_CONFIG,
      thresholdPx: getConfig('swipeThresholdPx'),
      turnThresholdPx: getConfig('swipeTurnThresholdPx'),
      dominanceRatio: getConfig('swipeDominanceRatio'),
    };

    const isInteractiveHudOrModal = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(
        target.closest('header, button, a, input, select, [role="dialog"]'),
      );

    const canSteerNow = () =>
      canSteerRun(
        lifecycleRef.current,
        isGameMenuOpenRef.current ||
          isHowToPlayOpenRef.current ||
          isSettingsOpenRef.current,
      );

    const onTouchStart = (e: TouchEvent) => {
      if (!canSteerNow() || isInteractiveHudOrModal(e.target)) return;
      if (e.cancelable) e.preventDefault();
      const touch = e.changedTouches[0];
      if (!touch) return;
      gestureStateRef.current = beginSwipeGesture(
        gestureStateRef.current,
        'touch',
        touch.identifier,
        touch.clientX,
        touch.clientY,
      );
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!canSteerNow()) {
        gestureStateRef.current = createSwipeGestureState();
        return;
      }
      if (e.cancelable && !isInteractiveHudOrModal(e.target)) {
        e.preventDefault();
      }
      const activeId = gestureStateRef.current.activeId;
      if (
        gestureStateRef.current.activeChannel !== 'touch' ||
        activeId === null
      ) {
        return;
      }
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const touch = e.changedTouches[i];
        if (touch.identifier === activeId) {
          gestureStateRef.current = advanceSwipeGesture(
            gestureStateRef.current,
            'touch',
            touch.identifier,
            touch.clientX,
            touch.clientY,
            queueDirection,
            swipeConfig,
          );
          break;
        }
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      const canSteer = canSteerNow();
      if (e.type === 'touchend' && canSteer) {
        gameAudio.unlock();
      }
      const activeId = gestureStateRef.current.activeId;
      if (
        gestureStateRef.current.activeChannel !== 'touch' ||
        activeId === null
      ) {
        return;
      }
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const touch = e.changedTouches[i];
        if (touch.identifier === activeId) {
          gestureStateRef.current =
            e.type === 'touchend' && canSteer
              ? endSwipeGesture(
                  gestureStateRef.current,
                  'touch',
                  touch.identifier,
                  queueDirection,
                  touch.clientX,
                  touch.clientY,
                  swipeConfig,
                )
              : endSwipeGesture(
                  gestureStateRef.current,
                  'touch',
                  touch.identifier,
                );
          break;
        }
      }
    };

    // Mouse / Pen drag fallback (touch handled strictly via TouchEvents above to prevent duplicates)
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!canSteerNow() || isInteractiveHudOrModal(e.target)) return;
      if (!e.isPrimary) return;
      gestureStateRef.current = beginSwipeGesture(
        gestureStateRef.current,
        'pointer',
        e.pointerId,
        e.clientX,
        e.clientY,
      );
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (!canSteerNow()) {
        gestureStateRef.current = createSwipeGestureState();
        return;
      }
      gestureStateRef.current = advanceSwipeGesture(
        gestureStateRef.current,
        'pointer',
        e.pointerId,
        e.clientX,
        e.clientY,
        queueDirection,
        swipeConfig,
      );
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const canSteer = canSteerNow();
      gestureStateRef.current =
        e.type === 'pointerup' && canSteer
          ? endSwipeGesture(
              gestureStateRef.current,
              'pointer',
              e.pointerId,
              queueDirection,
              e.clientX,
              e.clientY,
              swipeConfig,
            )
          : endSwipeGesture(gestureStateRef.current, 'pointer', e.pointerId);
    };

    const onWindowBlur = () => {
      gestureStateRef.current = createSwipeGestureState();
    };

    window.addEventListener('touchstart', onTouchStart, {passive: false});
    window.addEventListener('touchmove', onTouchMove, {passive: false});
    window.addEventListener('touchend', onTouchEndOrCancel, {passive: true});
    window.addEventListener('touchcancel', onTouchEndOrCancel, {passive: true});
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUpOrCancel);
    window.addEventListener('pointercancel', onPointerUpOrCancel);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEndOrCancel);
      window.removeEventListener('touchcancel', onTouchEndOrCancel);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [queueDirection]);

  // Unified desktop keyboard handler: Arrows/WASD, Enter/Space on Title/End, Esc/Space/P Pause
  useEffect(() => {
    const isTextInputTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTextInputTarget(e.target)) return;
      const key = e.key;
      const code = e.code;

      if (key === 'Escape' || code === 'Escape') {
        if (e.repeat) return;
        if (isHowToPlayOpenRef.current) {
          e.preventDefault();
          isHowToPlayOpenRef.current = false;
          setIsHowToPlayOpen(false);
          gameAudio.playCrispClick();
          return;
        }
        if (isSettingsOpenRef.current) {
          e.preventDefault();
          isSettingsOpenRef.current = false;
          setIsSettingsOpen(false);
          gameAudio.playCrispClick();
          return;
        }
        const phase = lifecycleRef.current.phase;
        if (phase === 'ACTIVE') {
          e.preventDefault();
          const nextPaused = !isGameMenuOpenRef.current;
          isGameMenuOpenRef.current = nextPaused;
          setIsGameMenuOpen(nextPaused);
          gameAudio.playCrispClick();
          return;
        }
        if (phase === 'ENDED') {
          e.preventDefault();
          quitToMenu();
          return;
        }
        return;
      }

      if (
        (key === 'Enter' || key === ' ' || code === 'Space') &&
        !isHowToPlayOpenRef.current &&
        !isSettingsOpenRef.current &&
        !isGameMenuOpenRef.current
      ) {
        const phase = lifecycleRef.current.phase;
        if (phase === 'IDLE' || phase === 'ENDED') {
          if (e.repeat) return;
          const activeTag = document.activeElement?.tagName;
          if (activeTag !== 'BUTTON') {
            e.preventDefault();
            if (phase === 'IDLE') {
              startFromTitle();
            } else {
              restartFromEnd();
            }
            return;
          }
        }
      }

      if (
        (key === ' ' || code === 'Space' || key === 'p' || key === 'P') &&
        lifecycleRef.current.phase === 'ACTIVE' &&
        !isHowToPlayOpenRef.current &&
        !isSettingsOpenRef.current
      ) {
        if (e.repeat) return;
        e.preventDefault();
        const nextPaused = !isGameMenuOpenRef.current;
        isGameMenuOpenRef.current = nextPaused;
        setIsGameMenuOpen(nextPaused);
        gameAudio.playCrispClick();
        return;
      }

      if (
        canSteerRun(
          lifecycleRef.current,
          isGameMenuOpenRef.current ||
            isHowToPlayOpenRef.current ||
            isSettingsOpenRef.current,
        )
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
  }, [queueDirection, quitToMenu, restartFromEnd, startFromTitle]);

  // Auto-pause cleanly when tab/app becomes hidden or page hides (iOS/Android app switch)
  useEffect(() => {
    const autoPause = () => {
      gestureStateRef.current = createSwipeGestureState();
      if (canPauseRun(lifecycleRef.current, isGameMenuOpenRef.current)) {
        isGameMenuOpenRef.current = true;
        setIsGameMenuOpen(true);
      } else if (lifecycleRef.current.phase === 'DYING') {
        const dyingSessionId = lifecycleRef.current.sessionId;
        const finished = forceFinishDying(lifecycleRef.current, dyingSessionId);
        if (finished.justEnded) {
          lifecycleRef.current = finished.nextState;
          commitTerminalOutcome('GAME_OVER', dyingSessionId);
        }
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        autoPause();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', autoPause);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', autoPause);
    };
  }, [commitTerminalOutcome]);

  const spawnBurst = useCallback(
    (gridX: number, gridY: number, color: string, count: number) => {
      const cellSize = (canvasWidth - boardPad * 2) / gridSize;
      const cx = boardPad + (gridX + 0.5) * cellSize;
      const cy = boardPad + (gridY + 0.5) * cellSize;
      const reduced = reducedMotionRef.current;
      const quality = qualitySettingsRef.current;
      const scaledCount = Math.max(
        3,
        Math.round(count * (reduced ? 0.35 : quality.particleScale)),
      );

      if (!reduced && quality.ringEnabled) {
        ringsRef.current.push({
          x: cx,
          y: cy,
          maxRadius: cellSize * 1.45,
          color,
          life: 0,
          maxLife: 0.34,
        });
      }

      for (let i = 0; i < scaledCount; i += 1) {
        const angle =
          (Math.PI * 2 * i) / scaledCount + (Math.random() - 0.5) * 0.4;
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
    [boardPad, canvasWidth, gridSize],
  );

  // --- SIMULATION UPDATE ---
  const update = (deltaTime: number) => {
    elapsedTimeRef.current += deltaTime;
    const reduced = reducedMotionRef.current;

    if (themeFadeProgressRef.current < 1) {
      const fadeSec = reduced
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
      dirtyDrawRef.current = true;
    }

    if (particlesRef.current.length > 0) {
      compactArrayInPlace(particlesRef.current, (p) => {
        p.life += deltaTime;
        if (p.life >= p.maxLife) return false;
        p.x += p.vx * deltaTime;
        p.y += p.vy * deltaTime;
        p.vx *= 0.92;
        p.vy *= 0.92;
        p.alpha = 1 - p.life / p.maxLife;
        return true;
      });
      dirtyDrawRef.current = true;
    }

    if (ringsRef.current.length > 0) {
      compactArrayInPlace(ringsRef.current, (ring) => {
        ring.life += deltaTime;
        return ring.life < ring.maxLife;
      });
      dirtyDrawRef.current = true;
    }

    if (popupsRef.current.length > 0) {
      compactArrayInPlace(popupsRef.current, (pop) => {
        pop.life += deltaTime;
        if (pop.life >= pop.maxLife) return false;
        pop.y -= 42 * deltaTime;
        return true;
      });
      dirtyDrawRef.current = true;
    }

    if (shakeTimerRef.current > 0) {
      shakeTimerRef.current = Math.max(0, shakeTimerRef.current - deltaTime);
      dirtyDrawRef.current = true;
    }
    if (crashFlashRef.current > 0) {
      crashFlashRef.current = Math.max(0, crashFlashRef.current - deltaTime * 3);
      dirtyDrawRef.current = true;
    }

    const anyModalOpen =
      isGameMenuOpenRef.current ||
      isHowToPlayOpenRef.current ||
      isSettingsOpenRef.current;
    if (anyModalOpen) {
      return;
    }

    const sessionId = lifecycleRef.current.sessionId;

    if (lifecycleRef.current.phase === 'DYING') {
      const deathProgress = advanceDeathTimer(
        lifecycleRef.current,
        sessionId,
        deltaTime,
      );
      lifecycleRef.current = deathProgress.nextState;
      if (deathProgress.justEnded) {
        commitTerminalOutcome('GAME_OVER', sessionId);
      }
      return;
    }

    if (!canStepSimulation(lifecycleRef.current, sessionId, false)) {
      return;
    }

    if (launchGraceRef.current > 0) {
      launchGraceRef.current = Math.max(0, launchGraceRef.current - deltaTime);
      return;
    }

    // Use the locked tick duration for this active step so eating food mid-step
    // never causes a mid-cell visual speed jump.
    tickAccumMsRef.current += deltaTime * 1000;
    let stepsThisFrame = 0;
    const maxStepsPerFrame = 2;

    while (
      tickAccumMsRef.current >= activeStepDurationMsRef.current &&
      stepsThisFrame < maxStepsPerFrame &&
      canStepSimulation(lifecycleRef.current, sessionId, false)
    ) {
      tickAccumMsRef.current -= activeStepDurationMsRef.current;
      stepsThisFrame += 1;

      const snake = snakeRef.current;
      if (snake.length === 0) break;

      const prevSnapshot = snake.map((p) => ({...p}));
      const prevHeading = dirRef.current;
      const stepRes = stepSnakeTick(
        snake,
        dirRef.current,
        turnQueueRef.current,
        foodRef.current,
        gridSize,
      );

      dirRef.current = stepRes.nextDir;
      turnQueueRef.current = stepRes.remainingQueue;

      if (stepRes.outcome === 'collision') {
        if (assistOnRef.current && !assistGraceUsedRef.current) {
          assistGraceUsedRef.current = true;
          tickAccumMsRef.current = 0;
          break;
        }
        const deathDuration = reduced ? 0.05 : 0.3;
        const deathTransition = tryBeginCollisionDeath(
          lifecycleRef.current,
          sessionId,
          deathDuration,
        );
        if (!deathTransition.accepted) {
          tickAccumMsRef.current = 0;
          break;
        }
        lifecycleRef.current = deathTransition.nextState;
        gestureStateRef.current = createSwipeGestureState();
        turnQueueRef.current = [];
        tickAccumMsRef.current = 0;

        shakeTimerRef.current = reduced ? 0 : 0.32;
        crashFlashRef.current = 1;
        spawnBurst(snake[0].x, snake[0].y, blendedThemeRef.current.food, 16);
        gameAudio.playCrashImpact();
        triggerHaptic([30, 40, 30]);

        if (deathTransition.immediateEnd) {
          commitTerminalOutcome('GAME_OVER', sessionId);
        }
        break;
      }

      assistGraceUsedRef.current = false;
      prevDirRef.current = prevHeading;
      prevSnakeRef.current = prevSnapshot;
      snakeRef.current = stepRes.nextSnake;

      if (stepRes.outcome === 'ate' || stepRes.outcome === 'victory') {
        const eatenFood = foodRef.current;
        const nextScore = scoreRef.current + 1;
        scoreRef.current = nextScore;
        setSnakeLengthUi(stepRes.nextSnake.length);

        if (nextScore > bestScoreRef.current) {
          bestScoreRef.current = nextScore;
          setBestScore(nextScore);
          setNewBestRun(true);
          safeWriteStorage(STORAGE_KEYS.bestScore, nextScore);
        }

        setScoreBump(true);
        if (bumpTimeoutRef.current !== null) {
          window.clearTimeout(bumpTimeoutRef.current);
        }
        bumpTimeoutRef.current = window.setTimeout(() => {
          setScoreBump(false);
          bumpTimeoutRef.current = null;
        }, 180);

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
          gameAudio.playCoinPickup(nextScore % GAME_CONFIG.foodPerTheme);
        }

        const nextStats: RunStats = {
          ...statsRef.current,
          totalFood: statsRef.current.totalFood + 1,
          highestThemeIndex: Math.max(
            statsRef.current.highestThemeIndex,
            nextIdx,
          ),
        };
        statsRef.current = nextStats;
        setStats(nextStats);
        safeWriteStorage(STORAGE_KEYS.stats, nextStats);

        triggerHaptic(12);

        const cellSize = (canvasWidth - boardPad * 2) / gridSize;
        spawnBurst(eatenFood.x, eatenFood.y, blendedThemeRef.current.food, 12);
        popupsRef.current.push({
          x: boardPad + (eatenFood.x + 0.5) * cellSize,
          y: boardPad + (eatenFood.y + 0.3) * cellSize,
          text: '+1',
          color: nextTheme.textPrimary,
          life: 0,
          maxLife: 0.65,
        });

        const nextLevel = nextIdx + 1;

        if (stepRes.outcome === 'victory') {
          const victoryTransition = tryCompleteVictory(
            lifecycleRef.current,
            sessionId,
          );
          if (victoryTransition.accepted) {
            lifecycleRef.current = victoryTransition.nextState;
            spawnBurst(
              stepRes.nextSnake[0].x,
              stepRes.nextSnake[0].y,
              nextTheme.accent,
              28,
            );
            commitTerminalOutcome('VICTORY', sessionId, nextScore, nextLevel);
          }
          tickAccumMsRef.current = 0;
          break;
        } else {
          if (stepRes.nextFood) {
            foodRef.current = stepRes.nextFood;
          }
          const updatedState: GameState = {
            ...gameStateRef.current,
            score: nextScore,
            level: nextLevel,
          };
          gameStateRef.current = updatedState;
          setGameState(updatedState);
        }
      }

      // Compute next tick duration cleanly at the start of the upcoming grid step
      activeStepDurationMsRef.current = computeTickMs(
        difficultyRef.current,
        scoreRef.current,
        assistOnRef.current,
      );
    }
  };

  // --- CANVAS RENDERER ---
  const draw = (ctx: CanvasRenderingContext2D) => {
    const quality = qualitySettingsRef.current;
    const cssSize = canvasCssSizeRef.current;
    const backingScale = prepareCanvas(
      ctx,
      canvasWidth,
      canvasHeight,
      cssSize.width,
      cssSize.height,
      quality.maxDpr,
    );
    const theme = blendedThemeRef.current;
    const pad = boardPad;
    const boardSize = canvasWidth - pad * 2;
    const cellSize = boardSize / gridSize;
    const reduced = reducedMotionRef.current;

    // Quantize offscreen grid/checkerboard cache during 0.7s theme fades so older devices
    // never rebuild the 400-cell checkerboard 60-120 times per second mid-transition.
    const fadeProgress = themeFadeProgressRef.current;
    const quantizedProgress = quantizeFadeStep(
      fadeProgress,
      quality.themeCacheStep,
    );
    const cacheTheme =
      fadeProgress < 1
        ? interpolateTheme(
            themeFromRef.current,
            themeToRef.current,
            quantizedProgress,
          )
        : theme;

    const cacheKey = `${backingScale.toFixed(3)}|${cacheTheme.bg}|${cacheTheme.boardBg}|${cacheTheme.gridLine}|${cacheTheme.isDark ? 1 : 0}`;
    if (!boardCacheRef.current || boardCacheRef.current.key !== cacheKey) {
      const offscreen =
        boardCacheRef.current?.canvas ?? document.createElement('canvas');
      const targetW = ctx.canvas.width;
      const targetH = ctx.canvas.height;
      if (offscreen.width !== targetW || offscreen.height !== targetH) {
        offscreen.width = targetW;
        offscreen.height = targetH;
      }
      const octx = offscreen.getContext('2d');
      if (octx) {
        octx.setTransform(backingScale, 0, 0, backingScale, 0, 0);
        octx.fillStyle = cacheTheme.bg;
        octx.fillRect(0, 0, canvasWidth, canvasHeight);

        // Layered outer depth ring (crisp, zero CPU blur)
        octx.save();
        drawRoundedRectPath(
          octx,
          pad - 3,
          pad + 4,
          boardSize + 6,
          boardSize + 4,
          19,
        );
        octx.fillStyle = cacheTheme.isDark
          ? 'rgba(0, 0, 0, 0.38)'
          : 'rgba(6, 78, 59, 0.1)';
        octx.fill();
        octx.restore();

        drawRoundedRectPath(octx, pad, pad, boardSize, boardSize, 16);
        octx.fillStyle = cacheTheme.boardBg;
        octx.fill();

        octx.save();
        drawRoundedRectPath(octx, pad, pad, boardSize, boardSize, 16);
        octx.clip();

        // Subtle alternating checkerboard tint for effortless spatial alignment
        octx.fillStyle = cacheTheme.isDark
          ? 'rgba(255, 255, 255, 0.025)'
          : 'rgba(6, 95, 70, 0.026)';
        for (let y = 0; y < gridSize; y += 1) {
          for (let x = y % 2; x < gridSize; x += 2) {
            octx.fillRect(
              pad + x * cellSize,
              pad + y * cellSize,
              cellSize,
              cellSize,
            );
          }
        }

        // Crisp Grid Lines
        octx.strokeStyle = cacheTheme.gridLine;
        octx.lineWidth = 1;
        octx.beginPath();
        for (let i = 1; i < gridSize; i += 1) {
          const pos = Math.round(pad + i * cellSize) + 0.5;
          octx.moveTo(pos, pad);
          octx.lineTo(pos, pad + boardSize);
          octx.moveTo(pad, pos);
          octx.lineTo(pad + boardSize, pos);
        }
        octx.stroke();
        octx.restore();
      }
      boardCacheRef.current = {canvas: offscreen, key: cacheKey};
    }

    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    ctx.save();

    if (shakeTimerRef.current > 0 && !reduced) {
      const mag = (shakeTimerRef.current / 0.32) * 8;
      const sx = (Math.random() - 0.5) * 2 * mag;
      const sy = (Math.random() - 0.5) * 2 * mag;
      ctx.translate(sx, sy);
    }

    if (boardCacheRef.current) {
      ctx.drawImage(
        boardCacheRef.current.canvas,
        0,
        0,
        canvasWidth,
        canvasHeight,
      );
    }

    ctx.save();
    drawRoundedRectPath(ctx, pad, pad, boardSize, boardSize, 16);
    ctx.clip();

    // Food Orb with adaptive glow, glossy highlight, leaf, and subtle sparkle
    const food = foodRef.current;
    if (food) {
      const fx = pad + (food.x + 0.5) * cellSize;
      const fy = pad + (food.y + 0.5) * cellSize;
      const pulse = reduced
        ? 1
        : 1 + 0.07 * Math.sin(elapsedTimeRef.current * 4.8);
      const baseR = Math.max(4, cellSize * 0.35 * pulse);

      const glowR = Math.max(0, baseR * 1.95);
      if (quality.useFoodGlowGradient) {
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
      } else {
        ctx.fillStyle = theme.foodGlow;
      }
      ctx.beginPath();
      ctx.arc(fx, fy, glowR * (quality.useFoodGlowGradient ? 1 : 0.72), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.food;
      ctx.beginPath();
      ctx.arc(fx, fy, baseR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = theme.snakeOutline;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.beginPath();
      ctx.arc(
        fx - baseR * 0.32,
        fy - baseR * 0.32,
        Math.max(1, baseR * 0.24),
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.save();
      ctx.translate(fx + baseR * 0.22, fy - baseR * 0.78);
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

      if (!reduced && quality.useFoodSparkle) {
        const sparkAngle = elapsedTimeRef.current * 2.1;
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

    // 5. Interpolated Vector Serpent (restored smooth per-segment curvature & dorsal nodes)
    const snake = snakeRef.current;
    const prevSnake = prevSnakeRef.current;
    if (snake.length > 0) {
      const canInterp =
        lifecycleRef.current.phase === 'ACTIVE' &&
        !isGameMenuOpenRef.current &&
        !isHowToPlayOpenRef.current &&
        !isSettingsOpenRef.current &&
        launchGraceRef.current <= 0 &&
        prevSnake.length > 0;

      const t = canInterp
        ? clamp(
            tickAccumMsRef.current /
              Math.max(1, activeStepDurationMsRef.current),
            0,
            1,
          )
        : 1;

      const pts = snakePtsScratchRef.current;
      interpolateSnakePointsInto(pts, snake, prevSnake, t, pad, cellSize);

      if (pts.length > 1) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Outer serpent outline
        ctx.strokeStyle = theme.snakeOutline;
        ctx.lineWidth = cellSize * 0.82;
        traceSerpentSpine(ctx, pts);
        ctx.stroke();

        // Inner colored serpent body
        ctx.strokeStyle = theme.snakeBody;
        ctx.lineWidth = cellSize * 0.68;
        traceSerpentSpine(ctx, pts);
        ctx.stroke();

        // Subtle rhythmic segment nodes along the spine with natural tail taper
        for (let i = pts.length - 1; i >= 1; i -= 1) {
          const segR = computeSegmentNodeRadius(i, pts.length, cellSize);
          ctx.fillStyle = i % 2 === 0 ? theme.snakeHead : theme.snakeBody;
          ctx.globalAlpha = 0.35;
          ctx.beginPath();
          ctx.arc(pts[i].x, pts[i].y, segR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Expressive Snake Head with smooth turning & food-tracking eyes
      const headPt = pts[0];
      const headAngle = interpolateHeadAngle(
        prevDirRef.current,
        dirRef.current,
        reduced ? 1 : t,
      );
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

      const eyeOffsetX = hw * 0.16;
      const eyeOffsetY = hh * 0.24;
      const eyeRadius = Math.max(2, cellSize * 0.14);
      const pupilRadius = Math.max(1.2, eyeRadius * 0.55);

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

    // Expanding collection rings
    for (let i = 0; i < ringsRef.current.length; i += 1) {
      const ring = ringsRef.current[i];
      const progress = ring.life / ring.maxLife;
      const radius = cellSize * 0.35 + ring.maxRadius * progress;
      ctx.save();
      ctx.globalAlpha = Math.max(0, (1 - progress) * 0.65);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 3 * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles & Floating Popups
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
      ctx.font = `800 ${Math.round(cellSize * 0.58)}px 'Outfit', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    if (crashFlashRef.current > 0) {
      ctx.fillStyle = `rgba(239, 68, 68, ${(crashFlashRef.current * 0.28).toFixed(3)})`;
      ctx.fillRect(pad, pad, boardSize, boardSize);
    }

    ctx.restore(); // End board clip

    drawRoundedRectPath(ctx, pad, pad, boardSize, boardSize, 16);
    ctx.strokeStyle = theme.boardBorder;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.restore(); // End shake
  };

  // --- FRAME-RATE-INDEPENDENT GAME LOOP (Zero teardown, idle/hidden suspension, adaptive quality) ---
  const updateRef = useRef(update);
  const drawRef = useRef(draw);
  updateRef.current = update;
  drawRef.current = draw;

  useEffect(() => {
    let raf = 0;
    let disposed = false;
    let lastTime = performance.now();
    let skipWarmupFrames = 10;

    const scheduleNext = () => {
      if (!disposed && !document.hidden && raf === 0) {
        raf = requestAnimationFrame(loop);
      }
    };

    const loop = (now: number) => {
      raf = 0;
      if (disposed || document.hidden) {
        return;
      }

      const rawDtMs = Math.max(0, now - lastTime);
      lastTime = now;
      const dt = Math.min(rawDtMs / 1000, 0.05);

      const isActivelyPlaying =
        lifecycleRef.current.phase === 'ACTIVE' &&
        !isGameMenuOpenRef.current &&
        !isHowToPlayOpenRef.current &&
        !isSettingsOpenRef.current;

      // Adaptive performance guard: step quality down one tier if sustained active gameplay
      // frames exceed ~26ms on stressed hardware (never alters simulation tick speeds).
      if (isActivelyPlaying && qualityTierRef.current !== 'low') {
        if (skipWarmupFrames > 0) {
          skipWarmupFrames -= 1;
        } else if (rawDtMs > 26 && rawDtMs < 150) {
          slowFrameStreakRef.current += 1;
          if (slowFrameStreakRef.current >= 30) {
            const nextTier = stepDownQualityTier(qualityTierRef.current);
            qualityTierRef.current = nextTier;
            qualitySettingsRef.current = getQualitySettings(nextTier);
            slowFrameStreakRef.current = 0;
            dirtyDrawRef.current = true;
          }
        } else {
          slowFrameStreakRef.current = Math.max(
            0,
            slowFrameStreakRef.current - 1,
          );
        }
      } else {
        slowFrameStreakRef.current = 0;
      }

      updateRef.current(dt);

      const hasPendingVfx =
        particlesRef.current.length > 0 ||
        ringsRef.current.length > 0 ||
        popupsRef.current.length > 0 ||
        shakeTimerRef.current > 0 ||
        crashFlashRef.current > 0 ||
        themeFadeProgressRef.current < 1 ||
        lifecycleRef.current.phase === 'DYING';

      if (isActivelyPlaying || hasPendingVfx || dirtyDrawRef.current) {
        const ctx = canvasRef.current?.getContext('2d');
        if (ctx) {
          drawRef.current(ctx);
          dirtyDrawRef.current = false;
        }
      }

      scheduleNext();
    };

    const onVisibilityResume = () => {
      if (disposed) return;
      if (!document.hidden) {
        lastTime = performance.now();
        skipWarmupFrames = 10;
        dirtyDrawRef.current = true;
        scheduleNext();
      } else if (raf !== 0) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    document.addEventListener('visibilitychange', onVisibilityResume);
    scheduleNext();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityResume);
      if (raf !== 0) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
  }, []);

  const currentThemeData = getThemeForScore(gameState.score);
  const activeTheme = currentThemeData.theme;

  const toggleSfx = () => {
    gameAudio.unlock();
    const nextMuted = gameAudio.toggleMute();
    setSfxMuted(nextMuted);
    safeWriteStorage(STORAGE_KEYS.sfxMuted, nextMuted);
    if (!nextMuted) gameAudio.playCrispClick();
  };

  const toggleMusic = () => {
    gameAudio.unlock();
    const nextMuted = !musicMuted;
    setMusicMuted(nextMuted);
    gameAudio.setMusicMuted(nextMuted);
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

  const toggleAssist = () => {
    const next = !assistOn;
    setAssistOn(next);
    safeWriteStorage(STORAGE_KEYS.assistEnabled, next);
    gameAudio.playCrispClick();
  };

  const selectDifficulty = (tier: DifficultyTier) => {
    setDifficulty(tier);
    safeWriteStorage(STORAGE_KEYS.difficulty, tier);
    gameAudio.playCrispClick();
  };

  return (
    <div
      className="fixed inset-0 overflow-hidden flex flex-col select-none transition-colors duration-500"
      style={{
        backgroundColor: activeTheme.bg,
        color: activeTheme.textPrimary,
        fontFamily: getConfig('fontFamily'),
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}>
      <GameHud
        score={gameState.score}
        bestScore={bestScore}
        snakeLength={snakeLengthUi}
        totalCells={totalCells}
        theme={activeTheme}
        difficulty={difficulty}
        scoreBump={scoreBump}
        onOpenMenu={() => {
          if (
            !canPauseRun(
              lifecycleRef.current,
              isGameMenuOpenRef.current ||
                isHowToPlayOpenRef.current ||
                isSettingsOpenRef.current,
            )
          ) {
            return;
          }
          gameAudio.playCrispClick();
          isGameMenuOpenRef.current = true;
          setIsGameMenuOpen(true);
        }}
      />

      {/* Playable Square Canvas Area — clean centered arena, zero directional buttons or banners */}
      <main
        className="flex-1 w-full min-h-0 relative flex items-center justify-center p-2 sm:p-4 touch-none"
        style={{containerType: 'size'}}>
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          width={canvasWidth}
          height={canvasHeight}
          style={{
            width: 'min(100cqw, 100cqh)',
            height: 'min(100cqw, 100cqh)',
          }}
          className="block rounded-2xl touch-none"
        />

        {/* Non-blocking World Evolution Toast */}
        {themeToast && gameState.status === 'PLAYING' && (
          <div
            role="status"
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-xl shadow-lg border font-extrabold text-xs sm:text-sm tracking-wide flex items-center gap-1.5 whitespace-nowrap"
            style={{
              backgroundColor: themeToast.accent,
              color: themeToast.accentText,
              borderColor: 'rgba(255,255,255,0.35)',
            }}>
            <Sparkles size={15} />
            <span>NEW WORLD: {themeToast.name.toUpperCase()}</span>
          </div>
        )}
      </main>

      {/* START / TITLE SCREEN */}
      {gameState.status === 'START' && (
        <StartOverlay
          bestScore={bestScore}
          difficulty={difficulty}
          stats={stats}
          onStart={startFromTitle}
          onOpenSettings={() => {
            gameAudio.playCrispClick();
            isSettingsOpenRef.current = true;
            setIsSettingsOpen(true);
          }}
          onOpenHowToPlay={() => {
            gameAudio.playCrispClick();
            isHowToPlayOpenRef.current = true;
            setIsHowToPlayOpen(true);
          }}
        />
      )}

      {/* PAUSE / GAME MENU */}
      {isGameMenuOpen && (
        <PauseMenuOverlay
          sfxMuted={sfxMuted}
          musicMuted={musicMuted}
          assistOn={assistOn}
          onResume={() => {
            gameAudio.playCrispClick();
            isGameMenuOpenRef.current = false;
            setIsGameMenuOpen(false);
          }}
          onRestart={restartFromPause}
          onQuitToMenu={quitToMenu}
          onToggleSfx={toggleSfx}
          onToggleMusic={toggleMusic}
          onToggleAssist={toggleAssist}
          onOpenSettings={() => {
            gameAudio.playCrispClick();
            isSettingsOpenRef.current = true;
            setIsSettingsOpen(true);
          }}
          onOpenHowToPlay={() => {
            gameAudio.playCrispClick();
            isHowToPlayOpenRef.current = true;
            setIsHowToPlayOpen(true);
          }}
        />
      )}

      {/* SETTINGS MODAL */}
      {isSettingsOpen && (
        <SettingsOverlay
          difficulty={difficulty}
          sfxMuted={sfxMuted}
          musicMuted={musicMuted}
          vibrationEnabled={vibrationEnabled}
          assistOn={assistOn}
          onSelectDifficulty={selectDifficulty}
          onToggleSfx={toggleSfx}
          onToggleMusic={toggleMusic}
          onToggleVibration={toggleVibration}
          onToggleAssist={toggleAssist}
          onClose={() => {
            gameAudio.playCrispClick();
            isSettingsOpenRef.current = false;
            setIsSettingsOpen(false);
          }}
        />
      )}

      {/* HOW TO PLAY MODAL */}
      {isHowToPlayOpen && (
        <HowToPlayOverlay
          onClose={() => {
            gameAudio.playCrispClick();
            isHowToPlayOpenRef.current = false;
            setIsHowToPlayOpen(false);
          }}
        />
      )}

      {/* GAME OVER & VICTORY MODAL */}
      {(gameState.status === 'GAME_OVER' || gameState.status === 'VICTORY') && (
        <EndGameOverlay
          status={gameState.status}
          score={gameState.score}
          bestScore={bestScore}
          snakeLength={snakeLengthUi}
          totalCells={totalCells}
          activeTheme={activeTheme}
          newBestRun={newBestRun}
          onPlayAgain={restartFromEnd}
          onMainMenu={quitToMenu}
        />
      )}

      {/* OFFLINE MODE & WI-FI AUTO-UPDATE BANNER */}
      <ConnectivityBanner />
    </div>
  );
}
