import api from '../../../services/api';

export const authApi = {
  login: (credentials) =>
    api.post('/auth/login', credentials).then((res) => res.data?.data ?? res.data),
  getMe: () =>
    api.get('/panel/me').then((res) => res.data?.data ?? res.data),
  refreshToken: (token) =>
    api.post('/auth/refresh', { refreshToken: token }).then((res) => res.data?.data ?? res.data),
  logout: async () => {
    localStorage.removeItem('crm_access_token');
    localStorage.removeItem('crm_session');
  },
};

export default authApi;
