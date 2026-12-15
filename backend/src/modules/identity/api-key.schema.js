import { z } from 'zod';
import { ValidationError } from '../../shared/errors/index.js';
import { API_KEY_SCOPES } from './identity.constants.js';

const expiresAtSchema = z
  .string()
  .trim()
  .min(1, 'expiresAt must be a valid ISO-8601 date.')
  .refine(
    (value) => {
      const timestamp = Date.parse(value);
      return !Number.isNaN(timestamp) && timestamp > Date.now();
    },
    { message: 'expiresAt must be a valid future ISO-8601 date.' },
  );

export const createApiKeyInputSchema = z
  .object({
    scopes: z
      .array(z.enum(API_KEY_SCOPES, { message: 'API key scope is not supported.' }))
      .min(1, 'Provide at least one scope.')
      .max(API_KEY_SCOPES.length, 'Too many scopes were provided.')
      .optional(),
    expiresAt: expiresAtSchema.nullable().optional(),
  })
  .strict();

export function parseApiKeyInput(input) {
  const result = createApiKeyInputSchema.safeParse(input ?? {});

  if (result.success) {
    return result.data;
  }

  const details = result.error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : undefined,
    message: issue.message,
  }));

  throw new ValidationError('API key request validation failed.', details);
}
