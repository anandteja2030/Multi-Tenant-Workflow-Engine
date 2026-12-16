export class AppError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_ERROR', details = [], cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = new.target.name;
    this.status = status;
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed.', details = []) {
    super(message, { status: 422, code: 'VALIDATION_ERROR', details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required for this route.') {
    super(message, { status: 401, code: 'UNAUTHENTICATED' });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have access to this resource.') {
    super(message, { status: 403, code: 'FORBIDDEN' });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'The requested resource was not found.') {
    super(message, { status: 404, code: 'NOT_FOUND' });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'The request conflicts with existing data.') {
    super(message, { status: 409, code: 'CONFLICT' });
  }
}

export class InvalidStateTransitionError extends AppError {
  constructor(message = 'The requested state transition is not allowed.') {
    super(message, { status: 409, code: 'INVALID_STATE_TRANSITION' });
  }
}

export class ActiveExecutionConflictError extends AppError {
  constructor(
    message = 'An active execution already exists for this workflow. Wait for it to finish or cancel it.',
  ) {
    super(message, { status: 409, code: 'ACTIVE_EXECUTION_EXISTS' });
  }
}

export class TenantIsolationError extends AppError {
  constructor(message = 'The supplied data conflicts with the verified tenant context.') {
    super(message, { status: 403, code: 'TENANT_ISOLATION_VIOLATION' });
  }
}

export class MissingTenantContextError extends AppError {
  constructor(message = 'A verified tenant context is required for this operation.') {
    super(message, { status: 500, code: 'TENANT_CONTEXT_REQUIRED' });
  }
}

export class AuthenticationConfigurationError extends AppError {
  constructor(message = 'API key authentication is not configured.') {
    super(message, { status: 500, code: 'AUTH_CONFIGURATION_ERROR' });
  }
}

export class DatabaseConfigurationError extends AppError {
  constructor(message = 'MongoDB configuration is missing or invalid.') {
    super(message, { status: 500, code: 'DATABASE_CONFIGURATION_ERROR' });
  }
}

export class DatabaseConnectionError extends AppError {
  constructor(message = 'Could not connect to MongoDB.', options = {}) {
    super(message, { ...options, status: 503, code: 'DATABASE_CONNECTION_ERROR' });
  }
}

export class DatabaseNotConnectedError extends AppError {
  constructor(message = 'The database connection is not ready.') {
    super(message, { status: 503, code: 'DATABASE_NOT_CONNECTED' });
  }
}
