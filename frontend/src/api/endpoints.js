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
    TICKET_CATEGORIES: '/platform/ticket-categories',
    TICKET_CATEGORY_STATUS: (id) => `/platform/ticket-categories/${id}/status`,
    TICKET_CATEGORY_PARENTS: (deptId) => `/platform/ticket-categories/parents/${deptId}`,
    TICKETS: '/platform/tickets',
    TICKET_CATEGORIES_LIST: '/platform/tickets/categories',
    TICKET_DETAIL: (id) => `/platform/tickets/${id}`,
    TICKET_CLASSIFY: (id) => `/platform/tickets/${id}/classify`,
    TICKET_ASSIGNABLE_MEMBERS: (id) => `/platform/tickets/${id}/assignable-members`,
    TICKET_ASSIGN: (id) => `/platform/tickets/${id}/assign`,
    TICKET_AUTO_ASSIGN: (id) => `/platform/tickets/${id}/auto-assign`,
    TICKET_STATUS: (id) => `/platform/tickets/${id}/status`,
    TICKET_MESSAGES: (id) => `/platform/tickets/${id}/messages`,
    TICKET_ATTACHMENT_DOWNLOAD: (attachmentId) => `/platform/tickets/attachments/${attachmentId}/download`,
  },
  TENANT: {
    TICKETS: '/tenant/tickets',
    TICKET_CATEGORIES: '/tenant/tickets/categories',
    TICKET_DETAIL: (id) => `/tenant/tickets/${id}`,
    TICKET_CLOSE: (id) => `/tenant/tickets/${id}/close`,
    TICKET_REOPEN: (id) => `/tenant/tickets/${id}/reopen`,
    TICKET_REPLY: (id) => `/tenant/tickets/${id}/reply`,
    TICKET_ATTACHMENT_DOWNLOAD: (attachmentId) => `/tenant/tickets/attachments/${attachmentId}/download`,
  },
  NOTIFICATIONS: {
    LIST: '/notifications',
    UNREAD_COUNT: '/notifications/unread-count',
    MARK_READ: (id) => `/notifications/${id}/read`,
    MARK_ALL_READ: '/notifications/read-all',
  },
};

export const API_ENDPOINTS = ENDPOINTS;
export default ENDPOINTS;
