import { InvalidStateTransitionError } from '../../shared/errors/index.js';
import {
  EXECUTION_STATUSES,
  EXECUTION_TRANSITIONS,
  SAGA_STATUSES,
  SAGA_TRANSITIONS,
  TERMINAL_EXECUTION_STATUSES,
} from './execution.constants.js';

export function canTransitionExecution(fromState, toState) {
  return Boolean(EXECUTION_TRANSITIONS[fromState]?.includes(toState));
}

export function assertExecutionTransition(fromState, toState) {
  if (!EXECUTION_STATUSES.includes(fromState) || !EXECUTION_STATUSES.includes(toState)) {
    throw new InvalidStateTransitionError(
      `Invalid execution state transition from "${fromState}" to "${toState}".`,
    );
  }

  if (!canTransitionExecution(fromState, toState)) {
    throw new InvalidStateTransitionError(
      `Invalid execution state transition from "${fromState}" to "${toState}".`,
    );
  }
}

export function canTransitionSaga(fromState, toState) {
  return Boolean(SAGA_TRANSITIONS[fromState]?.includes(toState));
}

export function assertSagaTransition(fromState, toState) {
  if (!SAGA_STATUSES.includes(fromState) || !SAGA_STATUSES.includes(toState)) {
    throw new InvalidStateTransitionError(
      `Invalid saga state transition from "${fromState}" to "${toState}".`,
    );
  }

  if (!canTransitionSaga(fromState, toState)) {
    throw new InvalidStateTransitionError(
      `Invalid saga state transition from "${fromState}" to "${toState}".`,
    );
  }
}

export function isTerminalExecutionStatus(status) {
  return TERMINAL_EXECUTION_STATUSES.includes(status);
}
