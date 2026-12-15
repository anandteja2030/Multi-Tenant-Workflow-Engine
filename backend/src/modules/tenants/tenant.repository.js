import { ValidationError } from '../../shared/errors/index.js';
import {
  assertPlainObject,
  assertValidObjectId,
  pickFields,
  runDatabaseOperation,
} from '../../db/repository-utils.js';

const CREATE_FIELDS = ['name', 'slug', 'status'];
const UPDATE_FIELDS = ['name', 'status'];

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

      return runDatabaseOperation(async () => {
        const tenant = await Tenant.create(safeData);
        return tenant.toObject();
      }, 'Tenant');
    },

    async findById(id) {
      const normalizedId = assertValidObjectId(id, 'Tenant');
      return runDatabaseOperation(
        () => Tenant.findById(normalizedId).lean().exec(),
        'Tenant',
      );
    },

    async findBySlug(slug) {
      if (typeof slug !== 'string' || slug.trim() === '') {
        throw new ValidationError('A valid tenant slug is required.');
      }

      return runDatabaseOperation(
        () => Tenant.findOne({ slug: slug.trim().toLowerCase() }).lean().exec(),
        'Tenant',
      );
    },

    async list() {
      return runDatabaseOperation(
        () => Tenant.find({}).sort({ createdAt: 1 }).lean().exec(),
        'Tenant',
      );
    },

    async updateById(id, updates) {
      const normalizedId = assertValidObjectId(id, 'Tenant');
      const data = assertPlainObject(updates, 'Tenant updates');
      const safeUpdates = pickFields(data, UPDATE_FIELDS, 'Tenant');

      return runDatabaseOperation(
        () =>
          Tenant.findOneAndUpdate(
            { _id: normalizedId },
            { $set: safeUpdates },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'Tenant',
      );
    },
  });
}
