export type RunPhase = 'IDLE' | 'ACTIVE' | 'DYING' | 'ENDED';

export type EndOutcome = 'GAME_OVER' | 'VICTORY';

export type StartOrigin =
  | 'title'
  | 'end_screen'
  | 'pause_restart'
  | 'autostart';

export interface RunLifecycleState {
  sessionId: number;
  phase: RunPhase;
  endOutcome: EndOutcome | null;
  endedSessionId: number | null;
  deathTimerSec: number;
}

export interface StartRunTransition {
  accepted: boolean;
  nextState: RunLifecycleState;
}

export interface CollisionDeathTransition {
  accepted: boolean;
  immediateEnd: boolean;
  nextState: RunLifecycleState;
}

export interface DeathTimerTransition {
  justEnded: boolean;
  nextState: RunLifecycleState;
}

export interface VictoryTransition {
  accepted: boolean;
  nextState: RunLifecycleState;
}

export interface ExitMenuTransition {
  accepted: boolean;
  nextState: RunLifecycleState;
}

export function createRunLifecycleState(): RunLifecycleState {
  return {
    sessionId: 0,
    phase: 'IDLE',
    endOutcome: null,
    endedSessionId: null,
    deathTimerSec: 0,
  };
}

export function tryStartRun(
  state: RunLifecycleState,
  origin: StartOrigin,
  options?: {isMenuOpen?: boolean},
): StartRunTransition {
  if (origin === 'title') {
    if (state.phase !== 'IDLE') {
      return {accepted: false, nextState: state};
    }
  } else if (origin === 'end_screen') {
    if (state.phase !== 'ENDED') {
      return {accepted: false, nextState: state};
    }
  } else if (origin === 'pause_restart') {
    if (state.phase !== 'ACTIVE' || !options?.isMenuOpen) {
      return {accepted: false, nextState: state};
    }
  } else if (origin === 'autostart') {
    if (state.phase !== 'IDLE' || state.sessionId !== 0) {
      return {accepted: false, nextState: state};
    }
  }

  return {
    accepted: true,
    nextState: {
      sessionId: state.sessionId + 1,
      phase: 'ACTIVE',
      endOutcome: null,
      endedSessionId: null,
      deathTimerSec: 0,
    },
  };
}

export function tryBeginCollisionDeath(
  state: RunLifecycleState,
  expectedSessionId: number,
  deathDurationSec: number,
): CollisionDeathTransition {
  if (
    state.sessionId !== expectedSessionId ||
    state.phase !== 'ACTIVE' ||
    state.endedSessionId === state.sessionId
  ) {
    return {accepted: false, immediateEnd: false, nextState: state};
  }

  const safeDuration = Math.max(0, deathDurationSec);
  if (safeDuration <= 0) {
    return {
      accepted: true,
      immediateEnd: true,
      nextState: {
        ...state,
        phase: 'ENDED',
        endOutcome: 'GAME_OVER',
        endedSessionId: state.sessionId,
        deathTimerSec: 0,
      },
    };
  }

  return {
    accepted: true,
    immediateEnd: false,
    nextState: {
      ...state,
      phase: 'DYING',
      deathTimerSec: safeDuration,
    },
  };
}

export function advanceDeathTimer(
  state: RunLifecycleState,
  expectedSessionId: number,
  deltaSec: number,
): DeathTimerTransition {
  if (
    state.sessionId !== expectedSessionId ||
    state.phase !== 'DYING' ||
    state.endedSessionId === state.sessionId
  ) {
    return {justEnded: false, nextState: state};
  }

  const remaining = state.deathTimerSec - Math.max(0, deltaSec);
  if (remaining > 0) {
    return {
      justEnded: false,
      nextState: {
        ...state,
        deathTimerSec: remaining,
      },
    };
  }

  return {
    justEnded: true,
    nextState: {
      ...state,
      phase: 'ENDED',
      endOutcome: 'GAME_OVER',
      endedSessionId: state.sessionId,
      deathTimerSec: 0,
    },
  };
}

export function forceFinishDying(
  state: RunLifecycleState,
  expectedSessionId: number,
): DeathTimerTransition {
  if (
    state.sessionId !== expectedSessionId ||
    state.phase !== 'DYING' ||
    state.endedSessionId === state.sessionId
  ) {
    return {justEnded: false, nextState: state};
  }

  return {
    justEnded: true,
    nextState: {
      ...state,
      phase: 'ENDED',
      endOutcome: 'GAME_OVER',
      endedSessionId: state.sessionId,
      deathTimerSec: 0,
    },
  };
}

export function tryCompleteVictory(
  state: RunLifecycleState,
  expectedSessionId: number,
): VictoryTransition {
  if (
    state.sessionId !== expectedSessionId ||
    state.phase !== 'ACTIVE' ||
    state.endedSessionId === state.sessionId
  ) {
    return {accepted: false, nextState: state};
  }

  return {
    accepted: true,
    nextState: {
      ...state,
      phase: 'ENDED',
      endOutcome: 'VICTORY',
      endedSessionId: state.sessionId,
      deathTimerSec: 0,
    },
  };
}

export function tryExitToMenu(state: RunLifecycleState): ExitMenuTransition {
  if (state.phase === 'IDLE') {
    return {accepted: false, nextState: state};
  }

  return {
    accepted: true,
    nextState: {
      sessionId: state.sessionId + 1,
      phase: 'IDLE',
      endOutcome: null,
      endedSessionId: null,
      deathTimerSec: 0,
    },
  };
}

export function canSteerRun(
  state: RunLifecycleState,
  isAnyModalOpen: boolean,
): boolean {
  return state.phase === 'ACTIVE' && !isAnyModalOpen;
}

export function canPauseRun(
  state: RunLifecycleState,
  isAnyModalOpen: boolean,
): boolean {
  return state.phase === 'ACTIVE' && !isAnyModalOpen;
}

export function canStepSimulation(
  state: RunLifecycleState,
  expectedSessionId: number,
  isAnyModalOpen: boolean,
): boolean {
  return (
    state.sessionId === expectedSessionId &&
    state.phase === 'ACTIVE' &&
    !isAnyModalOpen
  );
}

export function tryRecordSessionOutcome(
  submittedSessions: Set<number>,
  state: RunLifecycleState,
  expectedSessionId: number,
  outcome: EndOutcome,
): boolean {
  if (
    state.sessionId !== expectedSessionId ||
    state.phase !== 'ENDED' ||
    state.endOutcome !== outcome ||
    state.endedSessionId !== expectedSessionId ||
    submittedSessions.has(expectedSessionId)
  ) {
    return false;
  }
  submittedSessions.add(expectedSessionId);
  return true;
}
