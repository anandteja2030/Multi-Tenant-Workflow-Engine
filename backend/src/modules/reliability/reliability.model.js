import { Schema } from 'mongoose';
import { RETRY_FAILURE_CATEGORIES } from '../execution/retry.policy.js';

export const RETRY_TASK_MODEL_NAME = 'RetryTask';
export const DEAD_LETTER_MODEL_NAME = 'DeadLetterRecord';

export const RETRY_TASK_STATUSES = Object.freeze([
  'PENDING',
  'CLAIMED',
  'EXHAUSTED',
  'COMPLETED',
  'CANCELLED',
  'UNCERTAIN',
]);

export const DEAD_LETTER_STATUSES = Object.freeze(['OPEN', 'REPLAYING', 'RESOLVED']);

const safeErrorSchema = new Schema(
  {
    code: { type: String, required: true, trim: true, maxlength: 80 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    statusCode: { type: Number, min: 100, max: 599 },
  },
  { _id: false },
);

const attemptSchema = new Schema(
  {
    attempt: { type: Number, required: true, min: 1, max: 100 },
    status: {
      type: String,
      required: true,
      enum: ['FAILED', 'SUCCEEDED', 'UNCERTAIN'],
    },
    failureCategory: {
      type: String,
      enum: RETRY_FAILURE_CATEGORIES,
      default: null,
    },
    error: { type: safeErrorSchema, default: null },
    retryAfterMs: { type: Number, min: 0 },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, required: true },
    durationMs: { type: Number, min: 0 },
  },
  { _id: false },
);

const retryPolicySnapshotSchema = new Schema(
  {
    maxAttempts: { type: Number, required: true, min: 1, max: 10 },
    initialDelayMs: { type: Number, required: true, min: 0, max: 5_000 },
    maxDelayMs: { type: Number, required: true, min: 0, max: 30_000 },
    backoffMultiplier: { type: Number, required: true, min: 1, max: 4 },
    jitterRatio: { type: Number, required: true, min: 0, max: 1 },
    maxTotalRetryDurationMs: { type: Number, required: true, min: 0, max: 60_000 },
    retryableStatusCodes: { type: [Number], default: [] },
    retryableNetworkErrorCategories: { type: [String], default: [] },
    nonRetryableCategories: { type: [String], default: [] },
  },
  { _id: false },
);

const retryTaskSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      immutable: true,
    },
    retryId: { type: String, required: true, trim: true, immutable: true, maxlength: 128 },
    executionId: { type: String, required: true, trim: true, immutable: true, maxlength: 128 },
    workflowId: {
      type: Schema.Types.ObjectId,
      ref: 'Workflow',
      required: true,
      immutable: true,
    },
    nodeId: { type: String, required: true, trim: true, immutable: true, maxlength: 128 },
    // The next attempt number to execute. Attempt 1 is the initial try.
    attemptNumber: { type: Number, required: true, min: 2, max: 100 },
    maxAttempts: { type: Number, required: true, min: 1, max: 10 },
    firstFailedAt: { type: Date, required: true },
    nextAttemptAt: { type: Date, required: true },
    lastAttemptAt: { type: Date, required: true },
    retryPolicy: { type: retryPolicySnapshotSchema, required: true },
    failureCategory: {
      type: String,
      required: true,
      enum: RETRY_FAILURE_CATEGORIES,
    },
    error: { type: safeErrorSchema, required: true },
    status: {
      type: String,
      required: true,
      enum: RETRY_TASK_STATUSES,
      default: 'PENDING',
    },
    attemptHistory: { type: [attemptSchema], default: [] },
    claimId: { type: String, default: null, trim: true, maxlength: 128 },
    claimedAt: { type: Date, default: null },
    claimExpiresAt: { type: Date, default: null },
  },
  {
    collection: 'retrytasks',
    timestamps: true,
    versionKey: false,
  },
);

retryTaskSchema.index(
  { tenantId: 1, retryId: 1 },
  { unique: true, name: 'uniq_retry_tenant_retry_id' },
);
retryTaskSchema.index(
  { tenantId: 1, executionId: 1, nodeId: 1 },
  { unique: true, name: 'uniq_retry_tenant_execution_node' },
);
retryTaskSchema.index(
  { tenantId: 1, status: 1, nextAttemptAt: 1 },
  { name: 'retry_tasks_tenant_status_next_attempt' },
);
retryTaskSchema.index(
  { tenantId: 1, executionId: 1, status: 1 },
  { name: 'retry_tasks_tenant_execution_status' },
);
retryTaskSchema.index(
  { tenantId: 1, createdAt: -1 },
  { name: 'retry_tasks_tenant_created_at' },
);
retryTaskSchema.index(
  { tenantId: 1, status: 1, lastAttemptAt: -1 },
  { name: 'retry_tasks_tenant_status_last_attempt' },
);

const resolutionSchema = new Schema(
  {
    type: { type: String, enum: ['REPLAY', 'MANUAL'], required: true },
    replayExecutionId: { type: String, default: null, trim: true, maxlength: 128 },
    replayStatus: { type: String, default: null, trim: true, maxlength: 40 },
    note: { type: String, default: null, trim: true, maxlength: 500 },
    startedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    resolvedByKeyId: { type: String, default: null, trim: true, maxlength: 64 },
  },
  { _id: false },
);

const deadLetterRecordSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      immutable: true,
    },
    dlqId: { type: String, required: true, trim: true, immutable: true, maxlength: 128 },
    executionId: { type: String, required: true, trim: true, immutable: true, maxlength: 128 },
    workflowId: {
      type: Schema.Types.ObjectId,
      ref: 'Workflow',
      required: true,
      immutable: true,
    },
    nodeId: { type: String, required: true, trim: true, immutable: true, maxlength: 128 },
    failureCategory: {
      type: String,
      required: true,
      enum: RETRY_FAILURE_CATEGORIES,
    },
    error: { type: safeErrorSchema, required: true },
    attemptHistory: { type: [attemptSchema], default: [] },
    retryPolicy: { type: retryPolicySnapshotSchema, required: true },
    status: {
      type: String,
      required: true,
      enum: DEAD_LETTER_STATUSES,
      default: 'OPEN',
    },
    lastAttemptAt: { type: Date, required: true },
    resolution: { type: resolutionSchema, default: null },
  },
  {
    collection: 'deadletterrecords',
    timestamps: true,
    versionKey: false,
  },
);

deadLetterRecordSchema.index(
  { tenantId: 1, dlqId: 1 },
  { unique: true, name: 'uniq_dlq_tenant_dlq_id' },
);
deadLetterRecordSchema.index(
  { tenantId: 1, executionId: 1, nodeId: 1 },
  { unique: true, name: 'uniq_dlq_tenant_execution_node' },
);
deadLetterRecordSchema.index(
  { tenantId: 1, status: 1, createdAt: -1 },
  { name: 'dlq_tenant_status_created_at' },
);
deadLetterRecordSchema.index(
  { tenantId: 1, executionId: 1, createdAt: -1 },
  { name: 'dlq_tenant_execution_created_at' },
);
deadLetterRecordSchema.index(
  { tenantId: 1, createdAt: -1 },
  { name: 'dlq_tenant_created_at' },
);

export function createRetryTaskModel(connection) {
  return connection.model(RETRY_TASK_MODEL_NAME, retryTaskSchema);
}

export function createDeadLetterRecordModel(connection) {
  return connection.model(DEAD_LETTER_MODEL_NAME, deadLetterRecordSchema);
}
