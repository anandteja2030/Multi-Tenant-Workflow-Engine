import { Schema } from 'mongoose';

export const WORKFLOW_WEBHOOK_MODEL_NAME = 'WorkflowWebhook';

// Lookup table for public webhook URLs. The random token is hashed (sha256)
// before it is stored. The token hash is unique across the whole service
// because a webhook request carries no tenant header or API key.
const workflowWebhookSchema = new Schema(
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
    tokenHash: {
      type: String,
      required: [true, 'tokenHash is required.'],
      match: [/^[a-f0-9]{64}$/, 'tokenHash must be a sha256 hex digest.'],
    },
  },
  {
    collection: 'workflowwebhooks',
    timestamps: true,
    versionKey: false,
  },
);

workflowWebhookSchema.index({ tokenHash: 1 }, { unique: true, name: 'uniq_webhook_token_hash' });
workflowWebhookSchema.index(
  { tenantId: 1, workflowId: 1 },
  { unique: true, name: 'uniq_webhook_tenant_workflow' },
);

export function createWorkflowWebhookModel(connection) {
  return connection.model(WORKFLOW_WEBHOOK_MODEL_NAME, workflowWebhookSchema);
}
