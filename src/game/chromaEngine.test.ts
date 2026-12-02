import test from 'node:test';
import assert from 'node:assert/strict';
import {CHROMA_THEMES} from './constants';
import {
  computeSegmentNodeRadius,
  computeTickMs,
  detectSwipeDirection,
  DIR_ANGLE,
  enqueueDirection,
  getThemeForScore,
  interpolateHeadAngle,
  interpolateSnakePoints,
  interpolateTheme,
  spawnFoodCell,
  stepSnakeTick,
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
