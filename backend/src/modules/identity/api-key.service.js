import { logger as defaultLogger } from '../../config/logger.js';
import { requireTenantContext } from '../../db/tenant-context.js';
import {
  AuthenticationConfigurationError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  generateApiKeyMaterial,
  parseApiKey,
  verifyAgainstDummyHash,
  verifyApiKeySecret,
} from './api-key.crypto.js';
import {
  parseApiKeyInput,
  parseApiKeyListQuery,
  parseRotateApiKeyInput,
} from './api-key.schema.js';
import {
  API_KEY_USAGE_THROTTLE_MS,
  AUTH_FAILURE_MESSAGE,
  DEFAULT_API_KEY_SCOPES,
  KEY_ID_PATTERN,
  MIN_PEPPER_LENGTH,
} from './identity.constants.js';
import {
  getPermissionsForRole,
  normalizeRole,
  ROLES,
} from '../admin/rbac.js';

function normalizeKeyId(keyId) {
  if (typeof keyId !== 'string') {
    return null;
  }

  const value = keyId.trim().toLowerCase();
  return KEY_ID_PATTERN.test(value) ? value : null;
}

function computeStatus(record, now = Date.now()) {
  if (record.revokedAt) {
    return 'revoked';
  }

  if (record.expiresAt && new Date(record.expiresAt).getTime() <= now) {
    return 'expired';
  }

  return 'active';
}

/**
 * Public API-key metadata. This object never contains the raw key or hash.
 */
export function serializeApiKey(record) {
  return {
    keyId: record.keyId,
    prefix: record.prefix,
    role: record.role ?? ROLES.TENANT_USER,
    scopes: Array.isArray(record.scopes) ? [...record.scopes] : [],
    status: computeStatus(record),
    expiresAt: record.expiresAt ?? null,
    revokedAt: record.revokedAt ?? null,
    lastUsedAt: record.lastUsedAt ?? null,
    pepperVersion: record.pepperVersion,
    createdAt: record.createdAt ?? null,
    updatedAt: record.updatedAt ?? null,
  };
}

/**
 * API-key service. Creation, listing, identification, and revocation require a
 * verified tenant context. Verification resolves the tenant from the stored
 * key record only after the hash check passes.
 */
