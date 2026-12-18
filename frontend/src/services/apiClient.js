import axios from 'axios';

// Demo API keys may live only in memory. Never use localStorage or
// sessionStorage, and never put a key in frontend environment files.
let apiKey = null;

export function setApiKey(key) {
  apiKey = typeof key === 'string' && key.trim() !== '' ? key.trim() : null;
}

export function hasApiKey() {
  return apiKey !== null;
}

// Default to the same-origin API path. Local development sets
// VITE_API_BASE_URL in frontend/.env.local to the backend dev server.
export const apiClient = axios.create({
  baseURL: import.meta.env?.VITE_API_BASE_URL || '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  if (apiKey) {
    config.headers.Authorization = `Bearer ${apiKey}`;
  }
  return config;
});

export function getApiErrorMessage(error) {
  const serverError = error?.response?.data?.error;

  if (serverError?.message) {
    return serverError.message;
  }

  if (error?.code === 'ERR_NETWORK') {
    return 'Cannot reach the API server. Check that the backend is running.';
  }

  return error?.message || 'The request failed.';
}

export function getApiErrorDetails(error) {
  const details = error?.response?.data?.error?.details;
  return Array.isArray(details) ? details : [];
}
