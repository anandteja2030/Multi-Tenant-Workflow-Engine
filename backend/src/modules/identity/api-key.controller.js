import { serializeApiKey } from './api-key.service.js';

export function createApiKeyController({ getService }) {
  if (typeof getService !== 'function') {
    throw new TypeError('An API key service provider is required.');
  }

  return Object.freeze({
    async list(request, response) {
      const keys = await getService().listKeys(request.tenantContext);
      response.status(200).json({ data: keys.map(serializeApiKey) });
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

    async revoke(request, response) {
      const key = await getService().revokeKey(request.tenantContext, request.params.keyId);
      response.status(200).json({ data: key });
    },
  });
}
