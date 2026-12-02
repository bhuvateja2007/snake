import test from 'node:test';
import assert from 'node:assert/strict';
import {CHROMA_THEMES} from './constants';
import {
  advanceSwipeGesture,
  beginSwipeGesture,
  computeSegmentNodeRadius,
  computeTickMs,
  createSwipeGestureState,
  detectSwipeDirection,
  DIR_ANGLE,
  Direction,
  endSwipeGesture,
  enqueueDirection,
  getThemeForScore,
  interpolateHeadAngle,
  interpolateSnakePoints,
  interpolateTheme,
  spawnFoodCell,
  stepSnakeTick,
  tryEnqueueTurn,
} from './chromaEngine';

test('computeTickMs provides comfortable Easy, balanced Normal, and brisk Hard speeds', () => {
  const easyStart = computeTickMs('easy', 0, false);
  const normalStart = computeTickMs('normal', 0, false);
  const hardStart = computeTickMs('hard', 0, false);

  assert.equal(easyStart, 210);
  assert.equal(normalStart, 160);
  assert.equal(hardStart, 120);
  assert.ok(easyStart > normalStart && normalStart > hardStart);

  // Gradual ramp without sudden jumps
  const normalScore5 = computeTickMs('normal', 5, false);
  assert.equal(normalScore5, 155);

  // Floors respected at high scores
  assert.equal(computeTickMs('easy', 200, false), 145);
  assert.equal(computeTickMs('normal', 200, false), 105);
  assert.equal(computeTickMs('hard', 200, false), 80);

  // Assist slows movement smoothly
  assert.ok(computeTickMs('normal', 0, true) > normalStart);
});

test('detectSwipeDirection accurately detects 4 directions and rejects micro-jitter and diagonal wobble', () => {
  // Jitter below threshold
  assert.equal(detectSwipeDirection(10, 5), null);
  assert.equal(detectSwipeDirection(-15, 12), null);

  // Ambiguous 45-degree drift (major < minor * 1.25)
  assert.equal(detectSwipeDirection(26, 24), null);

  // Clear intentional swipes
  assert.equal(detectSwipeDirection(28, 4), 'right');
  assert.equal(detectSwipeDirection(-28, -6), 'left');
  assert.equal(detectSwipeDirection(5, -30), 'up');
  assert.equal(detectSwipeDirection(-4, 30), 'down');
});

test('getThemeForScore shifts every 5 food across all 10 themes', () => {
  assert.equal(getThemeForScore(0).index, 0);
  assert.equal(getThemeForScore(4).index, 0);
  assert.equal(getThemeForScore(5).index, 1);
  assert.equal(getThemeForScore(10).index, 2);
  assert.equal(getThemeForScore(45).index, 9);
  assert.equal(getThemeForScore(200).index, CHROMA_THEMES.length - 1);
});

