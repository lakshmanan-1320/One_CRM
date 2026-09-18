import axios from 'axios';
import { isTokenValid } from '../utils/helpers';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request Interceptor: Attach Bearer Token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('crm_access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle 401 Unauthorized (Excluding Login/Refresh to prevent redirect loops)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';

    // If 401 from normal API endpoints (token expired/invalid), clear and redirect to /login
    const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/refresh');
    if (status === 401 && !isAuthEndpoint) {
      localStorage.removeItem('crm_access_token');
      localStorage.removeItem('crm_session');
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }

    return Promise.reject(error);
  }
);

// Convenience methods for feature and legacy compatibility
api.panel = () => api.get('/panel/me').then((res) => res.data?.data ?? res.data);
api.dashboard = () => api.get('/dashboard').then((res) => res.data?.data ?? res.data);
api.list = async (type) => {
  const map = {
    leads: '/crm/leads',
    contacts: '/crm/contacts',
    accounts: '/crm/accounts',
    deals: '/crm/deals',
    team: '/users',
    clients: '/platform/clients',
    billing: '/platform/plans',
    modules: '/platform/modules',
    activities: '/crm/activities',
  };
  if (!map[type]) return [];
  const res = await api.get(map[type]);
  return res.data?.data ?? res.data;
};

export { api, isTokenValid };
export default api;
