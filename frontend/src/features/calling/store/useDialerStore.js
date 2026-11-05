/**
 * frontend/src/features/calling/store/useDialerStore.js
 *
 * Zustand store for the auto dialer (Communication -> Auto Dialer): campaigns,
 * the open campaign with its numbers, and adding numbers to it. Server state
 * only; the upload wizard keeps its own form state.
 */

import { create } from 'zustand';
import { callingService } from '../services/callingService';

const errorMessage = (err, fallback) =>
  err?.response?.data?.error?.message || err?.response?.data?.message || err?.message || fallback;

const DEFAULT_CONTACT_QUERY = { status: '', search: '', page: 1, limit: 25 };

export const useDialerStore = create((set, get) => ({
  setup: null,
  campaigns: [],
  isLoadingCampaigns: false,
  campaign: null,
  isLoadingCampaign: false,
  contacts: [],
  contactsPagination: { total: 0, page: 1, limit: 25, totalPages: 1 },
  contactQuery: { ...DEFAULT_CONTACT_QUERY },
  isLoadingContacts: false,
  isSaving: false,
  error: null,

  // ── Campaigns ──────────────────────────────────────────────────────────────

  loadPage: async () => {
    set({ isLoadingCampaigns: true, error: null });
    try {
      const [setup, campaigns] = await Promise.all([callingService.getDialerSetup(), callingService.listDialerCampaigns()]);
      set({ setup, campaigns: campaigns || [], isLoadingCampaigns: false });
    } catch (err) {
      set({ isLoadingCampaigns: false, error: errorMessage(err, 'Could not load the auto dialer.') });
    }
  },

  refreshCampaigns: async () => {
    try {
      set({ campaigns: (await callingService.listDialerCampaigns()) || [] });
    } catch (_) { /* keep the last list */ }
  },

  createCampaign: async ({ name, description }) => {
    set({ isSaving: true });
    try {
      const campaign = await callingService.createDialerCampaign({ name, ...(description ? { description } : {}) });
      set({ isSaving: false, campaigns: [campaign, ...get().campaigns] });
      return { success: true, campaign };
    } catch (err) {
      set({ isSaving: false });
      return { success: false, error: errorMessage(err, 'Could not create the campaign.') };
    }
  },

  archiveCampaign: async (campaignId) => {
    set({ isSaving: true });
    try {
      await callingService.archiveDialerCampaign(campaignId);
      set({ isSaving: false });
      await Promise.all([get().refreshCampaigns(), get().campaign?.campaignId === campaignId ? get().openCampaign(campaignId, { quiet: true }) : null]);
      return { success: true };
    } catch (err) {
      set({ isSaving: false });
      return { success: false, error: errorMessage(err, 'Could not close the campaign.') };
    }
  },

  // ── One campaign ───────────────────────────────────────────────────────────

  openCampaign: async (campaignId, { quiet = false } = {}) => {
    if (!quiet) set({ isLoadingCampaign: true, error: null, contactQuery: { ...DEFAULT_CONTACT_QUERY } });
    try {
      const campaign = await callingService.getDialerCampaign(campaignId);
      set({ campaign, isLoadingCampaign: false });
      await get().fetchContacts();
    } catch (err) {
      set({ isLoadingCampaign: false, error: errorMessage(err, 'Could not open the campaign.') });
    }
  },

  closeCampaign: () => set({ campaign: null, contacts: [], contactQuery: { ...DEFAULT_CONTACT_QUERY } }),

  /** Progress and the numbers list, without a loading flash (used while sending). */
  refreshCampaign: async () => {
    const id = get().campaign?.campaignId;
    if (!id) return;
    try {
      set({ campaign: await callingService.getDialerCampaign(id) });
      await get().fetchContacts({ quiet: true });
    } catch (_) { /* next refresh */ }
  },

  setContactQuery: (changes) => {
    set({ contactQuery: { ...get().contactQuery, ...changes, ...(changes.page ? {} : { page: 1 }) } });
    get().fetchContacts();
  },

  fetchContacts: async ({ quiet = false } = {}) => {
    const id = get().campaign?.campaignId;
    if (!id) return;
    if (!quiet) set({ isLoadingContacts: true });
    const { status, search, page, limit } = get().contactQuery;
    try {
      const result = await callingService.listDialerContacts(id, {
        ...(status ? { status } : {}), ...(search ? { search } : {}), page, limit,
      });
      set({ contacts: result.contacts || [], contactsPagination: result.pagination, isLoadingContacts: false });
    } catch (err) {
      set({ isLoadingContacts: false, error: errorMessage(err, 'Could not load the numbers.') });
    }
  },

  // ── Adding numbers ─────────────────────────────────────────────────────────

  /** Step 1 of the upload wizard: send the file, get its columns back. */
  readFile: async (campaignId, file) => {
    try {
      return { success: true, preview: await callingService.uploadDialerFile(campaignId, file) };
    } catch (err) {
      return { success: false, error: errorMessage(err, 'Could not read the file.') };
    }
  },

  /** Step 2: confirm the column matching; the list is then sent in the background. */
  confirmUpload: async (campaignId, uploadId, { columnMap, createLeads }) => {
    set({ isSaving: true });
    try {
      const result = await callingService.confirmDialerUpload(campaignId, uploadId, { columnMap, createLeads });
      set({ isSaving: false });
      get().refreshCampaign();
      get().refreshCampaigns();
      return { success: true, result };
    } catch (err) {
      set({ isSaving: false });
      return { success: false, error: errorMessage(err, 'Could not add the numbers.') };
    }
  },

  /** Leads page: add picked leads to an existing campaign, or a new one (campaignId = null). */
  addLeads: async ({ campaignId, leadIds, name }) => {
    set({ isSaving: true });
    try {
      const result = campaignId
        ? await callingService.addLeadsToDialerCampaign(campaignId, leadIds)
        : await callingService.pushToDialer(leadIds, name);
      set({ isSaving: false });
      return { success: true, result };
    } catch (err) {
      set({ isSaving: false });
      return { success: false, error: errorMessage(err, 'Could not add the leads to the auto dialer.') };
    }
  },

  downloadResults: async (campaign) => {
    try {
      const blob = await callingService.exportDialerCampaign(campaign.campaignId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${String(campaign.name).replace(/[^\w-]+/g, '_').slice(0, 60) || 'campaign'}_results.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { success: true };
    } catch (err) {
      return { success: false, error: errorMessage(err, 'Could not download the results.') };
    }
  },
}));
