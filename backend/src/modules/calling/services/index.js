/**
 * src/modules/calling/services/index.js
 *
 * Facade aggregating all calling domain services.
 * Keeps a single, unified interface with zero breaking changes for callers.
 */

const callingCommon = require('./callingCommon');
const callingAdmin = require('./callingAdmin.service');
const callingAuth = require('./callingAuth.service');
const callingPresence = require('./callingPresence.service');
const callingVoice = require('./callingVoice.service');
const callingTransfer = require('./callingTransfer.service');
const callingInbound = require('./callingInbound.service');
const callingRecording = require('./callingRecording.service');
const callingNotification = require('./callingNotification.service');

module.exports = {
  // Super Admin setup & Tenant lines
  listTenants: callingAdmin.listTenants,
  getTenantSetup: callingAdmin.getTenantSetup,
  addAccount: callingAdmin.addAccount,
  updateAccount: callingAdmin.updateAccount,
  deleteAccount: callingAdmin.deleteAccount,
  setDefaultAccount: callingAdmin.setDefaultAccount,
  getAccountSecrets: callingAdmin.getAccountSecrets,
  saveConfig: callingAdmin.saveConfig,
  setPaused: callingAdmin.setPaused,
  removeConfig: callingAdmin.removeConfig,
  addLine: callingAdmin.addLine,
  updateLine: callingAdmin.updateLine,
  setDefaultLine: callingAdmin.setDefaultLine,
  removeLine: callingAdmin.removeLine,
  listTenantUsersWithSoftphone: callingAdmin.listTenantUsersWithSoftphone,
  getUserSoftphoneAccounts: callingAdmin.getUserSoftphoneAccounts,
  saveUserSoftphoneAccounts: callingAdmin.saveUserSoftphoneAccounts,
  startConnectForUser: callingAdmin.startConnectForUser,
  saveDialerSettings: callingAdmin.saveDialerSettings,

  // Workspace status & entitlements
  getStatus: callingAdmin.getStatus,
  getIntegrationCard: callingAdmin.getIntegrationCard,
  activate: callingAdmin.activate,
  deactivate: callingAdmin.deactivate,
  listTeam: callingAdmin.listTeam,

  // TCN OAuth connection & token context
  startConnect: callingAuth.startConnect,
  finishConnect: callingAuth.finishConnect,
  disconnect: callingAuth.disconnect,

  // Softphone presence & WebRTC sessions
  goOnline: callingPresence.goOnline,
  getAgentStatus: callingPresence.getAgentStatus,
  setReady: callingPresence.setReady,
  setAvailability: callingPresence.setAvailability,
  goOffline: callingPresence.goOffline,

  // Core telephony & call actions
  dial: callingVoice.dial,
  hold: callingVoice.hold,
  resume: callingVoice.resume,
  keypad: callingVoice.keypad,
  hangUp: callingVoice.hangUp,
  getCallTimeline: callingVoice.getCallTimeline,
  updateCallResult: callingVoice.updateCallResult,

  // Inbound calls & webhooks
  registerIncoming: callingInbound.registerIncoming,
  acceptIncoming: callingInbound.acceptIncoming,
  declineIncoming: callingInbound.declineIncoming,
  lookupCaller: callingInbound.lookupCaller,
  handleCallResult: callingInbound.handleCallResult,
  routeCallback: callingInbound.routeCallback,
  setMyExtension: callingInbound.setMyExtension,

  // Recordings & Background queue
  processRecordingJobs: callingRecording.processRecordingJobs,
  closeStaleCalls: callingRecording.closeStaleCalls,
  getRecordingFile: callingRecording.getRecordingFile,

  // Warm Transfer & 3-Way Conference
  listTransferTargets: callingTransfer.listTransferTargets,
  startCallTransfer: callingTransfer.startCallTransfer,
  getOpenTransfer: callingTransfer.getOpenTransfer,
  listTransferMembers: callingTransfer.listTransferMembers,
  completeTransfer: callingTransfer.completeTransfer,
  cancelCallTransfer: callingTransfer.cancelCallTransfer,
  setTransferMemberMuted: callingTransfer.setTransferMemberMuted,
  startConference: callingTransfer.startConference,
  forgetTransfer: callingTransfer.forgetTransfer,

  // Call Logs Analytics & Exports
  getCallLogs: callingVoice.getCallLogs,
  getCallLogsFilterOptions: callingVoice.getCallLogsFilterOptions,
  bulkDownloadRecordings: callingVoice.bulkDownloadRecordings,

  // Calling Notifications
  notification: callingNotification,

  // Exposed internals for unit tests
  _internals: {
    toLocalNumber: callingCommon.toLocalNumber,
    toE164: callingCommon.toE164,
    toApiError: callingCommon.toApiError,
    redirectUri: callingCommon.redirectUri,
    mapResult: callingInbound.mapResult,
    customerFromRows: callingInbound.customerFromRows,
    audioExtension: callingRecording.audioExtension,
    isPublicUrl: callingRecording.isPublicUrl,
  },
};

