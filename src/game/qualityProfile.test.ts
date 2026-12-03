import test from 'node:test';
import assert from 'node:assert/strict';
import {
  interpolateSnakePoints,
  interpolateSnakePointsInto,
} from './chromaEngine';
import {
  computeOptimalBackingSize,
  getQualitySettings,
  quantizeFadeStep,
  resolveQualityTier,
  stepDownQualityTier,
} from './qualityProfile';

test('resolveQualityTier classifies OPPO A55 / entry-level Android, mid-range, reduced motion, and flagship/desktop devices', () => {
  // Older Android smartphone (e.g., OPPO A55: 4GB or 3GB / Android mobile UA)
  assert.equal(
    resolveQualityTier({
      hardwareConcurrency: 8,
      deviceMemory: 3,
      viewportWidth: 360,
      viewportHeight: 800,
      userAgent: 'Mozilla/5.0 (Linux; Android 11; CPH2325)',
    }),
    'low',
  );

  // Quad-core budget Android phone
  assert.equal(
    resolveQualityTier({
      hardwareConcurrency: 4,
      viewportWidth: 360,
      viewportHeight: 740,
      userAgent: 'Mozilla/5.0 (Linux; Android 10; SM-A015F)',
    }),
    'low',
  );

  // Reduced motion always forces low-overhead visual profile
  assert.equal(
    resolveQualityTier({
      hardwareConcurrency: 12,
      deviceMemory: 16,
      reducedMotion: true,
    }),
    'low',
  );

  // Mid-range 4GB mobile device
  assert.equal(
    resolveQualityTier({
      hardwareConcurrency: 8,
      deviceMemory: 4,
      viewportWidth: 390,
      viewportHeight: 844,
      userAgent: 'Mozilla/5.0 (Linux; Android 13)',
    }),
    'mid',
  );

  // iPhone (hardwareConcurrency/deviceMemory often omitted by Safari -> balanced mid profile on narrow viewport)
  assert.equal(
    resolveQualityTier({
      viewportWidth: 390,
      viewportHeight: 844,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    }),
    'mid',
  );

  // Modern desktop / flagship with >= 8 cores & >= 8GB RAM
  assert.equal(
    resolveQualityTier({
      hardwareConcurrency: 8,
      deviceMemory: 8,
      viewportWidth: 1440,
      viewportHeight: 900,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    }),
    'high',
  );
});

test('computeOptimalBackingSize prevents supersampling waste on small DPR screens and preserves high-res crispness', () => {
  const low = getQualitySettings('low');
  // 360x800 phone -> canvas is ~344x344 CSS px; low tier caps backing around 430x430 instead of 1280x1280 (89% pixel fill reduction!)
  const smallPhone = computeOptimalBackingSize(344, 344, 2, low.maxDpr, 640, 640);
  assert.equal(smallPhone.width, 430);
  assert.equal(smallPhone.height, 430);

  // High-tier desktop with 640 CSS px at DPR 2 gets full crisp 1280x1280
  const high = getQualitySettings('high');
  const desktop = computeOptimalBackingSize(640, 640, 2, high.maxDpr, 640, 640);
  assert.equal(desktop.width, 1280);
  assert.equal(desktop.height, 1280);

  // 320px compact phone still meets minimum legible backing floor (360px)
  const miniPhone = computeOptimalBackingSize(304, 304, 1, low.maxDpr, 640, 640);
  assert.equal(miniPhone.width, 360);
});

test('stepDownQualityTier and quantizeFadeStep degrade gracefully without exceeding bounds', () => {
  assert.equal(stepDownQualityTier('high'), 'mid');
  assert.equal(stepDownQualityTier('mid'), 'low');
  assert.equal(stepDownQualityTier('low'), 'low');

  assert.equal(quantizeFadeStep(0, 0.14), 0);
  assert.equal(quantizeFadeStep(1, 0.14), 1);
  assert.ok(quantizeFadeStep(0.35, 0.14) >= 0.28 && quantizeFadeStep(0.35, 0.14) <= 0.43);
});

test('interpolateSnakePointsInto reuses buffer cleanly and matches interpolateSnakePoints exactly', () => {
  const snake = [
    {x: 6, y: 9},
    {x: 6, y: 10},
    {x: 5, y: 10},
    {x: 4, y: 10},
  ];
  const prevSnake = [
    {x: 6, y: 10},
    {x: 5, y: 10},
    {x: 4, y: 10},
  ];

  const scratch: Array<{x: number; y: number}> = [];
  interpolateSnakePointsInto(scratch, snake, prevSnake, 0.4, 12, 30);
  const direct = interpolateSnakePoints(snake, prevSnake, 0.4, 12, 30);
  assert.deepEqual(scratch, direct);

  // Shrinking length reuses array safely without leaving stale tail points
  const shorter = [
    {x: 7, y: 9},
    {x: 6, y: 9},
  ];
  const ref = scratch[0];
  interpolateSnakePointsInto(scratch, shorter, snake, 0.75, 12, 30);
  assert.equal(scratch.length, 2);
  assert.equal(scratch[0], ref);
  assert.deepEqual(scratch, interpolateSnakePoints(shorter, snake, 0.75, 12, 30));
});
