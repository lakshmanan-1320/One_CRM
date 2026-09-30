/**
 * frontend/src/api/endpoints.js
 *
 * Centralized API endpoint registry for the Unified CRM platform.
 */

export const ENDPOINTS = {
  AUTH: {
    PLATFORM_LOGIN: '/auth/platform/login', // Super Admin login (Master DB)
    LOGIN: '/auth/login',                   // Tenant user login
    REFRESH: '/auth/refresh',               // Refresh access token
  },
  PANEL: {
    ME: '/panel/me',                        // Active user & navigation metadata
  },
  PLATFORM: {
    CLIENTS: '/platform/clients',
    PLANS: '/platform/plans',
    USERS: '/platform/users',
    AUDIT_LOGS: '/platform/audit-logs',
    DEPARTMENTS: '/platform/departments',
    DEPARTMENT_MEMBERS: (deptId) => `/platform/departments/${deptId}/members`,
    DEPARTMENT_AVAILABLE_USERS: (deptId) => `/platform/departments/${deptId}/available-users`,
  },
};

export const API_ENDPOINTS = ENDPOINTS;
export default ENDPOINTS;
