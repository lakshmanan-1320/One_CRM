/**
 * src/modules/calling/repositories/index.js
 *
 * Unified repository facade combining:
 *   - callingPlatform.repository: Platform / Master DB entities (Accounts, Lines, Sessions, OAuth)
 *   - callingTenant.repository: Tenant / Company DB entities (Calls, Leads, Transfers, Logs)
 *
 * Keeps a single, unified interface with zero breaking changes for callers.
 */

const platformRepo = require('./callingPlatform.repository');
const tenantRepo = require('./callingTenant.repository');

module.exports = {
  // ── Platform / Master DB Repository ────────────────────────────────────────
  listTenants: platformRepo.listTenants,
  findTenant: platformRepo.findTenant,
  findEnabledFeatureCodes: platformRepo.findEnabledFeatureCodes,
  findActiveTenantDomains: platformRepo.findActiveTenantDomains,
  listAccounts: platformRepo.listAccounts,
  findAccount: platformRepo.findAccount,
  findDefaultAccount: platformRepo.findDefaultAccount,
  createAccount: platformRepo.createAccount,
  updateAccount: platformRepo.updateAccount,
  deleteAccount: platformRepo.deleteAccount,
  setDefaultAccount: platformRepo.setDefaultAccount,
  countAgentsByAccount: platformRepo.countAgentsByAccount,
  findConfig: platformRepo.findConfig,
  upsertConfig: platformRepo.upsertConfig,
  updateConfigStatus: platformRepo.updateConfigStatus,
  removeConfig: platformRepo.removeConfig,
  listLines: platformRepo.listLines,
  findLine: platformRepo.findLine,
  createLine: platformRepo.createLine,
  updateLine: platformRepo.updateLine,
  clearDefaultLine: platformRepo.clearDefaultLine,
  removeLine: platformRepo.removeLine,
  listAgentConnections: platformRepo.listAgentConnections,
  findAgentConnection: platformRepo.findAgentConnection,
  upsertAgentConnection: platformRepo.upsertAgentConnection,
  updateAgentTokens: platformRepo.updateAgentTokens,
  setAgentHuntGroup: platformRepo.setAgentHuntGroup,
  setAgentError: platformRepo.setAgentError,
  removeAgentConnection: platformRepo.removeAgentConnection,
  saveOAuthState: platformRepo.saveOAuthState,
  consumeOAuthState: platformRepo.consumeOAuthState,
  saveAgentSession: platformRepo.saveAgentSession,
  findAgentSession: platformRepo.findAgentSession,
  listActiveAgentSessions: platformRepo.listActiveAgentSessions,
  removeAgentSession: platformRepo.removeAgentSession,
  listLinesWithWebhookSecret: platformRepo.listLinesWithWebhookSecret,
  findMatchingLine: platformRepo.findMatchingLine,
  findConnectionByAgentSid: platformRepo.findConnectionByAgentSid,
  findRoutableConnection: platformRepo.findRoutableConnection,
  setAgentExtension: platformRepo.setAgentExtension,
  findUserExtensions: platformRepo.findUserExtensions,
  saveDialerSettings: platformRepo.saveDialerSettings,
  findDialerSettings: platformRepo.findDialerSettings,
  queueRecording: platformRepo.queueRecording,
  claimRecordingJobs: platformRepo.claimRecordingJobs,
  finishRecordingJob: platformRepo.finishRecordingJob,
  listCallingTenantIds: platformRepo.listCallingTenantIds,
  listUserAgentConnections: platformRepo.listUserAgentConnections,
  upsertAgentSoftphoneConfig: platformRepo.upsertAgentSoftphoneConfig,

  // ── Tenant / Company DB Repository ─────────────────────────────────────────
  findUserCallActions: tenantRepo.findUserCallActions,
  findLead: tenantRepo.findLead,
  findUserNames: tenantRepo.findUserNames,
  insertCall: tenantRepo.insertCall,
  setCallParty: tenantRepo.setCallParty,
  findLeadByPhone: tenantRepo.findLeadByPhone,
  findCallByProviderSid: tenantRepo.findCallByProviderSid,
  applyCallResult: tenantRepo.applyCallResult,
  findLastCallerForLead: tenantRepo.findLastCallerForLead,
  setCallRecording: tenantRepo.setCallRecording,
  findCallById: tenantRepo.findCallById,
  countCallsToday: tenantRepo.countCallsToday,
  insertTransfer: tenantRepo.insertTransfer,
  findOpenTransfer: tenantRepo.findOpenTransfer,
  closeTransfer: tenantRepo.closeTransfer,
  findLeadsByIds: tenantRepo.findLeadsByIds,
  findCall: tenantRepo.findCall,
  updateCall: tenantRepo.updateCall,
  addCallEvent: tenantRepo.addCallEvent,
  listCallEvents: tenantRepo.listCallEvents,
  listCallTransfers: tenantRepo.listCallTransfers,
  findCallDetail: tenantRepo.findCallDetail,
  markHoldStarted: tenantRepo.markHoldStarted,
  markHoldEnded: tenantRepo.markHoldEnded,
  touchOpenCalls: tenantRepo.touchOpenCalls,
  closeStaleCalls: tenantRepo.closeStaleCalls,
  listTenantUsers: tenantRepo.listTenantUsers,
  findTenantUser: tenantRepo.findTenantUser,
  listCallLogs: tenantRepo.listCallLogs,
  getCallLogsKpi: tenantRepo.getCallLogsKpi,
  getCallLogsFilterOptions: tenantRepo.getCallLogsFilterOptions,
};

