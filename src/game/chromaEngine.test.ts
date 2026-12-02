import test from 'node:test';
import assert from 'node:assert/strict';
import {CHROMA_THEMES} from './constants';
import {
  computeTickMs,
  enqueueDirection,
  getThemeForScore,
  interpolateTheme,
  spawnFoodCell,
  stepSnakeTick,
} from './chromaEngine';

test('computeTickMs scales down with score and respects difficulty + assist', () => {
  const startNormal = computeTickMs('normal', 0, false);
  const midNormal = computeTickMs('normal', 20, false);
  const maxNormal = computeTickMs('normal', 200, false);
  assert.equal(startNormal, 120);
  assert.ok(midNormal < startNormal);
  assert.equal(maxNormal, 70);

  const easyStart = computeTickMs('easy', 0, false);
  const hardStart = computeTickMs('hard', 0, false);
  assert.ok(easyStart > startNormal);
  assert.ok(hardStart < startNormal);

  const assistNormal = computeTickMs('normal', 0, true);
  assert.ok(assistNormal > startNormal);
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

test('enqueueDirection buffers quick 90-degree turns and rejects 180 reversals', () => {
  let q = enqueueDirection([], 'right', 'left');
  assert.deepEqual(q, []); // 180 reversal rejected

  q = enqueueDirection([], 'right', 'up');
  assert.deepEqual(q, ['up']);

  // Rapid U-turn queued cleanly: up -> left (valid from up, even though currentDir is right!)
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

test('stepSnakeTick handles movement, food eating, tail-vacate fairness, wall collision, and victory', () => {
  // 1. Normal movement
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

  // 2. Eating food grows snake and spawns new food
  const eatRes = stepSnakeTick(snake, 'right', [], {x: 6, y: 5}, 20, () => 0);
  assert.equal(eatRes.outcome, 'ate');
  assert.equal(eatRes.nextSnake.length, 4);
  assert.deepEqual(eatRes.nextSnake[0], {x: 6, y: 5});
  assert.ok(eatRes.nextFood !== null);

  // 3. Moving into the vacating tail cell is legal when not eating
  const loopSnake = [
    {x: 2, y: 2},
    {x: 3, y: 2},
    {x: 3, y: 3},
    {x: 2, y: 3},
  ];
  const tailVacateRes = stepSnakeTick(loopSnake, 'left', ['down'], {x: 0, y: 0}, 10);
  assert.equal(tailVacateRes.outcome, 'moved');
  assert.deepEqual(tailVacateRes.nextSnake[0], {x: 2, y: 3});

  // 4. Wall collision
  const wallRes = stepSnakeTick([{x: 0, y: 0}], 'left', [], {x: 2, y: 2}, 10);
  assert.equal(wallRes.outcome, 'collision');
  assert.equal(wallRes.reason, 'wall');

  // 5. Full board triggers victory
  const almostFull = [
    {x: 0, y: 0},
    {x: 0, y: 1},
    {x: 1, y: 1},
  ];
  const victoryRes = stepSnakeTick(almostFull, 'up', ['right'], {x: 1, y: 0}, 2);
  assert.equal(victoryRes.outcome, 'victory');
  assert.equal(victoryRes.nextSnake.length, 4);
});
