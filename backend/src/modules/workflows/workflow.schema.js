import { z } from 'zod';
import { ValidationError } from '../../shared/errors/index.js';
import { WORKFLOW_SLUG_PATTERN } from './workflow.model.js';

const workflowNameSchema = z
  .string()
  .trim()
  .min(1, 'Workflow name is required.')
  .max(120, 'Workflow name must be at most 120 characters.');

const workflowSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Workflow slug must be at least 2 characters.')
  .max(80, 'Workflow slug must be at most 80 characters.')
  .regex(
    WORKFLOW_SLUG_PATTERN,
    'Workflow slug must use lowercase letters, numbers, and single hyphens.',
  );

export const createWorkflowSchema = z
  .object({
    name: workflowNameSchema,
    slug: workflowSlugSchema,
    draft: z.unknown().optional(),
  })
  .strict();

export const saveDraftSchema = z
  .object({
    draftRevision: z
      .number({ error: 'A draftRevision number is required.' })
      .int('draftRevision must be an integer.')
      .min(0, 'draftRevision must be a non-negative integer.'),
    draft: z.unknown(),
  })
  .strict();

export const publishWorkflowSchema = z
  .object({
    note: z.string().trim().max(200, 'note must be at most 200 characters.').optional(),
  })
  .strict();

export const listWorkflowVersionsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    skip: z.coerce.number().int().min(0).optional(),
  })
  .strict();

export const listWorkflowsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    skip: z.coerce.number().int().min(0).optional(),
    sort: z
      .enum(['name', '-name', 'createdAt', '-createdAt', 'updatedAt', '-updatedAt'])
      .optional(),
    q: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export function parseWithSchema(schema, input, message = 'Request validation failed.') {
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
