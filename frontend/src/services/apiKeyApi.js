import { apiClient } from './apiClient.js';

export const apiKeyApi = {
  async listKeys(params = {}) {
    const response = await apiClient.get('/api-keys', { params });
    return response.data;
  },

  async createKey({ scopes, expiresAt } = {}) {
    const body = {};
    if (Array.isArray(scopes) && scopes.length > 0) body.scopes = scopes;
    if (expiresAt !== undefined) body.expiresAt = expiresAt;
    const response = await apiClient.post('/api-keys', body);
    return response.data;
  },

  async rotateKey(keyId, { expiresAt } = {}) {
    const body = {};
    if (expiresAt !== undefined) body.expiresAt = expiresAt;
    const response = await apiClient.post(`/api-keys/${keyId}/rotate`, body);
    return response.data;
  },

  async revokeKey(keyId) {
    const response = await apiClient.post(`/api-keys/${keyId}/revoke`);
    return response.data;
  },
};
