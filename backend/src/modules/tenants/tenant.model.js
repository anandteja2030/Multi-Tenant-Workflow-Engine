import { Schema } from 'mongoose';

export const TENANT_MODEL_NAME = 'Tenant';
export const TENANT_STATUSES = Object.freeze(['active', 'suspended']);
export const TENANT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const tenantSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Tenant name is required.'],
      trim: true,
      minlength: [2, 'Tenant name must be at least 2 characters.'],
      maxlength: [100, 'Tenant name must be at most 100 characters.'],
    },
    slug: {
      type: String,
      required: [true, 'Tenant slug is required.'],
      trim: true,
      lowercase: true,
      minlength: [2, 'Tenant slug must be at least 2 characters.'],
      maxlength: [64, 'Tenant slug must be at most 64 characters.'],
      match: [
        TENANT_SLUG_PATTERN,
        'Tenant slug must use lowercase letters, numbers, and single hyphens.',
      ],
    },
    status: {
      type: String,
      enum: {
        values: TENANT_STATUSES,
        message: 'Tenant status must be active or suspended.',
      },
      default: 'active',
    },
  },
  {
    collection: 'tenants',
    timestamps: true,
    versionKey: false,
  },
);

tenantSchema.index({ slug: 1 }, { unique: true, name: 'uniq_tenant_slug' });

export function createTenantModel(connection) {
  return connection.model(TENANT_MODEL_NAME, tenantSchema);
}
