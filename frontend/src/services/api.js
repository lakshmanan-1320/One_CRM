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
    activities: '/crm/activities',
    'follow-ups': '/crm/follow-ups',
    // Education
'education/courses': '/industry/education/courses',
'education/applications': '/industry/education/applications',

// Banking
'banking/customers': '/industry/banking/customers',
'banking/kyc': '/industry/banking/kyc',
'banking/loans': '/industry/banking/loans',

// Field Sales
'field-sales/visits': '/industry/field-sales/visits',
'field-sales/orders': '/industry/field-sales/orders',
'field-sales/targets': '/industry/field-sales/targets',
  };
  axiosClient.createCourse = (data) =>
  axiosClient.post('/industry/education/courses', data)
    .then((res) => res.data?.data ?? res.data);

axiosClient.createFieldVisit = (data) =>
  axiosClient.post('/industry/field-sales/visits', data)
    .then((res) => res.data?.data ?? res.data);
  if (!map[type]) return [];
  const res = await axiosClient.get(map[type]);
  return res.data?.data ?? res.data;
};

axiosClient.getAuditLogs = async (params = {}) => {
  const response = await axiosClient.get('/platform/audit-logs', { params });
  return response.data;
};
axiosClient.getPlatformSettings = async () => {
  const response = await axiosClient.get('/platform/settings');
  return response.data?.data ?? response.data;
};

axiosClient.getPlatformSetting = async (key) => {
  const response = await axiosClient.get(
    `/platform/settings/${encodeURIComponent(key)}`
  );
  return response.data?.data ?? response.data;
};

axiosClient.updatePlatformSetting = async (key, settingValue) => {
  const response = await axiosClient.put(
    `/platform/settings/${encodeURIComponent(key)}`,
    { setting_value: settingValue }
  );

  return response.data?.data ?? response.data;
};
axiosClient.updateGeneralSettings = async (settings) => {
  const response = await axiosClient.put(
    '/platform/settings/general',
    settings
  );

  return response.data?.data ?? response.data;
};
axiosClient.getPlatformReport = async () => {
  const response = await axiosClient.get('/dashboard');
  return response.data?.data ?? response.data;
};

export const api = axiosClient;
export default axiosClient;
