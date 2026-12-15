import { ValidationError } from '../shared/errors/index.js';
import { requireTenantContext } from './tenant-context.js';
import {
  assertPlainObject,
  assertTenantIdMatches,
  assertValidObjectId,
  pickFields,
  runDatabaseOperation,
} from './repository-utils.js';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

function parseListOptions(options, sortableFields) {
  const safeOptions = options ?? {};

  if (typeof safeOptions !== 'object' || Array.isArray(safeOptions)) {
    throw new ValidationError('List options must be an object.');
  }

  const { limit = DEFAULT_LIMIT, skip = 0, sort = '-updatedAt' } = safeOptions;

  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new ValidationError(`limit must be an integer between 1 and ${MAX_LIMIT}.`);
  }

  if (!Number.isInteger(skip) || skip < 0) {
    throw new ValidationError('skip must be a non-negative integer.');
  }

  if (typeof sort !== 'string') {
    throw new ValidationError('sort must be a string.');
  }

  const descending = sort.startsWith('-');
  const field = descending ? sort.slice(1) : sort;

  if (!sortableFields.includes(field)) {
    throw new ValidationError(`sort must use one of: ${sortableFields.join(', ')}.`);
  }

  return { limit, skip, sort: { [field]: descending ? -1 : 1 } };
}

/**
 * Builds CRUD helpers for a tenant-owned collection.
 *
 * Every method requires a verified tenant context as its first argument. The
 * context tenant ID is always read from the verified context. The same value
 * is added to every filter and to every new document, and tenantId is never
 * accepted as an update field.
 */
export function createTenantScopedRepository({
  model,
  resourceName,
  createFields,
  updateFields,
  sortableFields = ['name', 'createdAt', 'updatedAt'],
}) {
  if (!model || typeof model.create !== 'function' || typeof model.findOne !== 'function') {
    throw new TypeError('A valid Mongoose model is required.');
  }

  if (!resourceName || !Array.isArray(createFields) || !Array.isArray(updateFields)) {
    throw new TypeError('Repository configuration is invalid.');
  }

  if (!Array.isArray(sortableFields) || !sortableFields.includes('updatedAt')) {
    throw new TypeError('sortableFields must include updatedAt.');
  }

  if (createFields.includes('tenantId') || updateFields.includes('tenantId')) {
    throw new TypeError('tenantId cannot be a client-writable repository field.');
  }

  return Object.freeze({
    async create(context, input) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(input, `${resourceName} data`);
      assertTenantIdMatches(data, tenantId);
      const safeData = pickFields(data, createFields, resourceName);

      return runDatabaseOperation(async () => {
        const document = await model.create({ ...safeData, tenantId });
        return document.toObject();
      }, resourceName);
    },

    async findById(context, id) {
      const tenantId = requireTenantContext(context);
      const normalizedId = assertValidObjectId(id, resourceName);

      return runDatabaseOperation(
        () => model.findOne({ _id: normalizedId, tenantId }).lean().exec(),
        resourceName,
      );
    },

    async findMany(context, options = {}) {
      const tenantId = requireTenantContext(context);
      const { limit, skip, sort } = parseListOptions(options, sortableFields);

      return runDatabaseOperation(
        () => model.find({ tenantId }).sort(sort).skip(skip).limit(limit).lean().exec(),
        resourceName,
      );
    },

    async updateById(context, id, updates) {
      const tenantId = requireTenantContext(context);
      const normalizedId = assertValidObjectId(id, resourceName);
      const data = assertPlainObject(updates, `${resourceName} updates`);
      assertTenantIdMatches(data, tenantId);
      const safeUpdates = pickFields(data, updateFields, resourceName);

      return runDatabaseOperation(
        () =>
          model
            .findOneAndUpdate(
              { _id: normalizedId, tenantId },
              { $set: safeUpdates },
              { returnDocument: 'after', runValidators: true },
            )
            .lean()
            .exec(),
        resourceName,
      );
    },

    async deleteById(context, id) {
      const tenantId = requireTenantContext(context);
      const normalizedId = assertValidObjectId(id, resourceName);

      return runDatabaseOperation(
        () => model.findOneAndDelete({ _id: normalizedId, tenantId }).lean().exec(),
        resourceName,
      );
    },
  });
}