export function createApiKeyService({
  repository,
  tenantRepository,
  pepper,
  pepperVersion = 1,
  logger = defaultLogger,
}) {
  if (!repository || !tenantRepository) {
    throw new TypeError('API key and tenant repositories are required.');
  }

  const lastUsageWrites = new Map();

  function assertConfigured() {
    if (typeof pepper !== 'string' || pepper.length < MIN_PEPPER_LENGTH) {
      throw new AuthenticationConfigurationError(
        `API_KEY_PEPPER must be set to at least ${MIN_PEPPER_LENGTH} characters.`,
      );
    }

    if (!Number.isInteger(pepperVersion) || pepperVersion < 1) {
      throw new AuthenticationConfigurationError('API_KEY_PEPPER_VERSION is invalid.');
    }
  }

  return Object.freeze({
    async createKey(context, input = {}, options = {}) {
      const tenantId = requireTenantContext(context);
      assertConfigured();
      const data = parseApiKeyInput(input);
      let role;

      try {
        role = normalizeRole(options.role ?? ROLES.TENANT_USER);
      } catch {
        throw new ValidationError('Unsupported API key role.');
      }

      const tenant = await tenantRepository.findById(tenantId);

      if (!tenant) {
        throw new NotFoundError('Tenant not found.');
      }

      if (tenant.status !== 'active') {
        throw new ConflictError('API keys can be created only for active tenants.');
      }

      const scopes = data.scopes ? [...new Set(data.scopes)] : [...DEFAULT_API_KEY_SCOPES];
      const expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
      const material = generateApiKeyMaterial({ pepper, pepperVersion });

      const record = await repository.create(context, {
        keyId: material.keyId,
        prefix: material.prefix,
        role,
        secretHash: material.secretHash,
        scopes,
        expiresAt,
        pepperVersion: material.pepperVersion,
      });

      logger.info(
        { tenantId, keyId: record.keyId, prefix: record.prefix, role, scopes, expiresAt },
        'API key created',
      );

      return {
        key: serializeApiKey(record),
        rawKey: material.rawKey,
      };
    },

    async verifyBearerToken(rawKey) {
      assertConfigured();
      const parsed = parseApiKey(rawKey);

      if (!parsed) {
        throw new UnauthorizedError(AUTH_FAILURE_MESSAGE);
      }

      const record = await repository.findByKeyIdForAuth(parsed.keyId);

      if (!record) {
        // Do similar hash work for unknown keys to reduce timing differences.
        verifyAgainstDummyHash(parsed.secret, pepper);
        throw new UnauthorizedError(AUTH_FAILURE_MESSAGE);
      }

      const hashMatches = verifyApiKeySecret(parsed.secret, record.secretHash, pepper);

      if (!hashMatches) {
        throw new UnauthorizedError(AUTH_FAILURE_MESSAGE);
      }

      if (record.pepperVersion !== pepperVersion) {
        throw new UnauthorizedError(AUTH_FAILURE_MESSAGE);
      }

      if (record.revokedAt) {
        throw new UnauthorizedError(AUTH_FAILURE_MESSAGE);
      }

      if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) {
        throw new UnauthorizedError(AUTH_FAILURE_MESSAGE);
      }

      const tenant = await tenantRepository.findById(record.tenantId);

      if (!tenant || tenant.status !== 'active') {
        throw new UnauthorizedError(AUTH_FAILURE_MESSAGE);
      }

      const role = normalizeRole(record.role ?? ROLES.TENANT_USER);

      return {
        keyId: record.keyId,
        tenantId: String(tenant._id),
        role,
        permissions: [...getPermissionsForRole(role)],
        scopes: Array.isArray(record.scopes) ? [...record.scopes] : [],
      };
    },

    async recordUsage(keyId, tenantId) {
      const mapKey = `${tenantId}:${keyId}`;
      const now = Date.now();
      const lastWrite = lastUsageWrites.get(mapKey);

      if (lastWrite !== undefined && now - lastWrite < API_KEY_USAGE_THROTTLE_MS) {
        return false;
      }

      lastUsageWrites.set(mapKey, now);

      try {
        await repository.updateLastUsed(keyId, tenantId, new Date(now));
        return true;
      } catch (error) {
        lastUsageWrites.delete(mapKey);
        throw error;
      }
    },

    async listKeys(context) {
      requireTenantContext(context);
      const records = await repository.listByTenant(context, { limit: 100 });
      return records.map(serializeApiKey);
    },

    async listKeysPage(context, query = {}) {
      requireTenantContext(context);
      const options = parseApiKeyListQuery(query);
      const limit = options.limit ?? 50;
      const skip = options.skip ?? 0;
      const [records, total] = await Promise.all([
        repository.listByTenant(context, { limit, skip }),
        repository.countByTenant(context),
      ]);

      return {
        keys: records.map(serializeApiKey),
        pagination: { limit, skip, total },
      };
    },

    async identifyKey(context, keyId) {
      requireTenantContext(context);
      const normalized = normalizeKeyId(keyId);

      if (!normalized) {
        throw new ValidationError('A valid API key ID is required.');
      }

      const record = await repository.findByKeyIdForTenant(context, normalized);

      if (!record) {
        throw new NotFoundError('API key not found.');
      }

      return serializeApiKey(record);
    },

    async rotateKey(context, keyId, input = {}) {
      const tenantId = requireTenantContext(context);
      assertConfigured();
      const data = parseRotateApiKeyInput(input);
      const normalized = normalizeKeyId(keyId);

      if (!normalized) {
        throw new ValidationError('A valid API key ID is required.');
      }

      const existing = await repository.findByKeyIdForTenant(context, normalized);

      if (!existing) {
        throw new NotFoundError('API key not found.');
      }

      if (computeStatus(existing) !== 'active') {
        throw new ConflictError('Only an active API key can be rotated.');
      }

      // Create the replacement first. If creation fails, the old key stays active
      // and the caller can retry safely. Never overwrite an existing key record.
      const scopes = [...existing.scopes];
      const expiresAt =
        data.expiresAt === undefined
          ? existing.expiresAt
          : data.expiresAt === null
            ? null
            : new Date(data.expiresAt);
      const material = generateApiKeyMaterial({ pepper, pepperVersion });
      const created = await repository.create(context, {
        keyId: material.keyId,
        prefix: material.prefix,
        role: existing.role ?? ROLES.TENANT_USER,
        secretHash: material.secretHash,
        scopes,
        expiresAt,
        pepperVersion: material.pepperVersion,
      });

      logger.info(
        {
          tenantId,
          keyId: created.keyId,
          prefix: created.prefix,
          scopes,
          expiresAt,
          replacedKeyId: normalized,
        },
        'API key rotated replacement created',
      );

      const revokedAt = new Date();
      let revoked = await repository.revokeByKeyId(context, normalized, revokedAt);

      if (!revoked) {
        const current = await repository.findByKeyIdForTenant(context, normalized);
        if (!current) {
          throw new NotFoundError('API key not found.');
        }
        revoked = current;
      }

      logger.info(
        { tenantId, replacedKeyId: normalized, keyId: created.keyId },
        'API key rotated',
      );

      return {
        key: serializeApiKey(created),
        rawKey: material.rawKey,
        replacedKey: serializeApiKey(revoked),
      };
    },

    async revokeKey(context, keyId) {
      const tenantId = requireTenantContext(context);
      const normalized = normalizeKeyId(keyId);

      if (!normalized) {
        throw new ValidationError('A valid API key ID is required.');
      }

      const revoked = await repository.revokeByKeyId(context, normalized, new Date());

      if (revoked) {
        logger.info({ tenantId, keyId: revoked.keyId }, 'API key revoked');
        return serializeApiKey(revoked);
      }

      const existing = await repository.findByKeyIdForTenant(context, normalized);

      if (!existing) {
        throw new NotFoundError('API key not found.');
      }

      return serializeApiKey(existing);
    },
  });
}
