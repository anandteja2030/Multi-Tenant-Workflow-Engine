import { ValidationError } from '../../shared/errors/index.js';
import {
  assertPlainObject,
  assertValidObjectId,
  pickFields,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import { normalizeTenantQuota } from './tenant.quota.js';

const CREATE_FIELDS = ['name', 'slug', 'status', 'quota'];
const UPDATE_FIELDS = ['name', 'status', 'quota'];

function normalizeTenant(tenant) {
  if (!tenant) return null;
  return {
    ...tenant,
    quota: normalizeTenantQuota(tenant.quota),
  };
}

/**
 * Tenant records are global control data, so these methods do not take a
 * tenant context. They never read or write tenant-owned workflow collections.
 */
export function createTenantRepository(models) {
  const { Tenant } = models;

  if (!Tenant) {
    throw new TypeError('The Tenant model is required.');
  }

  return Object.freeze({
    async create(input) {
      const data = assertPlainObject(input, 'Tenant data');
      const safeData = pickFields(data, CREATE_FIELDS, 'Tenant');
      if (safeData.quota !== undefined) {
        safeData.quota = normalizeTenantQuota(safeData.quota);
      }

      return runDatabaseOperation(async () => {
        const tenant = await Tenant.create(safeData);
        return normalizeTenant(tenant.toObject());
      }, 'Tenant');
    },

    async findById(id) {
      const normalizedId = assertValidObjectId(id, 'Tenant');
      return runDatabaseOperation(async () => {
        const tenant = await Tenant.findById(normalizedId).lean().exec();
        return normalizeTenant(tenant);
      }, 'Tenant');
    },

    async findBySlug(slug) {
      if (typeof slug !== 'string' || slug.trim() === '') {
        throw new ValidationError('A valid tenant slug is required.');
      }

      return runDatabaseOperation(async () => {
        const tenant = await Tenant.findOne({ slug: slug.trim().toLowerCase() }).lean().exec();
        return normalizeTenant(tenant);
      }, 'Tenant');
    },

    async list() {
      return runDatabaseOperation(async () => {
        const tenants = await Tenant.find({}).sort({ createdAt: 1 }).lean().exec();
        return tenants.map(normalizeTenant);
      }, 'Tenant');
    },

    async listPage(options = {}) {
      const data = assertPlainObject(options, 'Tenant list options');
      const limit = data.limit ?? 20;
      const skip = data.skip ?? 0;

      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new ValidationError('limit must be an integer between 1 and 100.');
      }
      if (!Number.isInteger(skip) || skip < 0) {
        throw new ValidationError('skip must be a non-negative integer.');
      }

      return runDatabaseOperation(async () => {
        const [items, total] = await Promise.all([
          Tenant.find({}).sort({ createdAt: 1, _id: 1 }).skip(skip).limit(limit).lean().exec(),
          Tenant.countDocuments({}).exec(),
        ]);
        return { items: items.map(normalizeTenant), pagination: { limit, skip, total } };
      }, 'Tenant');
    },

    async updateById(id, updates) {
      const normalizedId = assertValidObjectId(id, 'Tenant');
      const data = assertPlainObject(updates, 'Tenant updates');
      const safeUpdates = pickFields(data, UPDATE_FIELDS, 'Tenant');

      return runDatabaseOperation(async () => {
        if (safeUpdates.quota !== undefined) {
          const existing = await Tenant.findById(normalizedId).select('quota').lean().exec();
          safeUpdates.quota = normalizeTenantQuota(safeUpdates.quota, existing?.quota);
        }

        const updated = await Tenant.findOneAndUpdate(
          { _id: normalizedId },
          { $set: safeUpdates },
          { returnDocument: 'after', runValidators: true },
        )
          .lean()
          .exec();
        return normalizeTenant(updated);
      }, 'Tenant');
    },
  });
}
