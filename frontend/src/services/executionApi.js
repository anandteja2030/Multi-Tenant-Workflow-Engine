import { apiClient } from './apiClient.js';

export const executionApi = {
  async startExecution(workflowId, input) {
    const response = await apiClient.post('/executions', {
      workflowId,
      ...(input !== undefined ? { input } : {}),
    });
    return response.data;
  },

  async listExecutions(params = {}) {
    const response = await apiClient.get('/executions', { params });
    return response.data;
  },

  async getExecution(executionId) {
    const response = await apiClient.get(`/executions/${executionId}`);
    return response.data;
  },

  async getExecutionNodes(executionId) {
    const response = await apiClient.get(`/executions/${executionId}/nodes`);
    return response.data;
  },

  async getExecutionHistory(executionId) {
    const response = await apiClient.get(`/executions/${executionId}/history`);
    return response.data;
  },

  async getSaga(executionId) {
    const response = await apiClient.get(`/executions/${executionId}/saga`);
    return response.data;
  },

  async createTraceTicket(executionId) {
    const response = await apiClient.post(`/executions/${executionId}/trace-ticket`);
    return response.data;
  },

  async listDeadLetters(params = {}) {
    const response = await apiClient.get('/dlq', { params });
    return response.data;
  },

  async getDeadLetter(dlqId) {
    const response = await apiClient.get(`/dlq/${dlqId}`);
    return response.data;
  },

  async getDeadLetterAttempts(dlqId) {
    const response = await apiClient.get(`/dlq/${dlqId}/attempts`);
    return response.data;
  },

  async replayDeadLetter(dlqId, body = {}) {
    const response = await apiClient.post(`/dlq/${dlqId}/replay`, body);
    return response.data;
  },

  async resolveDeadLetter(dlqId, body = {}) {
    const response = await apiClient.post(`/dlq/${dlqId}/resolve`, body);
    return response.data;
  },
};
