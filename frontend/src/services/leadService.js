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

  intakeLead: (data) =>
    axiosClient.post('/crm/leads/intake', data),
};

export default leadService;
