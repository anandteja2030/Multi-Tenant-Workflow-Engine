export class NodeExecutionError extends Error {
  constructor(code, message, { retryable = false, details = undefined } = {}) {
    super(message);
    this.name = 'NodeExecutionError';
    this.code = code;
    this.retryable = retryable;
    this.details = details;
    Error.captureStackTrace?.(this, NodeExecutionError);
  }
}

export function sanitizeErrorMessage(error) {
  if (error instanceof NodeExecutionError) {
    return { code: error.code, message: error.message };
  }

  return {
    code: 'EXECUTION_ERROR',
    message: 'The node failed during execution.',
  };
}

export function createExecutionFailure(code, message, nodeId = null) {
  return {
    code,
    message,
    ...(nodeId === null ? {} : { nodeId }),
  };
}
