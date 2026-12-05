import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceDeathTimer,
  canPauseRun,
  canSteerRun,
  canStepSimulation,
  createRunLifecycleState,
  EndOutcome,
  forceFinishDying,
  tryBeginCollisionDeath,
  tryCompleteVictory,
  tryExitToMenu,
  tryRecordSessionOutcome,
  tryStartRun,
} from './runLifecycle';
import {computeTickMs, getThemeForScore, stepSnakeTick} from './chromaEngine';

function createRunSimulator() {
  let lifecycle = createRunLifecycleState();
  const submittedSessions = new Set<number>();
  let gameOverCount = 0;
  let victoryCount = 0;
  let crashImpactCount = 0;
  let defeatAudioCount = 0;
  let exitNavCount = 0;
  let gamesStartedCount = 0;
  let submissionsCount = 0;
  let paused = false;

  const start = (origin: 'title' | 'end_screen' | 'pause_restart' | 'autostart') => {
    const res = tryStartRun(lifecycle, origin, {isMenuOpen: paused});
    if (!res.accepted) return false;
    lifecycle = res.nextState;
    paused = false;
    gamesStartedCount += 1;
    return true;
  };

  const exitToMenu = () => {
    const res = tryExitToMenu(lifecycle);
    if (!res.accepted) return false;
    lifecycle = res.nextState;
    paused = false;
    exitNavCount += 1;
    return true;
  };

  const finalize = (outcome: EndOutcome, sessionId: number) => {
    if (!tryRecordSessionOutcome(submittedSessions, lifecycle, sessionId, outcome)) {
      return false;
    }
    submissionsCount += 1;
    if (outcome === 'GAME_OVER') {
      gameOverCount += 1;
      defeatAudioCount += 1;
    } else {
      victoryCount += 1;
    }
    return true;
  };

  const collide = (sessionId: number, deathDurationSec = 0.3) => {
    const res = tryBeginCollisionDeath(lifecycle, sessionId, deathDurationSec);
    if (!res.accepted) return false;
    lifecycle = res.nextState;
    crashImpactCount += 1;
    if (res.immediateEnd) {
      finalize('GAME_OVER', sessionId);
    }
    return true;
  };

  const tickDeath = (sessionId: number, deltaSec: number) => {
    const res = advanceDeathTimer(lifecycle, sessionId, deltaSec);
    lifecycle = res.nextState;
    if (res.justEnded) {
      finalize('GAME_OVER', sessionId);
    }
    return res.justEnded;
  };

  return {
    get lifecycle() {
      return lifecycle;
    },
    get counts() {
      return {
        gameOverCount,
        victoryCount,
        crashImpactCount,
        defeatAudioCount,
        exitNavCount,
        gamesStartedCount,
        submissionsCount,
      };
    },
    setPaused(next: boolean) {
      paused = next;
    },
    start,
    exitToMenu,
    collide,
    tickDeath,
    finalize,
    completeVictory(sessionId: number) {
      const res = tryCompleteVictory(lifecycle, sessionId);
      if (!res.accepted) return false;
      lifecycle = res.nextState;
      return finalize('VICTORY', sessionId);
    },
    forceDyingEnd(sessionId: number) {
      const res = forceFinishDying(lifecycle, sessionId);
      lifecycle = res.nextState;
      if (res.justEnded) {
        return finalize('GAME_OVER', sessionId);
      }
      return false;
    },
  };
}

test('1. Wall collision triggers Game Over, crash impact, and audio motif strictly once', () => {
  const sim = createRunSimulator();
  assert.equal(sim.start('title'), true);
  const s1 = sim.lifecycle.sessionId;

  const wallStep = stepSnakeTick([{x: 0, y: 10}], 'left', [], {x: 5, y: 5}, 20);
  assert.equal(wallStep.outcome, 'collision');
  assert.equal(wallStep.reason, 'wall');

  assert.equal(sim.collide(s1, 0.3), true);
  assert.equal(sim.lifecycle.phase, 'DYING');

  // Advance through death timer across several frames
  assert.equal(sim.tickDeath(s1, 0.12), false);
  assert.equal(sim.tickDeath(s1, 0.12), false);
  assert.equal(sim.tickDeath(s1, 0.12), true);

  // Subsequent RAF ticks before React commit cannot re-trigger
  assert.equal(sim.tickDeath(s1, 0.12), false);
  assert.equal(sim.collide(s1, 0.3), false);

  assert.deepEqual(sim.counts, {
    gameOverCount: 1,
    victoryCount: 0,
    crashImpactCount: 1,
    defeatAudioCount: 1,
    exitNavCount: 0,
    gamesStartedCount: 1,
    submissionsCount: 1,
  });
});

