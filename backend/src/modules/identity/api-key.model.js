import { Schema } from 'mongoose';
import { ROLES, ROLE_VALUES } from '../admin/rbac.js';
import { API_KEY_SCOPES, DEFAULT_API_KEY_SCOPES } from './identity.constants.js';

export const API_KEY_MODEL_NAME = 'ApiKey';

const apiKeySchema = new Schema(
  {
    keyId: {
      type: String,
      required: [true, 'API key ID is required.'],
      trim: true,
      lowercase: true,
      match: [/^[a-f0-9]{16,64}$/, 'API key ID must be a lowercase hexadecimal value.'],
    },
    prefix: {
      type: String,
      required: [true, 'API key prefix is required.'],
      trim: true,
      maxlength: [24, 'API key prefix is too long.'],
    },
    secretHash: {
      type: String,
      required: [true, 'API key secret hash is required.'],
      // Never return the hash in normal queries. Authentication opts in
      // explicitly with select('+secretHash').
      select: false,
      match: [/^[a-f0-9]{64}$/, 'API key secret hash must be a SHA-256 HMAC hex value.'],
    },
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenantId is required.'],
      immutable: true,
    },
    // Server-side role. Public key creation always creates tenant_user keys;
    // privileged roles are issued only by the internal provisioning script.
    role: {
      type: String,
      enum: {
        values: ROLE_VALUES,
        message: 'API key role is not supported.',
      },
      default: ROLES.TENANT_USER,
      immutable: true,
    },
    scopes: {
      type: [
        {
          type: String,
          enum: {
            values: API_KEY_SCOPES,
            message: 'API key scope is not supported.',
          },
        },
      ],
      default: () => [...DEFAULT_API_KEY_SCOPES],
      validate: {
        validator: (value) => Array.isArray(value) && value.length > 0,
        message: 'An API key needs at least one scope.',
      },
    },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: null },
    pepperVersion: {
      type: Number,
      default: 1,
      min: [1, 'pepperVersion must be at least 1.'],
      validate: {
        validator: (value) => Number.isInteger(value) && value >= 1,
        message: 'pepperVersion must be a positive integer.',
      },
    },
  },
  {
    collection: 'apikeys',
    timestamps: true,
    versionKey: false,
  },
);

apiKeySchema.index({ keyId: 1 }, { unique: true, name: 'uniq_apikey_key_id' });
apiKeySchema.index({ tenantId: 1, createdAt: -1 }, { name: 'apikeys_tenant_created_at' });

export function createApiKeyModel(connection) {
  return connection.model(API_KEY_MODEL_NAME, apiKeySchema);
}
