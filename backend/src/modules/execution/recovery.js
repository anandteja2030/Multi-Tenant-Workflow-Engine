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
  const logger = options.logger;
  const allTenants = await tenants.list();
  const recovered = [];

  for (const tenant of allTenants) {
    try {
      const context = createVerifiedTenantContext(tenant._id);
      const entries = await service.recoverInterruptedExecutions(context);
      recovered.push(...entries);
    } catch (error) {
      // One tenant failure must not block recovery for other tenants. Log only
      // safe identifiers and error names, never raw error text or records.
      logger?.error?.(
        {
          tenantId: String(tenant._id),
          errorName: error?.name,
        },
        'Tenant execution recovery failed',
      );
      recovered.push({
        tenantId: String(tenant._id),
        status: 'RECOVERY_FAILED',
        error: { code: 'RECOVERY_ERROR', message: 'Execution recovery failed.' },
      });
    }
  }

  return recovered;
}
