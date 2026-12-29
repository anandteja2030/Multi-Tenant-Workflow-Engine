import { Schema } from 'mongoose';

export const WORKFLOW_MODEL_NAME = 'Workflow';
export const WORKFLOW_NODE_TYPES = Object.freeze(['trigger', 'task', 'condition', 'end']);
export const WORKFLOW_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const positionSchema = new Schema(
  {
    x: { type: Number, default: 0 },
    y: { type: Number, default: 0 },
  },
  { _id: false },
);

const nodeSchema = new Schema(
  {
    id: { type: String, required: [true, 'Node id is required.'], trim: true },
    type: {
      type: String,
      required: [true, 'Node type is required.'],
      enum: {
        values: WORKFLOW_NODE_TYPES,
        message: 'Node type must be trigger, task, condition, or end.',
      },
    },
    position: { type: positionSchema, default: () => ({ x: 0, y: 0 }) },
    // Node-specific settings are normalized and fully validated by API graph
    // schemas in Task 3. They are not accepted from clients outside that layer.
    data: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  { _id: false },
);

const edgeSchema = new Schema(
  {
    id: { type: String, required: [true, 'Edge id is required.'], trim: true },
    source: { type: String, required: [true, 'Edge source is required.'], trim: true },
    target: { type: String, required: [true, 'Edge target is required.'], trim: true },
    sourceHandle: { type: String, default: null },
    targetHandle: { type: String, default: null },
    label: { type: String, default: null },
  },
  { _id: false },
);

const viewportSchema = new Schema(
  {
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    zoom: { type: Number, required: true },
  },
  { _id: false },
);

const draftSchema = new Schema(
  {
    nodes: { type: [nodeSchema], default: [] },
    edges: { type: [edgeSchema], default: [] },
    viewport: { type: viewportSchema, default: null },
  },
  { _id: false },
);

const workflowSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenantId is required.'],
      immutable: true,
    },
    name: {
      type: String,
      required: [true, 'Workflow name is required.'],
      trim: true,
      minlength: [1, 'Workflow name cannot be empty.'],
      maxlength: [120, 'Workflow name must be at most 120 characters.'],
    },
    slug: {
      type: String,
      required: [true, 'Workflow slug is required.'],
      trim: true,
      lowercase: true,
      minlength: [2, 'Workflow slug must be at least 2 characters.'],
      maxlength: [80, 'Workflow slug must be at most 80 characters.'],
      match: [
        WORKFLOW_SLUG_PATTERN,
        'Workflow slug must use lowercase letters, numbers, and single hyphens.',
      ],
    },
    draft: {
      type: draftSchema,
      default: () => ({ nodes: [], edges: [], viewport: null }),
    },
    draftRevision: {
      type: Number,
      default: 0,
      validate: {
        validator: (value) => Number.isInteger(value) && value >= 0,
        message: 'draftRevision must be a non-negative integer.',
      },
    },
    nextVersion: {
      type: Number,
      default: 0,
      validate: {
        validator: (value) => Number.isInteger(value) && value >= 0,
        message: 'nextVersion must be a non-negative integer.',
      },
    },
    latestVersion: {
      type: Number,
      default: null,
      validate: {
        validator: (value) => value === null || (Number.isInteger(value) && value >= 1),
        message: 'latestVersion must be null or a positive integer.',
      },
    },
    // Hash of the current webhook URL token. The raw token is shown only once
    // when it is created or rotated.
    webhookTokenHash: {
      type: String,
      default: null,
      match: [/^[a-f0-9]{64}$/, 'webhookTokenHash must be a sha256 hex digest.'],
    },
    webhookTokenCreatedAt: { type: Date, default: null },
    // Fixed-interval schedule for the latest published schedule-triggered
    // version. nextRunAt is advanced atomically by the schedule runner.
    scheduleIntervalMs: {
      type: Number,
      default: null,
      validate: {
        validator: (value) => value === null || (Number.isInteger(value) && value >= 1000),
        message: 'scheduleIntervalMs must be null or a positive integer.',
      },
    },
    nextRunAt: { type: Date, default: null },
  },
  {
    collection: 'workflows',
    timestamps: true,
    versionKey: false,
  },
);

workflowSchema.index(
  { tenantId: 1, slug: 1 },
  { unique: true, name: 'uniq_workflow_tenant_slug' },
);
workflowSchema.index({ tenantId: 1, updatedAt: -1 }, { name: 'workflows_tenant_updated_at' });
workflowSchema.index({ tenantId: 1, createdAt: -1 }, { name: 'workflows_tenant_created_at' });
// Every workflow index starts with tenantId so tenant-scoped reads stay
// isolated. Webhook token lookup lives in the separate WorkflowWebhook model.
workflowSchema.index({ tenantId: 1, nextRunAt: 1 }, { name: 'workflows_tenant_next_run' });

export function createWorkflowModel(connection) {
  return connection.model(WORKFLOW_MODEL_NAME, workflowSchema);
}
