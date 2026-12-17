import { Schema } from 'mongoose';
import {
  EXECUTION_STATUSES,
  NODE_EXECUTION_STATUSES,
  SAGA_STATUSES,
} from './execution.constants.js';
import { WORKFLOW_NODE_TYPES } from '../workflows/workflow.model.js';

export const WORKFLOW_EXECUTION_MODEL_NAME = 'WorkflowExecution';
export const NODE_EXECUTION_MODEL_NAME = 'NodeExecution';
export const EXECUTION_EVENT_MODEL_NAME = 'ExecutionEvent';
export const SAGA_MODEL_NAME = 'Saga';

const snapshotNodeSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    type: {
      type: String,
      required: true,
      enum: { values: WORKFLOW_NODE_TYPES, message: 'Unsupported snapshot node type.' },
    },
    data: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  { _id: false },
);

const snapshotEdgeSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    source: { type: String, required: true, trim: true },
    target: { type: String, required: true, trim: true },
    sourceHandle: { type: String, default: null },
    targetHandle: { type: String, default: null },
    label: { type: String, default: null },
  },
  { _id: false },
);

const workflowSnapshotSchema = new Schema(
  {
    nodes: { type: [snapshotNodeSchema], default: [] },
    edges: { type: [snapshotEdgeSchema], default: [] },
  },
  { _id: false },
);

const recoverySchema = new Schema(
  {
    claimId: { type: String, default: null },
    claimedAt: { type: Date, default: null },
    claimExpiresAt: { type: Date, default: null },
    attempts: { type: Number, default: 0, min: 0 },
    completedAt: { type: Date, default: null },
    lastError: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false },
);

const workflowExecutionSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenantId is required.'],
      immutable: true,
    },
    executionId: {
      type: String,
      required: [true, 'executionId is required.'],
      trim: true,
      immutable: true,
      maxlength: [128, 'executionId is too long.'],
    },
    workflowId: {
      type: Schema.Types.ObjectId,
      ref: 'Workflow',
      required: [true, 'workflowId is required.'],
      immutable: true,
    },
    workflowRevision: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (value) => Number.isInteger(value) && value >= 0,
        message: 'workflowRevision must be a non-negative integer.',
      },
    },
    workflowVersion: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    workflowSnapshotHash: {
      type: String,
      required: true,
      match: [/^[a-f0-9]{64}$/, 'workflowSnapshotHash must be a sha256 hex digest.'],
    },
    workflowSnapshot: { type: workflowSnapshotSchema, required: true },
    status: {
      type: String,
      required: true,
      enum: { values: EXECUTION_STATUSES, message: 'Unsupported execution status.' },
      default: 'PENDING',
    },
    // Present only while the execution is active. A unique partial index on
    // (tenantId, activeLock) prevents two active executions of one workflow.
    activeLock: { type: Schema.Types.ObjectId },
    idempotencyKey: { type: String, trim: true, maxlength: 128, immutable: true },
    idempotencyHash: { type: String, match: [/^[a-f0-9]{64}$/, 'Invalid idempotency hash.'], immutable: true },
    // Set only for a replay started from a dead-letter record. HTTP task
    // idempotency keys reuse the original execution scope to reduce duplicate
    // external effects when the external service honors Idempotency-Key.
    replayOfExecutionId: { type: String, default: null, trim: true, maxlength: 128, immutable: true },
    currentNodeId: { type: String, default: null, trim: true },
    input: { type: Schema.Types.Mixed, default: null },
    output: { type: Schema.Types.Mixed, default: null },
    error: { type: Schema.Types.Mixed, default: null },
    progress: {
      type: Schema.Types.Mixed,
      default: () => ({
        totalNodes: 0,
        completedNodes: 0,
        skippedNodes: 0,
        failedNodes: 0,
        percent: 0,
      }),
    },
    retry: { type: Schema.Types.Mixed, default: () => ({ totalRetries: 0 }) },
    // Persisted recovery claim and attempt metadata. A claim makes concurrent
    // recovery attempts safe; claimExpiresAt lets a later start take over after
    // a process stopped while holding the claim.
    recovery: { type: recoverySchema, default: () => ({}) },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  {
    collection: 'workflowexecutions',
    timestamps: true,
    versionKey: false,
  },
);

