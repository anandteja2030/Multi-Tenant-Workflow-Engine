import { requireTenantContext } from '../../db/tenant-context.js';
import {
  assertPlainObject,
  assertTenantIdMatches,
  assertValidObjectId,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import { ValidationError } from '../../shared/errors/index.js';
import { normalizeRole, ROLES } from '../admin/rbac.js';
import { KEY_ID_PATTERN } from './identity.constants.js';

const CREATE_FIELDS = ['keyId', 'prefix', 'secretHash', 'scopes', 'expiresAt', 'pepperVersion', 'role'];
const SAFE_FIELDS =
  'keyId prefix role scopes expiresAt revokedAt lastUsedAt pepperVersion createdAt updatedAt';

function normalizeKeyId(keyId) {
  if (typeof keyId !== 'string') {
    return null;
  }

  const value = keyId.trim().toLowerCase();
  return KEY_ID_PATTERN.test(value) ? value : null;
}

function toSafeRecord(document) {
  if (!document) {
    return null;
  }

  return {
    keyId: document.keyId,
    prefix: document.prefix,
    role: document.role ?? ROLES.TENANT_USER,
    scopes: Array.isArray(document.scopes) ? [...document.scopes] : [],
    expiresAt: document.expiresAt ?? null,
    revokedAt: document.revokedAt ?? null,
    lastUsedAt: document.lastUsedAt ?? null,
    pepperVersion: document.pepperVersion,
    createdAt: document.createdAt ?? null,
    updatedAt: document.updatedAt ?? null,
  };
}

/**
 * API key repository.
 *
 * Most reads and writes are tenant-scoped through the verified tenant context.
 * The one global lookup is findByKeyIdForAuth(), which finds the key record by
 * its public keyId before the tenant is known. It never returns workflow data
 * and never returns the raw API key.
 */
export function createApiKeyRepository(models) {
  const ApiKey = models?.ApiKey;

  if (!ApiKey) {
    throw new TypeError('The ApiKey model is required.');
  }

  return Object.freeze({
    async create(context, input) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(input, 'API key data');
      assertTenantIdMatches(data, tenantId);

      const safeData = {};

      for (const field of CREATE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined) {
          safeData[field] = data[field];
        }
      }

      if (!safeData.keyId || !safeData.prefix || !safeData.secretHash) {
        throw new ValidationError('API key data is incomplete.');
      }

      return runDatabaseOperation(async () => {
        const document = await ApiKey.create({
          ...safeData,
          role: normalizeRole(safeData.role),
          tenantId,
          revokedAt: null,
          lastUsedAt: null,
        });
        return toSafeRecord(document.toObject());
      }, 'API key');
    },

    async findByKeyIdForAuth(keyId) {
      const normalized = normalizeKeyId(keyId);

      if (!normalized) {
        return null;
      }

      return runDatabaseOperation(
        () => ApiKey.findOne({ keyId: normalized }).select('+secretHash').lean().exec(),
        'API key',
      );
    },

    async findByKeyIdForTenant(context, keyId) {
      const tenantId = requireTenantContext(context);
      const normalized = normalizeKeyId(keyId);

      if (!normalized) {
        return null;
      }

      return runDatabaseOperation(async () => {
        const record = await ApiKey.findOne({ keyId: normalized, tenantId })
          .select(SAFE_FIELDS)
          .lean()
          .exec();
        return toSafeRecord(record);
      }, 'API key');
    },

    async listByTenant(context, options = {}) {
      const tenantId = requireTenantContext(context);
      const limit = Number.isInteger(options.limit)
        ? Math.min(Math.max(options.limit, 1), 100)
        : 50;
      const skip = Number.isInteger(options.skip) && options.skip > 0 ? options.skip : 0;

      return runDatabaseOperation(async () => {
        const records = await ApiKey.find({ tenantId })
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .select(SAFE_FIELDS)
          .lean()
          .exec();
        return records.map(toSafeRecord);
      }, 'API key');
    },

    async countByTenant(context) {
      const tenantId = requireTenantContext(context);

      return runDatabaseOperation(
        () => ApiKey.countDocuments({ tenantId }).exec(),
        'API key',
      );
    },

    async revokeByKeyId(context, keyId, revokedAt) {
      const tenantId = requireTenantContext(context);
      const normalized = normalizeKeyId(keyId);

      if (!normalized) {
        return null;
      }

      return runDatabaseOperation(async () => {
        const record = await ApiKey.findOneAndUpdate(
          { keyId: normalized, tenantId, revokedAt: null },
          { $set: { revokedAt } },
          { returnDocument: 'after', runValidators: true },
        )
          .select(SAFE_FIELDS)
          .lean()
          .exec();
        return toSafeRecord(record);
      }, 'API key');
    },

    async updateLastUsed(keyId, tenantId, lastUsedAt) {
      const normalized = normalizeKeyId(keyId);
      const normalizedTenantId = assertValidObjectId(tenantId, 'Tenant');

      if (!normalized) {
        return null;
      }

      return runDatabaseOperation(async () => {
        const record = await ApiKey.findOneAndUpdate(
          { keyId: normalized, tenantId: normalizedTenantId, revokedAt: null },
          { $set: { lastUsedAt } },
          { returnDocument: 'after' },
        )
          .select(SAFE_FIELDS)
          .lean()
          .exec();
        return toSafeRecord(record);
      }, 'API key');
    },
  });
}
