import { Schema } from 'mongoose';
import { WORKFLOW_NODE_TYPES } from './workflow.model.js';
import { TRIGGER_EVENTS } from './graph.constants.js';

export const WORKFLOW_VERSION_MODEL_NAME = 'WorkflowVersion';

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
      enum: { values: WORKFLOW_NODE_TYPES, message: 'Unsupported workflow node type.' },
    },
    position: { type: positionSchema, default: () => ({ x: 0, y: 0 }) },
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

// Published workflow versions are immutable snapshots. Executions can target a
// published version by number and stay independent of later draft edits.
const workflowVersionSchema = new Schema(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenantId is required.'],
      immutable: true,
    },
    workflowId: {
      type: Schema.Types.ObjectId,
      ref: 'Workflow',
      required: [true, 'workflowId is required.'],
      immutable: true,
    },
    version: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value) => Number.isInteger(value) && value >= 1,
        message: 'version must be a positive integer.',
      },
    },
    draftRevision: {
      type: Number,
      required: true,
      min: 0,
    },
    triggerType: {
      type: String,
      required: true,
      enum: { values: TRIGGER_EVENTS, message: 'Unsupported trigger type.' },
    },
    scheduleConfig: { type: String, default: null, maxlength: 120 },
    scheduleIntervalMs: { type: Number, default: null, min: 1 },
    draft: { type: draftSchema, required: true },
    snapshotHash: {
      type: String,
      required: true,
      match: [/^[a-f0-9]{64}$/, 'snapshotHash must be a sha256 hex digest.'],
    },
    note: { type: String, trim: true, maxlength: 200, default: '' },
    publishedByKeyId: { type: String, trim: true, maxlength: 128, default: null },
  },
  {
    collection: 'workflowversions',
    timestamps: true,
    versionKey: false,
  },
);

workflowVersionSchema.index(
  { tenantId: 1, workflowId: 1, version: 1 },
  { unique: true, name: 'uniq_workflow_version' },
);
workflowVersionSchema.index(
  { tenantId: 1, workflowId: 1, createdAt: -1 },
  { name: 'workflow_versions_tenant_recent' },
);

export function createWorkflowVersionModel(connection) {
  return connection.model(WORKFLOW_VERSION_MODEL_NAME, workflowVersionSchema);
}