test('2. Self-collision triggers Game Over strictly once', () => {
  const sim = createRunSimulator();
  assert.equal(sim.start('title'), true);
  const s1 = sim.lifecycle.sessionId;

  const selfSnake = [
    {x: 5, y: 5},
    {x: 6, y: 5},
    {x: 6, y: 6},
    {x: 5, y: 6},
    {x: 4, y: 6},
  ];
  const selfStep = stepSnakeTick(selfSnake, 'left', ['down'], {x: 1, y: 1}, 20);
  assert.equal(selfStep.outcome, 'collision');
  assert.equal(selfStep.reason, 'self');

  assert.equal(sim.collide(s1, 0.05), true);
  assert.equal(sim.tickDeath(s1, 0.05), true);
  assert.equal(sim.tickDeath(s1, 0.05), false);

  assert.equal(sim.counts.gameOverCount, 1);
  assert.equal(sim.counts.defeatAudioCount, 1);
  assert.equal(sim.counts.submissionsCount, 1);
});

test('3. Multiple collision checks in the same frame produce exactly one result', () => {
  const sim = createRunSimulator();
  assert.equal(sim.start('title'), true);
  const s1 = sim.lifecycle.sessionId;

  // Simulate multi-substep frame firing collision 5 times synchronously
  for (let i = 0; i < 5; i += 1) {
    sim.collide(s1, 0.3);
  }
  assert.equal(sim.counts.crashImpactCount, 1);
  assert.equal(sim.lifecycle.phase, 'DYING');

  // Even with immediate end (deathDurationSec = 0) repeated 5 times
  const simImmediate = createRunSimulator();
  assert.equal(simImmediate.start('title'), true);
  const sImm = simImmediate.lifecycle.sessionId;
  for (let i = 0; i < 5; i += 1) {
    simImmediate.collide(sImm, 0);
  }
  assert.equal(simImmediate.counts.gameOverCount, 1);
  assert.equal(simImmediate.counts.crashImpactCount, 1);
  assert.equal(simImmediate.counts.submissionsCount, 1);
});

test('4. Rapid repeated input during collision, game over, start, and exit cannot duplicate actions', () => {
  const sim = createRunSimulator();

  // Rapid double-click on PLAY GAME from title
  assert.equal(sim.start('title'), true);
  assert.equal(sim.start('title'), false);
  assert.equal(sim.counts.gamesStartedCount, 1);

  const s1 = sim.lifecycle.sessionId;
  assert.equal(canSteerRun(sim.lifecycle, false), true);
  assert.equal(canPauseRun(sim.lifecycle, false), true);

  // Trigger collision -> steering & pausing are immediately locked out synchronously
  assert.equal(sim.collide(s1, 0.3), true);
  assert.equal(canSteerRun(sim.lifecycle, false), false);
  assert.equal(canPauseRun(sim.lifecycle, false), false);
  assert.equal(canStepSimulation(sim.lifecycle, s1, false), false);

  assert.equal(sim.tickDeath(s1, 0.35), true);
  assert.equal(sim.lifecycle.phase, 'ENDED');

  // Rapid triple-click on TRY AGAIN -> only starts 1 new run
  assert.equal(sim.start('end_screen'), true);
  assert.equal(sim.start('end_screen'), false);
  assert.equal(sim.start('end_screen'), false);
  assert.equal(sim.counts.gamesStartedCount, 2);
});

