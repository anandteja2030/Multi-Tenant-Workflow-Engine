export function createAdminController({ getService }) {
  if (typeof getService !== 'function') {
    throw new TypeError('An admin service provider is required.');
  }

  return Object.freeze({
    async me(request, response) {
      const context = await getService().getContext(request.tenantContext, request.auth);
      response.status(200).json({ data: context });
    },

    async tenantOverview(request, response) {
      const overview = await getService().getTenantOverview(
        request.tenantContext,
        request.query,
      );
      response.status(200).json({ data: overview });
    },

    async tenantFailures(request, response) {
      const result = await getService().getTenantFailures(
        request.tenantContext,
        request.query,
      );
      response.status(200).json({
        data: result.items,
        pagination: result.pagination,
        range: result.range,
        timeZone: result.timeZone,
      });
    },

    async platformOverview(request, response) {
      const overview = await getService().getPlatformOverview(
        request.tenantContext,
        request.auth,
        request.query,
      );
      response.status(200).json({ data: overview });
    },

    async platformTenants(request, response) {
      const result = await getService().getPlatformTenants(
        request.tenantContext,
        request.auth,
        request.query,
      );
      response.status(200).json({
        data: result.rows,
        pagination: result.pagination,
        range: result.range,
        timeZone: result.timeZone,
      });
    },
  });
}