workflowExecutionSchema.index(
  { tenantId: 1, executionId: 1 },
  { unique: true, name: 'uniq_execution_tenant_execution_id' },
);
workflowExecutionSchema.index(
  { tenantId: 1, idempotencyKey: 1 },
  {
    unique: true,
    name: 'uniq_execution_tenant_idempotency_key',
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);
workflowExecutionSchema.index(
  { tenantId: 1, activeLock: 1 },
  {
    unique: true,
    name: 'uniq_execution_tenant_active_lock',
    partialFilterExpression: { activeLock: { $exists: true } },
  },
);
workflowExecutionSchema.index(
  { tenantId: 1, workflowId: 1, createdAt: -1 },
  { name: 'executions_tenant_workflow_created_at' },
);
workflowExecutionSchema.index(
  { tenantId: 1, status: 1, updatedAt: -1 },
  { name: 'executions_tenant_status_updated_at' },
);
workflowExecutionSchema.index(
  { tenantId: 1, createdAt: -1 },
  { name: 'executions_tenant_created_at' },
);
workflowExecutionSchema.index(
  { tenantId: 1, status: 1, createdAt: -1 },
  { name: 'executions_tenant_status_created_at' },
);

const nodeErrorSchema = new Schema(
  {
    code: { type: String, required: true, trim: true, maxlength: 80 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const nodeExecutionSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      immutable: true,
    },
    executionId: { type: String, required: true, trim: true, immutable: true },
    workflowId: {
      type: Schema.Types.ObjectId,
      ref: 'Workflow',
      required: true,
      immutable: true,
    },
    nodeId: { type: String, required: true, trim: true },
    nodeType: {
      type: String,
      required: true,
      enum: { values: WORKFLOW_NODE_TYPES, message: 'Unsupported node type.' },
    },
    action: { type: String, default: null, trim: true },
    label: { type: String, default: '', trim: true },
    order: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      required: true,
      enum: { values: NODE_EXECUTION_STATUSES, message: 'Unsupported node status.' },
      default: 'PENDING',
    },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    output: { type: Schema.Types.Mixed, default: null },
    error: { type: nodeErrorSchema, default: null },
    retryCount: { type: Number, default: 0, min: 0, max: 100 },
    skipReason: { type: String, default: null, trim: true, maxlength: 120 },
  },
  {
    collection: 'nodeexecutions',
    timestamps: true,
    versionKey: false,
  },
);

nodeExecutionSchema.index(
  { tenantId: 1, executionId: 1, nodeId: 1 },
  { unique: true, name: 'uniq_node_execution_step' },
);
nodeExecutionSchema.index(
  { tenantId: 1, executionId: 1, order: 1 },
  { name: 'node_executions_tenant_order' },
);
nodeExecutionSchema.index(
  { tenantId: 1, workflowId: 1, createdAt: -1 },
  { name: 'node_executions_tenant_workflow_created_at' },
);
nodeExecutionSchema.index(
  { tenantId: 1, status: 1, createdAt: -1 },
  { name: 'node_executions_tenant_status_created_at' },
);
nodeExecutionSchema.index(
  { tenantId: 1, createdAt: -1 },
  { name: 'node_executions_tenant_created_at' },
);

const executionEventSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      immutable: true,
    },
    executionId: { type: String, required: true, trim: true, immutable: true },
    workflowId: {
      type: Schema.Types.ObjectId,
      ref: 'Workflow',
      required: true,
      immutable: true,
    },
    eventType: {
      type: String,
      enum: ['STATE_TRANSITION'],
      default: 'STATE_TRANSITION',
    },
    fromState: {
      type: String,
      enum: EXECUTION_STATUSES,
      default: null,
    },
    toState: {
      type: String,
      required: true,
      enum: EXECUTION_STATUSES,
    },
    nodeId: { type: String, default: null, trim: true },
    reason: { type: String, default: null, trim: true, maxlength: 200 },
    metadata: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  {
    collection: 'executionevents',
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

executionEventSchema.index(
  { tenantId: 1, executionId: 1, createdAt: 1 },
  { name: 'execution_events_tenant_execution_created_at' },
);
executionEventSchema.index(
  { tenantId: 1, workflowId: 1, createdAt: -1 },
  { name: 'execution_events_tenant_workflow_created_at' },
);

const compensationAttemptSchema = new Schema(
  {
    attempt: { type: Number, required: true, min: 1 },
    status: { type: String, required: true, enum: ['SUCCEEDED', 'FAILED', 'UNCERTAIN'] },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, required: true },
    durationMs: { type: Number, min: 0 },
    error: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false },
);

const sagaCompensationSchema = new Schema(
  {
    handler: { type: String, default: null, trim: true },
    status: {
      type: String,
      enum: [
        'NOT_REQUIRED',
        'PENDING',
        'RUNNING',
        'COMPLETED',
        'FAILED',
        'UNCERTAIN',
      ],
      default: 'NOT_REQUIRED',
    },
    attempts: { type: Number, default: 0, min: 0 },
    attemptHistory: { type: [compensationAttemptSchema], default: [] },
    lastError: { type: Schema.Types.Mixed, default: null },
    startedAt: { type: Date, default: null },
    compensatedAt: { type: Date, default: null },
  },
  { _id: false },
);

const sagaStepSchema = new Schema(
  {
    stepId: { type: String, required: true, trim: true },
    action: { type: String, required: true, trim: true },
    label: { type: String, default: '', trim: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'UNCERTAIN'],
      default: 'PENDING',
    },
    compensatable: { type: Boolean, default: false },
    compensation: { type: sagaCompensationSchema, default: () => ({}) },
    forwardResult: { type: Schema.Types.Mixed, default: null },
    retryCount: { type: Number, default: 0, min: 0 },
    error: { type: Schema.Types.Mixed, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { _id: false },
);

const sagaSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      immutable: true,
    },
    sagaId: { type: String, required: true, trim: true, immutable: true },
    workflowExecutionId: { type: String, required: true, trim: true, immutable: true },
    workflowId: {
      type: Schema.Types.ObjectId,
      ref: 'Workflow',
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      required: true,
      enum: { values: SAGA_STATUSES, message: 'Unsupported saga status.' },
      default: 'RUNNING',
    },
    failureReason: { type: Schema.Types.Mixed, default: null },
    compensationSummary: {
      type: Schema.Types.Mixed,
      default: () => ({ requiredSteps: 0, completedSteps: 0, failedSteps: 0 }),
    },
    steps: { type: [sagaStepSchema], default: [] },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  {
    collection: 'sagas',
    timestamps: true,
    versionKey: false,
  },
);

sagaSchema.index(
  { tenantId: 1, sagaId: 1 },
  { unique: true, name: 'uniq_saga_tenant_saga_id' },
);
sagaSchema.index(
  { tenantId: 1, workflowExecutionId: 1 },
  { unique: true, name: 'uniq_saga_tenant_execution_id' },
);
sagaSchema.index(
  { tenantId: 1, status: 1, updatedAt: -1 },
  { name: 'sagas_tenant_status_updated_at' },
);
sagaSchema.index(
  { tenantId: 1, updatedAt: -1 },
  { name: 'sagas_tenant_updated_at' },
);

export function createWorkflowExecutionModel(connection) {
  return connection.model(WORKFLOW_EXECUTION_MODEL_NAME, workflowExecutionSchema);
}

export function createNodeExecutionModel(connection) {
  return connection.model(NODE_EXECUTION_MODEL_NAME, nodeExecutionSchema);
}

export function createExecutionEventModel(connection) {
  return connection.model(EXECUTION_EVENT_MODEL_NAME, executionEventSchema);
}

export function createSagaModel(connection) {
  return connection.model(SAGA_MODEL_NAME, sagaSchema);
}