test('5. Exit navigation happens once and never triggers a game-over event or submission', () => {
  const sim = createRunSimulator();
  assert.equal(sim.start('title'), true);

  // Exit from active/paused run (or double-clicked Main Menu button)
  assert.equal(sim.exitToMenu(), true);
  assert.equal(sim.exitToMenu(), false);
  assert.equal(sim.exitToMenu(), false);

  assert.equal(sim.lifecycle.phase, 'IDLE');
  assert.equal(sim.counts.exitNavCount, 1);
  assert.equal(sim.counts.gameOverCount, 0);
  assert.equal(sim.counts.defeatAudioCount, 0);
  assert.equal(sim.counts.submissionsCount, 0);

  // Also test exiting during DYING cancels death cleanly without triggering GAME_OVER
  assert.equal(sim.start('title'), true);
  const s2 = sim.lifecycle.sessionId;
  assert.equal(sim.collide(s2, 0.3), true);
  assert.equal(sim.exitToMenu(), true);
  assert.equal(sim.exitToMenu(), false);
  assert.equal(sim.tickDeath(s2, 0.5), false);
  assert.equal(sim.counts.gameOverCount, 0);
  assert.equal(sim.counts.defeatAudioCount, 0);
});

test('6 & 7. Restart and re-entry create one clean session and reject duplicate pause-restarts', () => {
  const sim = createRunSimulator();
  assert.equal(sim.start('title'), true);
  const s1 = sim.lifecycle.sessionId;

  // Pause and click Restart Run twice rapidly
  sim.setPaused(true);
  assert.equal(sim.start('pause_restart'), true);
  assert.equal(sim.start('pause_restart'), false); // paused was cleared synchronously
  const s2 = sim.lifecycle.sessionId;
  assert.equal(s2, s1 + 1);
  assert.equal(sim.counts.gamesStartedCount, 2);

  // Exit to menu and re-enter via title
  assert.equal(sim.exitToMenu(), true);
  assert.equal(sim.start('title'), true);
  const s3 = sim.lifecycle.sessionId;
  assert.ok(s3 > s2);
  assert.equal(sim.lifecycle.phase, 'ACTIVE');
});

test('8. Score / outcome submission happens strictly once per ended session', () => {
  const sim = createRunSimulator();
  assert.equal(sim.start('title'), true);
  const s1 = sim.lifecycle.sessionId;

  assert.equal(sim.completeVictory(s1), true);
  // Repeated victory or finalize attempts on same session are ignored
  assert.equal(sim.completeVictory(s1), false);
  assert.equal(sim.finalize('VICTORY', s1), false);
  assert.equal(sim.finalize('GAME_OVER', s1), false);

  assert.equal(sim.counts.victoryCount, 1);
  assert.equal(sim.counts.gameOverCount, 0);
  assert.equal(sim.counts.submissionsCount, 1);
});

test('9. Stale callbacks from an old session cannot affect a restarted or exited session', () => {
  const sim = createRunSimulator();
  assert.equal(sim.start('title'), true);
  const oldSessionId = sim.lifecycle.sessionId;

  // Player collides and restarts immediately after game over
  assert.equal(sim.collide(oldSessionId, 0.3), true);
  assert.equal(sim.tickDeath(oldSessionId, 0.35), true);
  assert.equal(sim.start('end_screen'), true);
  const newSessionId = sim.lifecycle.sessionId;
  assert.notEqual(newSessionId, oldSessionId);

  // Stale collision, death tick, forceDying, victory, and simulation check from oldSessionId
  assert.equal(canStepSimulation(sim.lifecycle, oldSessionId, false), false);
  assert.equal(sim.collide(oldSessionId, 0.3), false);
  assert.equal(sim.tickDeath(oldSessionId, 1.0), false);
  assert.equal(sim.forceDyingEnd(oldSessionId), false);
  assert.equal(sim.completeVictory(oldSessionId), false);
  assert.equal(sim.finalize('GAME_OVER', oldSessionId), false);

  // New session remains completely healthy and ACTIVE
  assert.equal(sim.lifecycle.phase, 'ACTIVE');
  assert.equal(sim.lifecycle.sessionId, newSessionId);
  assert.equal(canStepSimulation(sim.lifecycle, newSessionId, false), true);
});

test('10. Existing gameplay speeds, 10 worlds, and scoring thresholds remain intact', () => {
  assert.equal(computeTickMs('easy', 0, false), 210);
  assert.equal(computeTickMs('normal', 0, false), 160);
  assert.equal(computeTickMs('hard', 0, false), 120);
  assert.equal(getThemeForScore(0).theme.name, 'Meadow');
  assert.equal(getThemeForScore(45).theme.name, 'Chroma');
  assert.equal(getThemeForScore(45).index, 9);
});
