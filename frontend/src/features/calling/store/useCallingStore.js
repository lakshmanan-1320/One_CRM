/**
 * frontend/src/features/calling/store/useCallingStore.js
 *
 * Zustand store for Calling setup and status (not the live call - see
 * useSoftphoneStore). Server state only; form inputs stay local to pages.
 *   - Super Admin: companies, the selected company's phone account and lines
 *   - Workspace: company Calling status, my phone lines, team connections
 */

import { create } from 'zustand';
import { callingService } from '../services/callingService';

const errorMessage = (err, fallback) =>
  err.response?.data?.error?.message || err.response?.data?.message || err.message || fallback;

export const useCallingStore = create((set, get) => ({
  // Super Admin
  tenants: [],
  selectedTenantId: null,
  setup: null,
  isLoadingTenants: false,
  isLoadingSetup: false,
  isSaving: false,
  busyLineId: null,
  setupError: null,

  // Workspace
  status: null,
  isLoadingStatus: false,
  isUpdatingStatus: false,
  team: [],
  isLoadingTeam: false,
  connectingLineId: null,

  // ── Super Admin ────────────────────────────────────────────────────────────

  loadSetupPage: async () => {
    set({ isLoadingTenants: true, setupError: null });
    try {
      const tenants = await callingService.listTenants();
      set({ tenants, isLoadingTenants: false });
      const { selectedTenantId } = get();
      const keep = tenants.some((t) => t.tenantId === selectedTenantId);
      if (tenants.length) await get().selectTenant(keep ? selectedTenantId : tenants[0].tenantId);
    } catch (err) {
      set({ isLoadingTenants: false, setupError: errorMessage(err, 'Could not load Calling setup.') });
    }
  },

  selectTenant: async (tenantId) => {
    set({ selectedTenantId: tenantId, isLoadingSetup: true, setup: null });
    try {
      const setup = await callingService.getTenantSetup(tenantId);
      if (get().selectedTenantId === tenantId) set({ setup, isLoadingSetup: false });
    } catch (err) {
      set({ isLoadingSetup: false, setupError: errorMessage(err, 'Could not load this company.') });
    }
  },

  /** Reloads the selected company and the list after a change. */
  refreshSelected: async () => {
    const tenantId = get().selectedTenantId;
    const [setup, tenants] = await Promise.all([callingService.getTenantSetup(tenantId), callingService.listTenants()]);
    set({ setup, tenants });
  },

  runSetupAction: async (action, fallback, busyLineId = null) => {
    set(busyLineId ? { busyLineId } : { isSaving: true });
    try {
      await action(get().selectedTenantId);
      await get().refreshSelected();
      set({ isSaving: false, busyLineId: null });
      return { success: true };
    } catch (err) {
      set({ isSaving: false, busyLineId: null });
      return { success: false, error: errorMessage(err, fallback) };
    }
  },

  saveConfig: (form) => get().runSetupAction((id) => callingService.saveConfig(id, form), 'Could not save the phone account.'),
  setPaused: (paused) => get().runSetupAction((id) => callingService.setPaused(id, paused), 'Could not update Calling.'),
  removeConfig: () => get().runSetupAction((id) => callingService.removeConfig(id), 'Could not remove the phone account.'),
  addLine: (line) => get().runSetupAction((id) => callingService.addLine(id, line), 'Could not add the caller line.', 'new'),
  updateLine: (lineId, changes) =>
    get().runSetupAction((id) => callingService.updateLine(id, lineId, changes), 'Could not save the caller line.', lineId),
  removeLine: (lineId) =>
    get().runSetupAction((id) => callingService.removeLine(id, lineId), 'Could not remove the caller line.', lineId),
  saveDialerSettings: (settings) =>
    get().runSetupAction((id) => callingService.saveDialerSettings(id, settings), 'Could not save the auto dialer settings.'),

  // ── Workspace ──────────────────────────────────────────────────────────────

  /** Loads once; pass { force: true } to refresh. */
  fetchStatus: async ({ force = false } = {}) => {
    if (get().isLoadingStatus || (get().status && !force)) return get().status;
    set({ isLoadingStatus: true });
    try {
      const status = await callingService.getStatus();
      set({ status, isLoadingStatus: false });
      return status;
    } catch (err) {
      set({ isLoadingStatus: false, status: { enabled: false, status: 'unavailable', canCall: false, lines: [] } });
      return null;
    }
  },

  /** Client Admin: turn Calling on (`true`) or off (`false`). */
  setActive: async (active) => {
    set({ isUpdatingStatus: true });
    try {
      const status = active ? await callingService.activate() : await callingService.deactivate();
      set({ isUpdatingStatus: false });
      await get().fetchStatus({ force: true });
      return { success: true, status };
    } catch (err) {
      set({ isUpdatingStatus: false });
      return { success: false, error: errorMessage(err, active ? 'Could not turn on Calling.' : 'Could not turn off Calling.') };
    }
  },

  fetchTeam: async () => {
    set({ isLoadingTeam: true });
    try {
      set({ team: await callingService.getTeam(), isLoadingTeam: false });
    } catch (err) {
      set({ team: [], isLoadingTeam: false });
    }
  },

  /** Sends the browser to TCN's sign-in page; it comes back to My Profile. */
  connectLine: async (lineId) => {
    set({ connectingLineId: lineId });
    try {
      const { authorizationUrl } = await callingService.startConnect(lineId);
      window.location.assign(authorizationUrl);
      return { success: true };
    } catch (err) {
      set({ connectingLineId: null });
      return { success: false, error: errorMessage(err, 'Could not start connecting your phone line.') };
    }
  },

  disconnectLine: async (lineId) => {
    set({ connectingLineId: lineId });
    try {
      await callingService.disconnectLine(lineId);
      set({ connectingLineId: null });
      await get().fetchStatus({ force: true });
      return { success: true };
    } catch (err) {
      set({ connectingLineId: null });
      return { success: false, error: errorMessage(err, 'Could not disconnect your phone line.') };
    }
  },

  /** TCN routes call-backs to an agent by extension number. */
  setExtension: async (lineId, extension) => {
    try {
      await callingService.setExtension(lineId, extension);
      await get().fetchStatus({ force: true });
      return { success: true };
    } catch (err) {
      return { success: false, error: errorMessage(err, 'Could not save your extension.') };
    }
  },

  /** Called on logout. */
  reset: () => set({ tenants: [], selectedTenantId: null, setup: null, status: null, team: [] }),
}));

export default useCallingStore;
