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
    CHANGE_PASSWORD: '/auth/change-password', // Own password (current password required)
  },
  PANEL: {
    ME: '/panel/me',                        // Active user & navigation metadata
  },
  PLATFORM: {
    CLIENTS: '/platform/clients',
    CLIENT_LOGO: (id) => `/platform/clients/${id}/logo`,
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
    TICKET_DUTY_ROSTER: '/platform/tickets/duty-roster',
    TICKET_CATEGORIES_LIST: '/platform/tickets/categories',
    TICKET_DETAIL: (id) => `/platform/tickets/${id}`,
    TICKET_CLASSIFY: (id) => `/platform/tickets/${id}/classify`,
    TICKET_ASSIGNABLE_MEMBERS: (id) => `/platform/tickets/${id}/assignable-members`,
    TICKET_ASSIGN: (id) => `/platform/tickets/${id}/assign`,
    TICKET_AUTO_ASSIGN: (id) => `/platform/tickets/${id}/auto-assign`,
    TICKET_STATUS: (id) => `/platform/tickets/${id}/status`,
    TICKET_MESSAGES: (id) => `/platform/tickets/${id}/messages`,
    TICKET_READ: (id) => `/platform/tickets/${id}/read`,
    TICKET_ATTACHMENT_DOWNLOAD: (attachmentId) => `/platform/tickets/attachments/${attachmentId}/download`,
    HIERARCHY: '/platform/hierarchy',
    HIERARCHY_CHAIN: (userId) => `/platform/hierarchy/chain/${userId}`,
    HIERARCHY_UPDATE_REPORTS_TO: (userId) => `/platform/hierarchy/users/${userId}/reports-to`,
    ROLES: '/platform/roles',
    ROLE_DETAIL: (roleCode) => `/platform/roles/${encodeURIComponent(roleCode)}`,
    ROLE_LEVEL: (roleCode) => `/platform/roles/${encodeURIComponent(roleCode)}/level`,
    ROLE_LEVEL_PREVIEW: (roleCode) => `/platform/roles/${encodeURIComponent(roleCode)}/level/preview`,
    SHIFTS: '/platform/shifts',
    BUSINESS_HOURS: '/platform/business-hours',
    BUSINESS_HOURS_DETAIL: (id) => `/platform/business-hours/${id}`,
    BUSINESS_HOURS_DEFAULT: (id) => `/platform/business-hours/${id}/default`,
    SHIFT_DETAIL: (id) => `/platform/shifts/${id}`,
    SHIFT_STATUS: (id) => `/platform/shifts/${id}/status`,
    SHIFT_MEMBERS: (shiftId) => `/platform/shifts/${shiftId}/members`,
    SHIFT_AVAILABLE_USERS: (shiftId) => `/platform/shifts/${shiftId}/available-users`,
    SHIFT_MEMBER_ASSIGN: (shiftId) => `/platform/shifts/${shiftId}/members`,
    SHIFT_MEMBER_DETAIL: (shiftId, memberId) => `/platform/shifts/${shiftId}/members/${memberId}`,
    SHIFT_USER_DUTY_STATUS: (userId) => `/platform/shifts/users/${userId}/duty-status`,
    SHIFT_ON_DUTY_USERS: '/platform/shifts/duty/on-duty-users',
    SHIFT_ROSTER: '/platform/shifts/roster',
    SHIFT_DEPARTMENTS: '/platform/shifts/departments',
    SHIFT_DEPARTMENT_MEMBERS: (deptId) => `/platform/shifts/departments/${deptId}/members`,
    SHIFT_ASSIGN_DEPARTMENT: (shiftId) => `/platform/shifts/${shiftId}/assign-department`,
    SHIFT_MEMBERS_BULK: (shiftId) => `/platform/shifts/${shiftId}/members/bulk`,
    SHIFT_DISTRIBUTE_PREVIEW: '/platform/shifts/distribute/preview',
    SHIFT_DISTRIBUTE_APPLY: '/platform/shifts/distribute/apply',
    SHIFT_ROTATION: (deptId) => `/platform/shifts/rotations/${deptId}`,
    SLA_POLICIES: '/platform/sla/policies',
    SLA_POLICY_DETAIL: (priority) => `/platform/sla/policies/${priority}`,
    SLA_RESET_DEFAULTS: '/platform/sla/policies/reset-defaults',
  },
  TENANT: {
    TICKETS: '/tenant/tickets',
    TICKET_CATEGORIES: '/tenant/tickets/categories',
    TICKET_DETAIL: (id) => `/tenant/tickets/${id}`,
    TICKET_CLOSE: (id) => `/tenant/tickets/${id}/close`,
    TICKET_REOPEN: (id) => `/tenant/tickets/${id}/reopen`,
    TICKET_REPLY: (id) => `/tenant/tickets/${id}/reply`,
    TICKET_READ: (id) => `/tenant/tickets/${id}/read`,
    TICKET_ATTACHMENT_DOWNLOAD: (attachmentId) => `/tenant/tickets/attachments/${attachmentId}/download`,
    COMPANY_PROFILE: '/tenant/company-profile',
    COMPANY_PROFILE_LOGO: '/tenant/company-profile/logo',
    MY_PROFILE: '/tenant/me',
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
