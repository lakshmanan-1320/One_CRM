/**
 * frontend/src/features/sms/store/useSmsSetupStore.js
 *
 * Zustand store for the Super Admin SMS setup page. Server state only:
 * form inputs stay local to the page.
 */

import { create } from 'zustand';
import { smsSetupService } from '../services/smsSetupService';

const errorMessage = (err, fallback) =>
  err.response?.data?.error?.message || err.response?.data?.message || err.message || fallback;

/** Keeps the company list in sync after a change to the selected company. */
const patchTenant = (tenants, tenantId, config, templates) => tenants.map((tenant) => (
  tenant.tenantId !== tenantId ? tenant : {
    ...tenant,
    status: config ? config.status : 'not_set_up',
    senderId: config?.senderId || null,
    providerKey: config?.providerKey || null,
    lastError: config?.lastError || null,
    templateCount: templates ? templates.filter((t) => t.isActive).length : tenant.templateCount,
  }
));

export const useSmsSetupStore = create((set, get) => ({
  options: { providers: [], variableSources: [] },
  tenants: [],
  selectedTenantId: null,
  setup: null,
  isLoadingTenants: false,
  isLoadingSetup: false,
  isSaving: false,
  busyTemplateId: null,
  error: null,

  loadPage: async () => {
    set({ isLoadingTenants: true, error: null });
    try {
      const [options, tenants] = await Promise.all([smsSetupService.getOptions(), smsSetupService.listTenants()]);
      set({ options, tenants, isLoadingTenants: false });
      const { selectedTenantId } = get();
      const keep = tenants.some((t) => t.tenantId === selectedTenantId);
      if (tenants.length) await get().selectTenant(keep ? selectedTenantId : tenants[0].tenantId);
      else set({ selectedTenantId: null, setup: null });
    } catch (err) {
      set({ isLoadingTenants: false, error: errorMessage(err, 'Could not load SMS setup.') });
    }
  },

  selectTenant: async (tenantId) => {
    set({ selectedTenantId: tenantId, isLoadingSetup: true, setup: null, error: null });
    try {
      const setup = await smsSetupService.getTenantSetup(tenantId);
      if (get().selectedTenantId === tenantId) set({ setup, isLoadingSetup: false });
    } catch (err) {
      set({ isLoadingSetup: false, error: errorMessage(err, 'Could not load this company.') });
    }
  },

  /** @returns {Promise<{ success: boolean, check?: object, error?: string }>} */
  saveConfig: async (form) => {
    const tenantId = get().selectedTenantId;
    set({ isSaving: true });
    try {
      const { config, check } = await smsSetupService.saveConfig(tenantId, form);
      set((state) => ({
        isSaving: false,
        setup: { ...state.setup, config },
        tenants: patchTenant(state.tenants, tenantId, config, state.setup?.templates),
      }));
      return { success: true, check };
    } catch (err) {
      set({ isSaving: false });
      return { success: false, error: errorMessage(err, 'Could not save the SMS account.') };
    }
  },

  recheck: async () => {
    const tenantId = get().selectedTenantId;
    set({ isSaving: true });
    try {
      const { config, check } = await smsSetupService.recheckConfig(tenantId);
      set((state) => ({ isSaving: false, setup: { ...state.setup, config }, tenants: patchTenant(state.tenants, tenantId, config) }));
      return { success: true, check };
    } catch (err) {
      set({ isSaving: false });
      return { success: false, error: errorMessage(err, 'Could not check the SMS account.') };
    }
  },

  setPaused: async (paused) => {
    const tenantId = get().selectedTenantId;
    set({ isSaving: true });
    try {
      const config = await smsSetupService.setPaused(tenantId, paused);
      set((state) => ({ isSaving: false, setup: { ...state.setup, config }, tenants: patchTenant(state.tenants, tenantId, config) }));
      return { success: true };
    } catch (err) {
      set({ isSaving: false });
      return { success: false, error: errorMessage(err, 'Could not update SMS.') };
    }
  },

  removeConfig: async () => {
    const tenantId = get().selectedTenantId;
    set({ isSaving: true });
    try {
      await smsSetupService.removeConfig(tenantId);
      set((state) => ({ isSaving: false, setup: { ...state.setup, config: null }, tenants: patchTenant(state.tenants, tenantId, null) }));
      return { success: true };
    } catch (err) {
      set({ isSaving: false });
      return { success: false, error: errorMessage(err, 'Could not remove the SMS account.') };
    }
  },

  addTemplate: async (template) => {
    const tenantId = get().selectedTenantId;
    set({ busyTemplateId: 'new' });
    try {
      const created = await smsSetupService.addTemplate(tenantId, template);
      set((state) => {
        const templates = [...(state.setup?.templates || []), created].sort((a, b) => a.name.localeCompare(b.name));
        return { busyTemplateId: null, setup: { ...state.setup, templates }, tenants: patchTenant(state.tenants, tenantId, state.setup?.config, templates) };
      });
      return { success: true };
    } catch (err) {
      set({ busyTemplateId: null });
      return { success: false, error: errorMessage(err, 'Could not add the template.') };
    }
  },

  updateTemplate: async (templateId, changes) => {
    const tenantId = get().selectedTenantId;
    set({ busyTemplateId: templateId });
    try {
      const updated = await smsSetupService.updateTemplate(tenantId, templateId, changes);
      set((state) => {
        const templates = state.setup.templates.map((t) => (t.templateId === templateId ? updated : t));
        return { busyTemplateId: null, setup: { ...state.setup, templates }, tenants: patchTenant(state.tenants, tenantId, state.setup?.config, templates) };
      });
      return { success: true };
    } catch (err) {
      set({ busyTemplateId: null });
      return { success: false, error: errorMessage(err, 'Could not save the template.') };
    }
  },

  removeTemplate: async (templateId) => {
    const tenantId = get().selectedTenantId;
    set({ busyTemplateId: templateId });
    try {
      await smsSetupService.removeTemplate(tenantId, templateId);
      set((state) => {
        const templates = state.setup.templates.filter((t) => t.templateId !== templateId);
        return { busyTemplateId: null, setup: { ...state.setup, templates }, tenants: patchTenant(state.tenants, tenantId, state.setup?.config, templates) };
      });
      return { success: true };
    } catch (err) {
      set({ busyTemplateId: null });
      return { success: false, error: errorMessage(err, 'Could not remove the template.') };
    }
  },

  reset: () => set({ tenants: [], selectedTenantId: null, setup: null, error: null }),
}));

export default useSmsSetupStore;