test('interpolateTheme blends colors cleanly at boundaries and midpoint', () => {
  const from = CHROMA_THEMES[0];
  const to = CHROMA_THEMES[1];
  assert.equal(interpolateTheme(from, to, 0).bg, from.bg);
  assert.equal(interpolateTheme(from, to, 1).bg, to.bg);
  const mid = interpolateTheme(from, to, 0.5);
  assert.match(mid.bg, /^#[0-9a-f]{6}$/i);
  assert.notEqual(mid.bg, from.bg);
});

test('enqueueDirection buffers rapid successive turns and rejects 180 reversals', () => {
  let q = enqueueDirection([], 'right', 'left');
  assert.deepEqual(q, []); // 180 reversal rejected

  q = enqueueDirection([], 'right', 'up');
  assert.deepEqual(q, ['up']);

  // Duplicate same direction ignored
  q = enqueueDirection(q, 'right', 'up');
  assert.deepEqual(q, ['up']);

  // Rapid corner turn queued cleanly: up -> left (valid from up, even though currentDir is right!)
  q = enqueueDirection(q, 'right', 'left');
  assert.deepEqual(q, ['up', 'left']);

  // Third turn beyond maxQueue=2 is ignored
  q = enqueueDirection(q, 'right', 'down');
  assert.deepEqual(q, ['up', 'left']);
});

test('spawnFoodCell never spawns on snake and returns null on full board', () => {
  const snake = [
    {x: 0, y: 0},
    {x: 1, y: 0},
    {x: 0, y: 1},
  ];
  const food = spawnFoodCell(snake, 2, () => 0);
  assert.deepEqual(food, {x: 1, y: 1});

  const fullSnake = [
    {x: 0, y: 0},
    {x: 1, y: 0},
    {x: 0, y: 1},
    {x: 1, y: 1},
  ];
  assert.equal(spawnFoodCell(fullSnake, 2), null);
});

test('stepSnakeTick handles movement, food eating, tail-vacate fairness, wall/self collision, and victory', () => {
  const snake = [
    {x: 5, y: 5},
    {x: 4, y: 5},
    {x: 3, y: 5},
  ];
  const moveRes = stepSnakeTick(snake, 'right', [], {x: 10, y: 5}, 20);
  assert.equal(moveRes.outcome, 'moved');
  assert.deepEqual(moveRes.nextSnake, [
    {x: 6, y: 5},
    {x: 5, y: 5},
    {x: 4, y: 5},
  ]);

  const eatRes = stepSnakeTick(snake, 'right', [], {x: 6, y: 5}, 20, () => 0);
  assert.equal(eatRes.outcome, 'ate');
  assert.equal(eatRes.nextSnake.length, 4);
  assert.deepEqual(eatRes.nextSnake[0], {x: 6, y: 5});
  assert.ok(eatRes.nextFood !== null);

  // Moving into vacating tail cell is legal when not eating
  const loopSnake = [
    {x: 2, y: 2},
    {x: 3, y: 2},
    {x: 3, y: 3},
    {x: 2, y: 3},
  ];
  const tailVacateRes = stepSnakeTick(loopSnake, 'left', ['down'], {x: 0, y: 0}, 10);
  assert.equal(tailVacateRes.outcome, 'moved');
  assert.deepEqual(tailVacateRes.nextSnake[0], {x: 2, y: 3});

  // Self collision
  const selfCollideSnake = [
    {x: 2, y: 2},
    {x: 3, y: 2},
    {x: 3, y: 3},
    {x: 2, y: 3},
    {x: 1, y: 3},
  ];
  const selfRes = stepSnakeTick(selfCollideSnake, 'left', ['down'], {x: 0, y: 0}, 10);
  assert.equal(selfRes.outcome, 'collision');
  assert.equal(selfRes.reason, 'self');

  // Wall collision
  const wallRes = stepSnakeTick([{x: 0, y: 0}], 'left', [], {x: 2, y: 2}, 10);
  assert.equal(wallRes.outcome, 'collision');
  assert.equal(wallRes.reason, 'wall');

  // Full board triggers victory
  const almostFull = [
    {x: 0, y: 0},
    {x: 0, y: 1},
    {x: 1, y: 1},
  ];
  const victoryRes = stepSnakeTick(almostFull, 'up', ['right'], {x: 1, y: 0}, 2);
  assert.equal(victoryRes.outcome, 'victory');
  assert.equal(victoryRes.nextSnake.length, 4);
});

test('interpolateSnakePoints interpolates every segment smoothly across straight, corner, and growth ticks', () => {
  const pad = 12;
  const cellSize = 30;
  const prevStraight = [
    {x: 5, y: 10},
    {x: 4, y: 10},
    {x: 3, y: 10},
  ];
  const currTurnUp = [
    {x: 5, y: 9},
    {x: 5, y: 10},
    {x: 4, y: 10},
  ];

  // At t=0.5 every segment (not only head & tail) glides smoothly without freezing interior points
  const midPts = interpolateSnakePoints(currTurnUp, prevStraight, 0.5, pad, cellSize);
  assert.equal(midPts.length, 3);
  assert.equal(midPts[0].x, pad + 5.5 * cellSize);
  assert.equal(midPts[0].y, pad + 10.0 * cellSize);
  assert.equal(midPts[1].x, pad + 5.0 * cellSize);
  assert.equal(midPts[1].y, pad + 10.5 * cellSize);
  assert.equal(midPts[2].x, pad + 4.0 * cellSize);
  assert.equal(midPts[2].y, pad + 10.5 * cellSize);

  // When eating, newly appended tail remains anchored cleanly at prevSnake tail cell
  const prevBeforeEat = [
    {x: 5, y: 10},
    {x: 4, y: 10},
    {x: 3, y: 10},
  ];
  const currAfterEat = [
    {x: 6, y: 10},
    {x: 5, y: 10},
    {x: 4, y: 10},
    {x: 3, y: 10},
  ];
  const eatMidPts = interpolateSnakePoints(currAfterEat, prevBeforeEat, 0.5, pad, cellSize);
  assert.equal(eatMidPts.length, 4);
  assert.equal(eatMidPts[0].x, pad + 6.0 * cellSize);
  assert.equal(eatMidPts[1].x, pad + 5.0 * cellSize);
  assert.equal(eatMidPts[2].x, pad + 4.0 * cellSize);
  assert.equal(eatMidPts[3].x, pad + 3.5 * cellSize);
});

test('interpolateHeadAngle turns smoothly along shortest arc including up <-> left wrap-around', () => {
  // Straight movement keeps exact heading
  assert.equal(interpolateHeadAngle('right', 'right', 0.25), DIR_ANGLE.right);

  // up (-PI/2) -> left (PI) must rotate -PI/2 toward -PI, never +1.5*PI clockwise
  const upToLeftStart = interpolateHeadAngle('up', 'left', 0);
  const upToLeftMid = interpolateHeadAngle('up', 'left', 0.25);
  const upToLeftEnd = interpolateHeadAngle('up', 'left', 1);
  assert.equal(upToLeftStart, DIR_ANGLE.up);
  assert.ok(upToLeftMid < DIR_ANGLE.up && upToLeftMid > -Math.PI);
  assert.ok(Math.abs(upToLeftEnd - -Math.PI) < 1e-9 || Math.abs(upToLeftEnd - Math.PI) < 1e-9);

  // left (PI) -> up (-PI/2) must rotate +PI/2 smoothly
  const leftToUpMid = interpolateHeadAngle('left', 'up', 0.25);
  assert.ok(leftToUpMid > Math.PI && leftToUpMid < Math.PI * 1.5);
});

test('computeSegmentNodeRadius preserves consistent proportions and tail tapering across board scales', () => {
  const total = 6;
  const mobileCell = 24;
  const desktopCell = 30.8;

  // Interior segments are untapered; last two taper down cleanly (0.86, 0.72)
  assert.equal(computeSegmentNodeRadius(1, total, desktopCell), desktopCell * 0.24);
  assert.ok(
    Math.abs(computeSegmentNodeRadius(4, total, desktopCell) - desktopCell * 0.24 * 0.86) < 1e-9,
  );
  assert.ok(
    Math.abs(computeSegmentNodeRadius(5, total, desktopCell) - desktopCell * 0.24 * 0.72) < 1e-9,
  );

  // Proportions stay linear with cellSize across viewport sizes
  const ratioMobile = computeSegmentNodeRadius(2, total, mobileCell) / mobileCell;
  const ratioDesktop = computeSegmentNodeRadius(2, total, desktopCell) / desktopCell;
  assert.ok(Math.abs(ratioMobile - ratioDesktop) < 1e-9);
});

// Harness simulating exact App.tsx input -> queue -> tick -> snake movement pipeline
function createPipelineHarness(initialDir: Direction = 'right') {
  const dx = initialDir === 'right' ? -1 : initialDir === 'left' ? 1 : 0;
  const dy = initialDir === 'down' ? -1 : initialDir === 'up' ? 1 : 0;
  let snake = [
    {x: 10, y: 10},
    {x: 10 + dx, y: 10 + dy},
    {x: 10 + dx * 2, y: 10 + dy * 2},
  ];
  let dir: Direction = initialDir;
  let prevDir: Direction = initialDir;
  let queue: Direction[] = [];
  let paused = false;
  let gesture = createSwipeGestureState();
  const food = {x: 18, y: 18};

  const accept = (nextDir: Direction): boolean => {
    if (paused) return false;
    const res = tryEnqueueTurn(queue, dir, nextDir, 2);
    if (!res.accepted) return false;
    queue = res.nextQueue;
    return true;
  };

  const swipe = (
    channel: 'touch' | 'pointer',
    id: number,
    points: Array<[number, number]>,
  ) => {
    if (points.length === 0) return;
    gesture = beginSwipeGesture(gesture, channel, id, points[0][0], points[0][1]);
    for (let i = 1; i < points.length - 1; i += 1) {
      gesture = advanceSwipeGesture(
        gesture,
        channel,
        id,
        points[i][0],
        points[i][1],
        accept,
      );
    }
    const last = points[points.length - 1];
    gesture = endSwipeGesture(gesture, channel, id, accept, last[0], last[1]);
  };

  const tick = () => {
    prevDir = dir;
    const stepRes = stepSnakeTick(snake, dir, queue, food, 20);
    dir = stepRes.nextDir;
    queue = stepRes.remainingQueue;
    snake = stepRes.nextSnake;
    return stepRes;
  };

  return {
    get dir() {
      return dir;
    },
    get prevDir() {
      return prevDir;
    },
    get queue() {
      return queue;
    },
    get head() {
      return snake[0];
    },
    get gesture() {
      return gesture;
    },
    setPaused(value: boolean) {
      paused = value;
      if (paused) gesture = createSwipeGestureState();
    },
    beginGesture(channel: 'touch' | 'pointer', id: number, x: number, y: number) {
      gesture = beginSwipeGesture(gesture, channel, id, x, y);
    },
    moveGesture(channel: 'touch' | 'pointer', id: number, x: number, y: number) {
      gesture = advanceSwipeGesture(gesture, channel, id, x, y, accept);
    },
    endGesture(channel: 'touch' | 'pointer', id: number, x?: number, y?: number) {
      gesture = endSwipeGesture(gesture, channel, id, accept, x, y);
    },
    keyPress: accept,
    swipe,
    tick,
  };
}

test('Phase 3: All 4 cardinal swipes move the snake in the exact intended direction', () => {
  // Moving right -> swipe up
  const hUp = createPipelineHarness('right');
  hUp.swipe('touch', 1, [[200, 300], [200, 260]]);
  hUp.tick();
  assert.equal(hUp.dir, 'up');
  assert.deepEqual(hUp.head, {x: 10, y: 9});

  // Moving right -> swipe down
  const hDown = createPipelineHarness('right');
  hDown.swipe('touch', 1, [[200, 300], [200, 340]]);
  hDown.tick();
  assert.equal(hDown.dir, 'down');
  assert.deepEqual(hDown.head, {x: 10, y: 11});

  // Moving up -> swipe left
  const hLeft = createPipelineHarness('up');
  hLeft.swipe('touch', 1, [[200, 300], [160, 300]]);
  hLeft.tick();
  assert.equal(hLeft.dir, 'left');
  assert.deepEqual(hLeft.head, {x: 9, y: 10});

  // Moving up -> swipe right
  const hRight = createPipelineHarness('up');
  hRight.swipe('touch', 1, [[200, 300], [240, 300]]);
  hRight.tick();
  assert.equal(hRight.dir, 'right');
  assert.deepEqual(hRight.head, {x: 11, y: 10});
});

test('Phase 3: Curved natural single-direction swipe never emits phantom perpendicular turns', () => {
  const h = createPipelineHarness('right');
  // Natural arched upward thumb swipe: +32px horizontal drift over -100px vertical stroke
  h.swipe('touch', 1, [
    [200, 500],
    [206, 480],
    [213, 460],
    [220, 440],
    [227, 420],
    [232, 400],
  ]);
  assert.deepEqual(h.queue, ['up']);
  h.tick();
  assert.equal(h.dir, 'up');
  assert.deepEqual(h.head, {x: 10, y: 9});
  h.tick();
  assert.equal(h.dir, 'up');
  assert.deepEqual(h.head, {x: 10, y: 8});
});

test('Phase 3: Rapid up -> left -> down and rapid right -> up -> left execute chronologically', () => {
  // Rapid up -> left -> down across tick boundaries (preserving 2-turn buffer cleanly)
  const h1 = createPipelineHarness('right');
  assert.equal(h1.keyPress('up'), true);
  assert.equal(h1.keyPress('left'), true);
  assert.deepEqual(h1.queue, ['up', 'left']);
  h1.tick();
  assert.equal(h1.dir, 'up');
  assert.deepEqual(h1.head, {x: 10, y: 9});
  assert.equal(h1.keyPress('down'), true);
  h1.tick();
  assert.equal(h1.dir, 'left');
  assert.deepEqual(h1.head, {x: 9, y: 9});
  h1.tick();
  assert.equal(h1.dir, 'down');
  assert.deepEqual(h1.head, {x: 9, y: 10});

  // Rapid right -> up -> left from initial down direction (step-by-step across 1st tick)
  const h2 = createPipelineHarness('down');
  assert.equal(h2.keyPress('right'), true);
  assert.equal(h2.keyPress('up'), true);
  assert.deepEqual(h2.queue, ['right', 'up']);
  h2.tick();
  assert.equal(h2.dir, 'right');
  assert.equal(h2.keyPress('left'), true);
  h2.tick();
  assert.equal(h2.dir, 'up');
  h2.tick();
  assert.equal(h2.dir, 'left');
});

test('Phase 3: Invalid 180 reversal, repeated identical swipes, tiny jitter, and 45-degree diagonal swipes are handled safely', () => {
  const h = createPipelineHarness('right');

  // 180 reversal rejected without mutating queue or active gesture direction
  h.beginGesture('touch', 1, 200, 300);
  h.moveGesture('touch', 1, 150, 300); // left while going right
  assert.deepEqual(h.queue, []);
  assert.equal(h.gesture.lastGestureDir, null);
  // Immediately following with valid up swipe from same touch succeeds
  h.moveGesture('touch', 1, 198, 250);
  h.endGesture('touch', 1, 198, 250);
  assert.deepEqual(h.queue, ['up']);

  // Repeated identical swipe events do not duplicate queue entries
  h.swipe('touch', 2, [[200, 300], [200, 260]]);
  h.swipe('touch', 3, [[200, 300], [200, 250]]);
  assert.deepEqual(h.queue, ['up']);

  // Very short accidental touch movement (< 22px) is ignored
  h.tick(); // consumes 'up', dir is now 'up'
  assert.equal(h.dir, 'up');
  h.swipe('touch', 4, [[200, 300], [210, 305], [212, 304]]);
  assert.deepEqual(h.queue, []);

  // Ambiguous 45-degree diagonal swipe is ignored consistently
  h.swipe('touch', 5, [[200, 300], [235, 333]]);
  assert.deepEqual(h.queue, []);
  h.tick();
  assert.equal(h.dir, 'up');
});

test('Phase 3: Multi-touch isolation, channel isolation, and touch/keyboard interleaving', () => {
  const h = createPipelineHarness('right');

  // Finger 1 starts on screen; Finger 2 tries to swipe down; Pointer tries to hijack
  h.beginGesture('touch', 10, 200, 300);
  h.beginGesture('touch', 20, 200, 300); // ignored secondary touch
  h.beginGesture('pointer', 10, 200, 300); // ignored pointer while touch active
  h.moveGesture('touch', 20, 200, 360); // Finger 2 moves down -> must be ignored!
  h.moveGesture('pointer', 10, 200, 360); // Pointer moves down -> must be ignored!
  assert.deepEqual(h.queue, []);

  // Finger 1 swipes up -> only Finger 1 steers
  h.moveGesture('touch', 10, 200, 250);
  h.endGesture('touch', 10, 200, 250);
  assert.deepEqual(h.queue, ['up']);

  // Touch followed by keyboard input
  assert.equal(h.keyPress('left'), true);
  assert.deepEqual(h.queue, ['up', 'left']);
  h.tick();
  assert.equal(h.dir, 'up');
  h.tick();
  assert.equal(h.dir, 'left');

  // Keyboard followed by touch input
  assert.equal(h.keyPress('down'), true);
  h.swipe('touch', 30, [[200, 300], [240, 300]]); // swipe right
  assert.deepEqual(h.queue, ['down', 'right']);
  h.tick();
  assert.equal(h.dir, 'down');
  h.tick();
  assert.equal(h.dir, 'right');
});

test('Phase 3: Queue overflow, pre/post-tick timing, and pause/resume isolation', () => {
  // Queue overflow rejects 3rd queued input without corrupting accepted queue
  const h = createPipelineHarness('right');
  assert.equal(h.keyPress('up'), true);
  assert.equal(h.keyPress('left'), true);
  assert.equal(h.keyPress('down'), false); // queue full (max 2)
  assert.deepEqual(h.queue, ['up', 'left']);

  // Input received immediately before tick vs immediately after tick
  h.tick(); // consumes 'up' -> dir='up', queue=['left']
  assert.equal(h.dir, 'up');
  assert.deepEqual(h.head, {x: 10, y: 9});
  assert.equal(h.keyPress('down'), true); // immediately after tick -> queued after 'left'
  assert.deepEqual(h.queue, ['left', 'down']);
  h.tick(); // consumes 'left' -> dir='left', queue=['down']
  assert.equal(h.dir, 'left');
  assert.deepEqual(h.head, {x: 9, y: 9});
  h.tick(); // consumes 'down' -> dir='down', queue=[]
  assert.equal(h.dir, 'down');
  assert.deepEqual(h.head, {x: 9, y: 10});

  // Pause discards any in-flight swipe and rejects inputs until resumed
  h.beginGesture('touch', 1, 200, 300);
  h.setPaused(true);
  h.moveGesture('touch', 1, 240, 300); // stale finger move while paused
  assert.equal(h.keyPress('left'), false);
  assert.deepEqual(h.queue, []);
  h.setPaused(false);
  // Old touch id 1 cannot resume stale stroke after pause without new touchstart
  h.moveGesture('touch', 1, 280, 300);
  assert.deepEqual(h.queue, []);
  // Fresh swipe after resume works cleanly
  h.swipe('touch', 2, [[200, 300], [160, 300]]);
  assert.deepEqual(h.queue, ['left']);
  h.tick();
  assert.equal(h.dir, 'left');
  assert.deepEqual(h.head, {x: 8, y: 10});
});
