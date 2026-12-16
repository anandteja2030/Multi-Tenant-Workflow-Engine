import { NodeExecutionError } from '../execution/execution.errors.js';

export class SandboxError extends NodeExecutionError {
  constructor(code, message, details = undefined) {
    super(code, message, { details });
    this.name = 'SandboxError';
  }
}

export function toSandboxError(error, fallbackCode = 'SANDBOX_ERROR') {
  if (error instanceof SandboxError) {
    return error;
  }
  if (error instanceof NodeExecutionError) {
    return new SandboxError(error.code, error.message, error.details);
  }
  const message =
    typeof error?.message === 'string' && error.message.trim().length > 0
      ? error.message.trim().slice(0, 500)
      : 'The sandbox execution failed.';
  return new SandboxError(fallbackCode, message);
}