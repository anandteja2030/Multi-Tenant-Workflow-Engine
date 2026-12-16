import { createVerifiedTenantContext } from '../../db/tenant-context.js';
import { createTenantRepository } from '../tenants/tenant.repository.js';
import { createExecutionServiceForModels } from './execution.service.js';

/**
 * Privileged startup maintenance. It uses each tenant's verified context to
 * call tenant-scoped recovery; normal request handlers never cross tenants.
 */
export async function recoverInterruptedExecutionsForAllTenants(models, options = {}) {
  const tenants = createTenantRepository(models);
  const service = createExecutionServiceForModels(models, options);
  const allTenants = await tenants.list();
  const recovered = [];

  for (const tenant of allTenants) {
    const context = createVerifiedTenantContext(tenant._id);
    const entries = await service.recoverInterruptedExecutions(context);
    recovered.push(...entries);
  }

  return recovered;
}
