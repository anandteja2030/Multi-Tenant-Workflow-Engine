import { z } from 'zod';
import { parseWithSchema } from '../workflows/workflow.schema.js';
import { ValidationError } from '../../shared/errors/index.js';

export const ANALYTICS_MAX_RANGE_DAYS = 31;
export const ANALYTICS_MAX_HOUR_RANGE_DAYS = 7;
export const ANALYTICS_DEFAULT_RANGE_DAYS = 7;
export const ANALYTICS_BUCKETS = Object.freeze(['hour', 'day']);
export const ANALYTICS_TIMEZONE = 'UTC';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const dateTimeInput = z
  .string()
  .trim()
  .min(1, 'A date value is required.')
  .max(40, 'Date value is too long.')
  .refine(
    (value) =>
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
      Number.isFinite(Date.parse(value)),
    { message: 'Use an ISO-8601 date-time with a timezone, for example 2026-12-17T00:00:00.000Z.' },
  );

const paginationFields = {
  limit: z.coerce.number().int().min(1).max(100).optional(),
  skip: z.coerce.number().int().min(0).optional(),
};

export const overviewQuerySchema = z
  .object({
    from: dateTimeInput.optional(),
    to: dateTimeInput.optional(),
    bucket: z.enum(ANALYTICS_BUCKETS).optional(),
  })
  .strict();

export const failuresQuerySchema = z
  .object({
    from: dateTimeInput.optional(),
    to: dateTimeInput.optional(),
    ...paginationFields,
  })
  .strict();

export const platformTenantsQuerySchema = z
  .object({
    from: dateTimeInput.optional(),
    to: dateTimeInput.optional(),
    ...paginationFields,
  })
  .strict();

export function parseOverviewQuery(input) {
  return parseWithSchema(overviewQuerySchema, input ?? {}, 'Analytics query is invalid.');
}

export function parseFailuresQuery(input) {
  return parseWithSchema(failuresQuerySchema, input ?? {}, 'Failure list query is invalid.');
}

export function parsePlatformTenantsQuery(input) {
  return parseWithSchema(platformTenantsQuerySchema, input ?? {}, 'Tenant list query is invalid.');
}

/**
 * Resolves and validates a bounded UTC date range and bucket size.
 */
export function resolveAnalyticsRange(parsed = {}, { now = new Date() } = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);

  if (!(nowDate instanceof Date) || Number.isNaN(nowDate.getTime())) {
    throw new ValidationError('The analytics clock value is invalid.');
  }

  const to = parsed.to ? new Date(parsed.to) : nowDate;
  const from = parsed.from
    ? new Date(parsed.from)
    : new Date(to.getTime() - ANALYTICS_DEFAULT_RANGE_DAYS * DAY_MS);
  const bucket = parsed.bucket ?? 'day';

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new ValidationError('The analytics date range is invalid.');
  }
  if (!ANALYTICS_BUCKETS.includes(bucket)) {
    throw new ValidationError('bucket must be hour or day.');
  }
  if (from.getTime() >= to.getTime()) {
    throw new ValidationError('from must be earlier than to.');
  }

  const rangeMs = to.getTime() - from.getTime();

  if (rangeMs > ANALYTICS_MAX_RANGE_DAYS * DAY_MS) {
    throw new ValidationError(
      `The analytics date range cannot exceed ${ANALYTICS_MAX_RANGE_DAYS} days.`,
    );
  }
  if (bucket === 'hour' && rangeMs > ANALYTICS_MAX_HOUR_RANGE_DAYS * DAY_MS) {
    throw new ValidationError(
      `Hourly buckets can cover at most ${ANALYTICS_MAX_HOUR_RANGE_DAYS} days.`,
    );
  }

  return { from, to, bucket, timeZone: ANALYTICS_TIMEZONE };
}

/**
 * Returns complete aligned UTC bucket starts, including empty buckets.
 */
export function buildUtcBucketStarts(from, to, bucket) {
  const step = bucket === 'hour' ? HOUR_MS : DAY_MS;
  const startMs = Math.floor(from.getTime() / step) * step;
  const endMs = Math.floor(to.getTime() / step) * step;
  const starts = [];

  for (let current = startMs; current <= endMs; current += step) {
    starts.push(new Date(current));
  }

  return starts;
}

export function startOfUtcDay(date) {
  const value = date instanceof Date ? date : new Date(date);
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}
