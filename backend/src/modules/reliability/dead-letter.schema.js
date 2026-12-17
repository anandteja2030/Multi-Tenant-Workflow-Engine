import { z } from 'zod';
import { parseWithSchema } from '../workflows/workflow.schema.js';
import { RETRY_FAILURE_CATEGORIES } from '../execution/retry.policy.js';
import { DEAD_LETTER_STATUSES } from './reliability.model.js';

export const listDeadLettersQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    skip: z.coerce.number().int().min(0).optional(),
    sort: z.enum(['createdAt', '-createdAt', 'updatedAt', '-updatedAt']).optional(),
    status: z.enum(DEAD_LETTER_STATUSES).optional(),
    executionId: z.string().trim().min(1).max(128).optional(),
    failureCategory: z.enum(RETRY_FAILURE_CATEGORIES).optional(),
  })
  .strict();

export const resolveDeadLetterSchema = z
  .object({
    note: z.string().trim().max(500, 'note must be at most 500 characters.').optional(),
  })
  .strict();

export const replayDeadLetterSchema = z
  .object({
    confirmUncertain: z.boolean().optional(),
  })
  .strict();

export function parseListDeadLettersQuery(input) {
  return parseWithSchema(listDeadLettersQuerySchema, input ?? {}, 'DLQ list query is invalid.');
}

export function parseResolveDeadLetterInput(input) {
  return parseWithSchema(
    resolveDeadLetterSchema,
    input ?? {},
    'Dead-letter resolution validation failed.',
  );
}

export function parseReplayDeadLetterInput(input) {
  return parseWithSchema(
    replayDeadLetterSchema,
    input ?? {},
    'Dead-letter replay validation failed.',
  );
}
