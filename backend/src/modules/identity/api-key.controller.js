export function createApiKeyController({ getService }) {
  if (typeof getService !== 'function') {
    throw new TypeError('An API key service provider is required.');
  }

  return Object.freeze({
    async list(request, response) {
      const result = await getService().listKeysPage(request.tenantContext, request.query);
      response.status(200).json({ data: result.keys, pagination: result.pagination });
    },

    async create(request, response) {
      const result = await getService().createKey(request.tenantContext, request.body ?? {});
      response.status(201).json({
        data: {
          ...result.key,
          // The raw key is shown once in this creation response only.
          apiKey: result.rawKey,
        },
      });
    },

    async get(request, response) {
      const key = await getService().identifyKey(request.tenantContext, request.params.keyId);
      response.status(200).json({ data: key });
    },

    async rotate(request, response) {
      const result = await getService().rotateKey(
        request.tenantContext,
        request.params.keyId,
        request.body ?? {},
      );
      response.status(201).json({
        data: {
          ...result.key,
          // The replacement raw key is shown once in this response only.
          apiKey: result.rawKey,
          replacedKey: result.replacedKey,
        },
      });
    },

    async revoke(request, response) {
      const key = await getService().revokeKey(request.tenantContext, request.params.keyId);
      response.status(200).json({ data: key });
    },
  });
}
