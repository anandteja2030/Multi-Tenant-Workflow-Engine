import mongoose from 'mongoose';
import { AppError, ConflictError, TenantIsolationError, ValidationError } from '../shared/errors/index.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError(`${label} must be an object.`);
  }

  return value;
}

export function assertValidObjectId(value, resourceName) {
  let hex;

  if (value instanceof mongoose.Types.ObjectId) {
    hex = value.toHexString();
  } else if (typeof value === 'string') {
    hex = value.trim();
  }

  if (!hex || !OBJECT_ID_PATTERN.test(hex)) {
    throw new ValidationError(`A valid ${resourceName} ID is required.`);
  }

  return hex.toLowerCase();
}

export function assertTenantIdMatches(input, tenantId) {
  if (!Object.prototype.hasOwnProperty.call(input, 'tenantId')) {
    return;
  }

  const supplied = input.tenantId;
  let suppliedTenantId = null;

  if (supplied && typeof supplied === 'object' && typeof supplied.toHexString === 'function') {
    suppliedTenantId = supplied.toHexString().toLowerCase();
  } else if (typeof supplied === 'string') {
    suppliedTenantId = supplied.trim().toLowerCase();
  }

  if (suppliedTenantId !== tenantId) {
    throw new TenantIsolationError();
  }
}

export function pickFields(input, allowedFields, resourceName) {
  const picked = {};

  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(input, field) && input[field] !== undefined) {
      picked[field] = input[field];
    }
  }

  if (Object.keys(picked).length === 0) {
    throw new ValidationError(`No valid ${resourceName} fields were provided.`);
  }

  return picked;
}

function translateDatabaseError(error, resourceName) {
  if (error instanceof AppError) {
    return error;
  }

  if (error?.name === 'ValidationError') {
    const details = Object.values(error.errors ?? {}).map((item) => ({
      field: item.path,
      message: item.message,
    }));
    return new ValidationError(`${resourceName} validation failed.`, details);
  }

  if (error?.name === 'CastError') {
    return new ValidationError(`Invalid value for ${error.path}.`, [
      { field: error.path, message: error.message },
    ]);
  }

  if (error?.code === 11000) {
    return new ConflictError(`A ${resourceName} with the same unique value already exists.`);
  }

  return error;
}

export async function runDatabaseOperation(operation, resourceName) {
  try {
    return await operation();
  } catch (error) {
    throw translateDatabaseError(error, resourceName);
  }
}
