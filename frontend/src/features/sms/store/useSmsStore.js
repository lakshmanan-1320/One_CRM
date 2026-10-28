/**
 * frontend/src/features/sms/store/useSmsStore.js
 *
 * Zustand store for workspace SMS: status (shared by the Integrations card,
 * lead page and SMS page), templates, sending and message history.
 * Delivery updates arrive over Socket.IO via `applyStatusUpdate`.
 */

import { create } from 'zustand';
import { smsService } from '../services/smsService';

const errorMessage = (err, fallback) =>
  err.response?.data?.error?.message || err.response?.data?.message || err.message || fallback;

export const useSmsStore = create((set, get) => ({
  status: null,
  isLoadingStatus: false,
  isUpdatingStatus: false,
  templates: [],
  isLoadingTemplates: false,
  managedTemplates: [],
  variableSources: [],
  isLoadingManagedTemplates: false,
  busyTemplateId: null,
  isSending: false,
  messages: [],
  pagination: null,
  isLoadingMessages: false,
  messagesQuery: {},
  error: null,

  /** Loads once; pass { force: true } to refresh. */
  fetchStatus: async ({ force = false } = {}) => {
    if (get().isLoadingStatus || (get().status && !force)) return get().status;
    set({ isLoadingStatus: true });
    try {
      const status = await smsService.getStatus();
      set({ status, isLoadingStatus: false });
      return status;
    } catch (err) {
      set({ isLoadingStatus: false, status: { enabled: false, status: 'unavailable', canSend: false } });
      return null;
    }
  },

  /** Client Admin: turn SMS on (`true`) or off (`false`). */
  setActive: async (active) => {
    set({ isUpdatingStatus: true });
    try {
      const status = active ? await smsService.activate() : await smsService.deactivate();
      set({ status, isUpdatingStatus: false });
      return { success: true };
    } catch (err) {
      set({ isUpdatingStatus: false });
      get().fetchStatus({ force: true });
      return { success: false, error: errorMessage(err, active ? 'Could not turn on SMS.' : 'Could not turn off SMS.') };
    }
  },

  fetchTemplates: async (leadId) => {
    set({ isLoadingTemplates: true, templates: [] });
    try {
      const templates = await smsService.getTemplates(leadId);
      set({ templates, isLoadingTemplates: false });
      return templates;
    } catch (err) {
      set({ isLoadingTemplates: false });
      return { error: errorMessage(err, 'Could not load message templates.') };
    }
  },

  /**
   * Sends to a lead, or a test message when `test` is true.
   * @returns {Promise<{ success: boolean, message?: object, error?: string }>}
   */
  send: async (payload, { test = false } = {}) => {
    set({ isSending: true });
    try {
      const message = test ? await smsService.sendTest(payload) : await smsService.sendMessage(payload);
      set((state) => ({
        isSending: false,
        messages: !test && (!state.messagesQuery.leadId || state.messagesQuery.leadId === payload.leadId)
          ? [message, ...state.messages]
          : state.messages,
      }));
      return { success: true, message };
    } catch (err) {
      set({ isSending: false });
      return { success: false, error: errorMessage(err, 'The message could not be sent.') };
    }
  },

  /** @param {{ leadId?, status?, search?, page?, limit? }} query */
  fetchMessages: async (query = {}) => {
    set({ isLoadingMessages: true, messagesQuery: query, error: null });
    try {
      const { messages, pagination } = await smsService.getMessages(query);
      if (get().messagesQuery === query) set({ messages, pagination, isLoadingMessages: false });
    } catch (err) {
      set({ isLoadingMessages: false, error: errorMessage(err, 'Could not load messages.') });
    }
  },

  /** Socket `sms:status` payload: { messageId, status, errorMessage? } */
  applyStatusUpdate: ({ messageId, status, errorMessage: detail }) => {
    set((state) => ({
      messages: state.messages.map((m) => (m.message_id === messageId
        ? { ...m, status, error_message: detail ?? m.error_message, status_updated_at: new Date().toISOString() }
        : m)),
    }));
  },

  fetchManagedTemplates: async () => {
    set({ isLoadingManagedTemplates: true });
    try {
      const data = await smsService.getManagedTemplates();
      set({
        managedTemplates: data.templates || [],
        variableSources: data.variableSources || [],
        isLoadingManagedTemplates: false,
      });
      return data;
    } catch (err) {
      set({ isLoadingManagedTemplates: false });
      return { error: errorMessage(err, 'Could not load message templates.') };
    }
  },

  addManagedTemplate: async (template) => {
    set({ busyTemplateId: 'new' });
    try {
      const created = await smsService.addTemplate(template);
      set((state) => ({
        managedTemplates: [...state.managedTemplates, created],
        busyTemplateId: null,
      }));
      get().fetchStatus({ force: true });
      return { success: true, template: created };
    } catch (err) {
      set({ busyTemplateId: null });
      return { success: false, error: errorMessage(err, 'Could not add template.') };
    }
  },

  updateManagedTemplate: async (templateId, changes) => {
    set({ busyTemplateId: templateId });
    try {
      const updated = await smsService.updateTemplate(templateId, changes);
      set((state) => ({
        managedTemplates: state.managedTemplates.map((t) => (t.templateId === templateId ? updated : t)),
        busyTemplateId: null,
      }));
      return { success: true, template: updated };
    } catch (err) {
      set({ busyTemplateId: null });
      return { success: false, error: errorMessage(err, 'Could not save template.') };
    }
  },

  removeManagedTemplate: async (templateId) => {
    set({ busyTemplateId: templateId });
    try {
      await smsService.removeTemplate(templateId);
      set((state) => ({
        managedTemplates: state.managedTemplates.filter((t) => t.templateId !== templateId),
        busyTemplateId: null,
      }));
      get().fetchStatus({ force: true });
      return { success: true };
    } catch (err) {
      set({ busyTemplateId: null });
      return { success: false, error: errorMessage(err, 'Could not remove template.') };
    }
  },

  /** Called on logout. */
  reset: () => set({ status: null, templates: [], managedTemplates: [], variableSources: [], messages: [], pagination: null, messagesQuery: {}, error: null }),
}));

export default useSmsStore;
