/**
 * frontend/src/services/leadService.js
 *
 * Dedicated frontend API service for Leads Management.
 */

import { axiosClient } from '../api/axiosClient';

export const leadService = {
  getLeads: (params = {}) =>
    axiosClient.get('/crm/leads', {
      params: { ...params, format: 'paginated' }
    }),

  getLeadById: (id) =>
    axiosClient.get(`/crm/leads/${id}`),

  createLead: (data) =>
    axiosClient.post('/crm/leads', data),

  updateLead: (id, data) =>
    axiosClient.patch(`/crm/leads/${id}`, data),

  deleteLead: (id) =>
    axiosClient.delete(`/crm/leads/${id}`),

  assignLead: (id, data) =>
    axiosClient.post(`/crm/leads/${id}/assign`, data),

  convertLead: (id, data) =>
    axiosClient.post(`/crm/leads/${id}/convert`, data),

  getMetrics: () =>
    axiosClient.get('/crm/leads/metrics'),

  getMeta: () =>
    axiosClient.get('/crm/leads/meta'),

  getSources: () =>
    axiosClient.get('/crm/leads/sources'),

  toggleSource: (id, active) =>
    axiosClient.patch(`/crm/leads/sources/${id}`, { active }),

  getLeadTypes: () =>
    axiosClient.get('/crm/leads/types'),

  getEligibleAssignees: () =>
    axiosClient.get('/crm/leads/eligible-assignees'),

  getAssignmentRules: () =>
    axiosClient.get('/crm/leads/assignment-rules'),

  updateAssignmentRule: (id, data) =>
    axiosClient.put(`/crm/leads/assignment-rules/${id}`, data),

  checkDuplicates: (params) =>
    axiosClient.get('/crm/leads/duplicates', { params }),

  importLeads: (leads) =>
    axiosClient.post('/crm/leads/import', { leads }),

  getFormSchema: () =>
    axiosClient.get('/crm/leads/form/schema'),

  getFormSettings: () =>
    axiosClient.get('/crm/leads/form/settings'),

  updateFormSettings: (data) =>
    axiosClient.patch('/crm/leads/form/settings', data),

  getFormFields: () =>
    axiosClient.get('/crm/leads/form/fields'),

  createFormField: (data) =>
    axiosClient.post('/crm/leads/form/fields', data),

  updateFormField: (id, data) =>
    axiosClient.put(`/crm/leads/form/fields/${id}`, data),

  deleteFormField: (id) =>
    axiosClient.delete(`/crm/leads/form/fields/${id}`),

  reorderFormFields: (order) =>
    axiosClient.patch('/crm/leads/form/reorder', { order }),

  intakeLead: (data) =>
    axiosClient.post('/crm/leads/intake', data),

  // Integrations
  getIntegrations: () =>
    axiosClient.get('/crm/leads/integrations'),

  getIntegrationProviders: () =>
    axiosClient.get('/crm/leads/integrations/providers'),

  getIntegrationById: (id) =>
    axiosClient.get(`/crm/leads/integrations/${id}`),

  createIntegration: (data) =>
    axiosClient.post('/crm/leads/integrations', data),

  updateIntegration: (id, data) =>
    axiosClient.put(`/crm/leads/integrations/${id}`, data),

  deleteIntegration: (id) =>
    axiosClient.delete(`/crm/leads/integrations/${id}`),

  rotateIntegrationSecret: (id, data = {}) =>
    axiosClient.post(`/crm/leads/integrations/${id}/rotate-secret`, data),

  revokeIntegrationKey: (id) =>
    axiosClient.post(`/crm/leads/integrations/${id}/revoke-key`),

  testIntegration: (id) =>
    axiosClient.post(`/crm/leads/integrations/${id}/test`),

  getIntegrationSnippet: (id) =>
    axiosClient.get(`/crm/leads/integrations/${id}/snippet`),

  getIntegrationEvents: (id, params = {}) =>
    axiosClient.get(`/crm/leads/integrations/${id}/events`, { params }),

  retryIntegrationEvent: (id, eventId) =>
    axiosClient.post(`/crm/leads/integrations/${id}/events/${eventId}/retry`),

  previewImportLeads: (data) =>
    axiosClient.post('/crm/leads/import/preview', data),

  importLeadsWithMapping: (leads, mapping, options = {}) =>
    axiosClient.post('/crm/leads/import', {
      leads,
      mapping,
      leadSourceId: options.leadSourceId || null,
      assignmentMode: options.assignmentMode || 'manual'
    }),

  // Lead Views & Counts (L2)
  getCounts: () => axiosClient.get('/crm/leads/counts'),
  getTeamProgress: () => axiosClient.get('/crm/leads/team-progress'),

  // Follow-ups & Reminders (L3)
  getMyFollowUps: (params) => axiosClient.get('/crm/leads/my-follow-ups', { params }),
  createFollowUp: (leadId, data) => axiosClient.post(`/crm/leads/${leadId}/follow-ups`, data),
  updateFollowUpStatus: (followUpId, status) => axiosClient.patch(`/crm/leads/follow-ups/${followUpId}/status`, { status }),
  snoozeFollowUp: (followUpId, data) => axiosClient.patch(`/crm/leads/follow-ups/${followUpId}/snooze`, data),

  // Timeline Quick Actions (L4)
  createLeadNote: (leadId, body) => axiosClient.post(`/crm/leads/${leadId}/notes`, { body }),
  createLeadCall: (leadId, data) => axiosClient.post(`/crm/leads/${leadId}/calls`, data),

  // Bulk Tools (L5)
  bulkAssign: (data) => axiosClient.post('/crm/leads/bulk-assign', data),
  exportLeads: (params) => axiosClient.get('/crm/leads/export', { params, responseType: 'blob' }),

  // Soft Delete & Recycle Bin (L6)
  getRecycleBin: (params) => axiosClient.get('/crm/leads/recycle-bin', { params }),
  restoreLead: (id) => axiosClient.post(`/crm/leads/recycle-bin/${id}/restore`),
  permanentlyDeleteLead: (id) => axiosClient.delete(`/crm/leads/recycle-bin/${id}`),
};

export default leadService;
