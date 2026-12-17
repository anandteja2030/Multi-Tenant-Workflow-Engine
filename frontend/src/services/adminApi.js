import { apiClient } from './apiClient.js';

export const adminApi = {
  async getContext() {
    const response = await apiClient.get('/admin/me');
    return response.data.data;
  },

  async getTenantOverview(params = {}) {
    const response = await apiClient.get('/admin/dashboard/overview', { params });
    return response.data.data;
  },

  async getTenantFailures(params = {}) {
    const response = await apiClient.get('/admin/dashboard/failures', { params });
    return response.data;
  },

  async getPlatformOverview(params = {}) {
    const response = await apiClient.get('/admin/platform/overview', { params });
    return response.data.data;
  },

  async getPlatformTenants(params = {}) {
    const response = await apiClient.get('/admin/platform/tenants', { params });
    return response.data;
  },
};
