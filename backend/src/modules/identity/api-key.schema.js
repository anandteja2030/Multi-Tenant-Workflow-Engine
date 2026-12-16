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

export const rotateApiKeyInputSchema = z
  .object({
    expiresAt: expiresAtSchema.nullable().optional(),
  })
  .strict();

export const listApiKeysQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    skip: z.coerce.number().int().min(0).optional(),
  })
  .strict();

function parseOrThrow(schema, input, message) {
  const result = schema.safeParse(input);

  if (result.success) {
    return result.data;
  }

  const details = result.error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : undefined,
    message: issue.message,
  }));

  throw new ValidationError(message, details);
}

export function parseApiKeyInput(input) {
  return parseOrThrow(createApiKeyInputSchema, input ?? {}, 'API key request validation failed.');
}

export function parseRotateApiKeyInput(input) {
  return parseOrThrow(
    rotateApiKeyInputSchema,
    input ?? {},
    'API key request validation failed.',
  );
}

export function parseApiKeyListQuery(input) {
  return parseOrThrow(
    listApiKeysQuerySchema,
    input ?? {},
    'API key list query is invalid.',
  );
}
