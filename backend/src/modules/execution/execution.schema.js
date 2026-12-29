import { z } from 'zod';
import { parseWithSchema } from '../workflows/workflow.schema.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const EXECUTION_STATUS_VALUES = [
  'PENDING',
  'RUNNING',
  'WAITING',
  'COMPLETED',
  'FAILED',
  'COMPENSATING',
  'COMPENSATED',
  'CANCELLED',
];
const MAX_INPUT_BYTES = 8192;
const FORBIDDEN_INPUT_KEY = /(^|[.$])tenantId($|[.$])|^\$|\0/;

function validateSafeInput(value) {
  let serialized;

  try {
    serialized = JSON.stringify(value);
  } catch {
    return 'input must be JSON serializable.';
  }

  if (typeof serialized !== 'string' || Buffer.byteLength(serialized, 'utf8') > MAX_INPUT_BYTES) {
    return `input must be at most ${MAX_INPUT_BYTES} bytes.`;
  }

  const stack = [{ value, depth: 0 }];

  while (stack.length > 0) {
    const { value: current, depth } = stack.pop();

    if (current === null || typeof current === 'string' || typeof current === 'boolean') {
      continue;
    }
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) {
        return 'input must contain only finite numbers.';
      }
      continue;
    }
    if (Array.isArray(current)) {
      if (depth > 6 || current.length > 100) {
        return 'input is too deeply nested or too large.';
      }
      for (const item of current) {
        stack.push({ value: item, depth: depth + 1 });
      }
      continue;
    }
    if (typeof current === 'object') {
      if (depth > 6) {
        return 'input is too deeply nested.';
      }
      const keys = Object.keys(current);
      if (keys.length > 100) {
        return 'input contains too many keys.';
      }
      for (const key of keys) {
        if (FORBIDDEN_INPUT_KEY.test(key)) {
          return 'input contains a forbidden key.';
        }
        stack.push({ value: current[key], depth: depth + 1 });
      }
      continue;
    }

    return 'input must contain only JSON values.';
  }

  return null;
}

export const startExecutionSchema = z
  .object({
    workflowId: z
      .string()
      .trim()
      .regex(OBJECT_ID_PATTERN, 'A valid workflowId is required.'),
    workflowVersion: z
      .number({ error: 'workflowVersion must be a positive integer.' })
      .int('workflowVersion must be a positive integer.')
      .min(1, 'workflowVersion must be a positive integer.')
      .optional(),
    idempotencyKey: z
      .string()
      .trim()
      .min(8, 'idempotencyKey must be at least 8 characters.')
      .max(128, 'idempotencyKey must be at most 128 characters.')
      .regex(
        /^[A-Za-z0-9._:-]+$/,
        'idempotencyKey may contain only letters, numbers, dots, underscores, colons, and hyphens.',
      )
      .optional(),
    input: z
      .record(z.string(), z.unknown())
      .optional()
      .superRefine((value, ctx) => {
        if (value !== undefined) {
          const problem = validateSafeInput(value);
          if (problem) {
            ctx.addIssue({ code: 'custom', message: problem });
          }
        }
      }),
  })
  .strict();

export const listExecutionsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    skip: z.coerce.number().int().min(0).optional(),
    sort: z.enum(['createdAt', '-createdAt', 'updatedAt', '-updatedAt']).optional(),
    workflowId: z
      .string()
      .trim()
      .regex(OBJECT_ID_PATTERN, 'A valid workflowId is required.')
      .optional(),
    status: z.enum(EXECUTION_STATUS_VALUES).optional(),
  })
  .strict();

export function parseExecutionInput(schema, input, message = 'Request validation failed.') {
  return parseWithSchema(schema, input, message);
}
