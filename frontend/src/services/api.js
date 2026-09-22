/**
 * frontend/src/services/api.js
 *
 * Bridge & convenience helper module.
 * Re-exports the central axiosClient and preserves legacy helper methods
 * for existing pages (e.g. DashboardPage, DataPage).
 */

import axiosClient from '../api/axiosClient';

// Attach legacy convenience methods to axiosClient instance
axiosClient.panel = () =>
  axiosClient.get('/panel/me').then((res) => res.data?.data ?? res.data);

axiosClient.dashboard = () =>
  axiosClient.get('/dashboard').then((res) => res.data?.data ?? res.data);

axiosClient.list = async (type) => {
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
  const res = await axiosClient.get(map[type]);
  return res.data?.data ?? res.data;
};

export const api = axiosClient;
export default axiosClient;
