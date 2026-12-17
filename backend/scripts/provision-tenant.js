#!/usr/bin/env node
/**
 * Internal tenant and API-key provisioning script.
 *
 * This is a privileged local operation, not a public endpoint. It creates (or
 * reuses) an active tenant in workflow_engine.tenants and issues one API key.
 * The raw key is printed once to stdout and never stored or logged by the app.
 *
 * Usage:
 *   API_KEY_PEPPER=... MONGODB_URI=... node scripts/provision-tenant.js \
 *     --name "Demo tenant" --slug demo-tenant [--role tenant_user|tenant_admin|platform_admin]
 *     [--scopes workflows:read,workflows:write,dlq:read,dlq:write]
 *
 * Privileged roles are intentionally never accepted by the public API-key API.
 */
import { connectDatabase, disconnectDatabase, getDatabase } from '../src/db/connection.js';
import { env } from '../src/config/env.js';
import { createVerifiedTenantContext } from '../src/db/tenant-context.js';
import { createApiKeyRepository } from '../src/modules/identity/api-key.repository.js';
import { createApiKeyService } from '../src/modules/identity/api-key.service.js';
import { API_KEY_SCOPES } from '../src/modules/identity/identity.constants.js';
import { normalizeRole, ROLE_VALUES, ROLES } from '../src/modules/admin/rbac.js';
import { createTenantRepository } from '../src/modules/tenants/tenant.repository.js';

const TENANT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function readOption(args, name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

function parseScopes(raw) {
  if (raw === undefined) {
    return [...API_KEY_SCOPES];
  }

  const scopes = [...new Set(raw.split(',').map((value) => value.trim()).filter(Boolean))];

  if (scopes.length === 0 || scopes.some((scope) => !API_KEY_SCOPES.includes(scope))) {
    throw new Error(`Scopes must use only: ${API_KEY_SCOPES.join(', ')}.`);
  }

  return scopes;
}

async function main() {
  const args = process.argv.slice(2);
  const name = (readOption(args, 'name') ?? 'Demo tenant').trim();
  const slug = (readOption(args, 'slug') ?? 'demo-tenant').trim().toLowerCase();
  const scopes = parseScopes(readOption(args, 'scopes'));
  const expiresAt = readOption(args, 'expires-at');
  const rawRole = readOption(args, 'role') ?? ROLES.TENANT_USER;

  if (!ROLE_VALUES.includes(rawRole)) {
    throw new Error(`Role must be one of: ${ROLE_VALUES.join(', ')}.`);
  }
  const role = normalizeRole(rawRole);

  if (name.length < 2) {
    throw new Error('Tenant name must be at least 2 characters.');
  }

  if (!TENANT_SLUG_PATTERN.test(slug)) {
    throw new Error('Tenant slug must use lowercase letters, numbers, and single hyphens.');
  }

  if (!env.API_KEY_PEPPER) {
    throw new Error('API_KEY_PEPPER is required to create API keys.');
  }

  await connectDatabase();

  try {
    const { models } = getDatabase();
    const tenants = createTenantRepository(models);
    let tenant = await tenants.findBySlug(slug);

    if (!tenant) {
      tenant = await tenants.create({ name, slug, status: 'active' });
    }

    if (tenant.status !== 'active') {
      throw new Error('The tenant is suspended. Reactivate it before issuing a key.');
    }

    const context = createVerifiedTenantContext(tenant._id);
    const service = createApiKeyService({
      repository: createApiKeyRepository(models),
      tenantRepository: tenants,
      pepper: env.API_KEY_PEPPER,
      pepperVersion: env.API_KEY_PEPPER_VERSION,
    });

    const { key, rawKey } = await service.createKey(
      context,
      {
        scopes,
        ...(expiresAt ? { expiresAt } : {}),
      },
      { role },
    );

    console.log('Tenant provisioned.');
    console.log(`Tenant ID: ${String(tenant._id)}`);
    console.log(`Key ID: ${key.keyId}`);
    console.log(`Prefix: ${key.prefix}`);
    console.log(`Role: ${key.role}`);
    console.log(`Scopes: ${key.scopes.join(', ')}`);
    console.log(`API key (shown once, save it now): ${rawKey}`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error) => {
  console.error(`Provisioning failed: ${error?.message ?? 'Unknown error'}`);
  process.exitCode = 1;
});
