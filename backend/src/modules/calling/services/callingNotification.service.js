/**
 * src/modules/calling/services/callingNotification.service.js
 *
 * Centralized, dynamic notification dispatcher for the Calling module.
 * Fully dynamic: zero hardcoded role names.
 * Uses reporting hierarchy (reports_to_user_id), tenant client admins (is_client_admin/hierarchy_level=1),
 * lead owners, and platform super admins.
 *
 * Persists polymorphic notifications to platform_notifications and emits in real-time via Socket.IO.
 */

const masterDb = require('../../../infrastructure/masterDb');
const notificationsService = require('../../notifications/notifications.service');
const notificationsRepository = require('../../notifications/notifications.repository');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves the direct supervisor for a tenant user via reports_to_user_id.
 * Dynamic: works regardless of whether role is "Manager", "Team Lead", "Supervisor", etc.
 */
async function getDirectSupervisor(pool, userId) {
  if (!pool || !userId) return null;
  try {
    const { rows } = await pool.query(
      `SELECT u.reports_to_user_id, mgr.user_name AS manager_name, mgr.email AS manager_email
       FROM users u
       JOIN users mgr ON mgr.user_id = u.reports_to_user_id
       WHERE u.user_id = $1 AND mgr.user_status = 'active'`,
      [userId]
    );
    return rows[0] || null;
  } catch (err) {
    console.error('[callingNotification] Failed to query supervisor:', err.message);
    return null;
  }
}

/**
 * Resolves tenant client admins dynamically without hardcoded role strings.
 */
async function getTenantAdmins(pool) {
  if (!pool) return [];
  try {
    const { rows } = await pool.query(
      `SELECT u.user_id, u.user_name, u.email
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE (r.is_client_admin = true OR r.hierarchy_level = 1)
         AND u.user_status = 'active'`
    );
    return rows;
  } catch (err) {
    console.error('[callingNotification] Failed to query tenant admins:', err.message);
    return [];
  }
}

/**
 * Resolves user name from tenant DB.
 */
async function getUserName(pool, userId) {
  if (!pool || !userId) return null;
  try {
    const { rows } = await pool.query('SELECT user_name FROM users WHERE user_id = $1', [userId]);
    return rows[0]?.user_name || null;
  } catch {
    return null;
  }
}

/**
 * Resolves lead details from tenant DB.
 */
async function getLeadDetails(pool, leadId) {
  if (!pool || !leadId) return null;
  try {
    const { rows } = await pool.query(
      'SELECT lead_id, name, phone, owner_user_id FROM leads WHERE lead_id = $1',
      [leadId]
    );
    return rows[0] || null;
  } catch {
    return null;
  }
}

/**
 * Resolves customer/lead label for a call.
 */
async function getCallLeadLabel(pool, callId, leadId) {
  if (!pool) return 'Customer';
  try {
    if (leadId) {
      const lead = await getLeadDetails(pool, leadId);
      if (lead) return lead.name || lead.phone || 'Customer';
    }
    if (callId) {
      const { rows } = await pool.query(
        `SELECT l.name, l.phone, c.phone_number
         FROM calls c
         LEFT JOIN leads l ON l.lead_id = c.lead_id
         WHERE c.call_id = $1`,
        [callId]
      );
      if (rows[0]) {
        return rows[0].name || rows[0].phone || rows[0].phone_number || 'Customer';
      }
    }
  } catch (err) {
    console.warn('[callingNotification] Failed to get lead label:', err.message);
  }
  return 'Customer';
}

/**
 * Resolves an employee's CRM UUID from a transfer record.
 * Handles targetUserId, target_user_id, TCN agent_sid, and username matching.
 */
async function resolveTargetUserId(tenantId, pool, transfer) {
  if (!transfer) return null;

  // 1. Direct targetUserId / target_user_id
  if (transfer.targetUserId && UUID_REGEX.test(transfer.targetUserId)) {
    return transfer.targetUserId;
  }
  if (transfer.target_user_id && UUID_REGEX.test(transfer.target_user_id)) {
    return transfer.target_user_id;
  }

  // 2. target_detail if already a UUID
  if (transfer.target_detail && UUID_REGEX.test(transfer.target_detail)) {
    return transfer.target_detail;
  }

  // 3. target_detail is a TCN agent_sid (e.g. "2325254") -> resolve via Master DB
  if (transfer.target_detail && tenantId) {
    try {
      const { rows } = await masterDb.query(
        'SELECT user_id FROM tenant_call_agents WHERE tenant_id = $1 AND agent_sid = $2 LIMIT 1',
        [tenantId, String(transfer.target_detail)]
      );
      if (rows[0]?.user_id && UUID_REGEX.test(rows[0].user_id)) {
        return rows[0].user_id;
      }
    } catch (err) {
      console.warn('[callingNotification] Failed to resolve target user by agent_sid:', err.message);
    }
  }

  // 4. Fallback: match by target_label in tenant DB
  if (transfer.target_label && pool) {
    try {
      const { rows } = await pool.query(
        'SELECT user_id FROM users WHERE LOWER(user_name) = LOWER($1) OR LOWER(email) = LOWER($1) LIMIT 1',
        [transfer.target_label.trim()]
      );
      if (rows[0]?.user_id && UUID_REGEX.test(rows[0].user_id)) {
        return rows[0].user_id;
      }
    } catch (err) {
      console.warn('[callingNotification] Failed to resolve target user by label:', err.message);
    }
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// CALLING NOTIFICATION EVENT DISPATCHERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Dispatches notifications when an incoming or outbound call is missed / unanswered.
 * Notifies:
 *   1. The call agent / telecaller
 *   2. Their direct supervisor (dynamic hierarchy)
 *   3. The lead owner (if different from caller)
 */
async function notifyMissedCall(tenantId, pool, { call, lead: leadParam = null }) {
  if (!tenantId || !call) return [];

  const lead = leadParam || (call.lead_id ? await getLeadDetails(pool, call.lead_id) : null);
  const leadLabel = lead?.name ? `${lead.name} (${lead.phone || ''})`.trim() : (call.phone_number || 'Lead');
  const agentName = call.user_id ? (await getUserName(pool, call.user_id)) || 'Agent' : 'Agent';

  const recipientIds = new Set();
  const notificationsToCreate = [];

  // 1. Notify the telecaller/agent
  if (call.user_id && UUID_REGEX.test(call.user_id)) {
    recipientIds.add(call.user_id);
    notificationsToCreate.push({
      recipient_type: 'tenant_user',
      recipient_id: call.user_id,
      tenant_id: tenantId,
      module: 'calling',
      notification_type: 'CALL_MISSED',
      title: 'Missed Call',
      message: `Missed call with ${leadLabel}.`,
      action_url: `/module/calls?filter=missed`,
      entity_type: 'call',
      entity_id: call.call_id,
      metadata: {
        call_id: call.call_id,
        lead_id: call.lead_id,
        direction: call.direction,
        ended_by: call.ended_by,
        reason: call.end_reason,
      },
    });
  }

  // 2. Notify the lead owner (if different from agent)
  if (lead?.owner_user_id && UUID_REGEX.test(lead.owner_user_id) && !recipientIds.has(lead.owner_user_id)) {
    recipientIds.add(lead.owner_user_id);
    notificationsToCreate.push({
      recipient_type: 'tenant_user',
      recipient_id: lead.owner_user_id,
      tenant_id: tenantId,
      module: 'calling',
      notification_type: 'CALL_MISSED',
      title: 'Missed Call on Assigned Lead',
      message: `A call with your assigned lead ${leadLabel} was missed.`,
      action_url: `/module/calls?filter=missed`,
      entity_type: 'call',
      entity_id: call.call_id,
      metadata: {
        call_id: call.call_id,
        lead_id: lead.lead_id,
        direction: call.direction,
      },
    });
  }

  // 3. Notify direct supervisor dynamically
  if (call.user_id && pool) {
    const supervisor = await getDirectSupervisor(pool, call.user_id);
    if (supervisor?.reports_to_user_id && UUID_REGEX.test(supervisor.reports_to_user_id) && !recipientIds.has(supervisor.reports_to_user_id)) {
      recipientIds.add(supervisor.reports_to_user_id);
      notificationsToCreate.push({
        recipient_type: 'tenant_user',
        recipient_id: supervisor.reports_to_user_id,
        tenant_id: tenantId,
        module: 'calling',
        notification_type: 'CALL_MISSED',
        title: 'Team Missed Call',
        message: `${agentName} missed a call with ${leadLabel}.`,
        action_url: `/module/calls?filter=missed`,
        entity_type: 'call',
        entity_id: call.call_id,
        metadata: {
          call_id: call.call_id,
          agent_user_id: call.user_id,
          agent_name: agentName,
          lead_id: call.lead_id,
        },
      });
    }
  }

  return notificationsService.createBatchGenericNotifications(notificationsToCreate);
}

/**
 * Dispatches notification when a call is transferred to an agent (initiated or completed).
 */
async function notifyCallTransferred(tenantId, pool, { transfer, call, callerUserId, type = 'completed' }) {
  if (!tenantId || !transfer) return null;

  const targetUserId = await resolveTargetUserId(tenantId, pool, transfer);
  if (!targetUserId) {
    console.warn('[callingNotification] notifyCallTransferred: could not resolve target UUID for transfer:', transfer.target_label);
    return null;
  }

  const callerName = callerUserId ? (await getUserName(pool, callerUserId)) || 'A colleague' : 'A colleague';
  const customerLabel = await getCallLeadLabel(pool, call?.call_id || transfer.call_id, call?.lead_id);
  const isInitiated = type === 'initiated';

  return notificationsService.createGenericNotification({
    recipient_type: 'tenant_user',
    recipient_id: targetUserId,
    tenant_id: tenantId,
    module: 'calling',
    notification_type: 'CALL_TRANSFERRED',
    title: isInitiated ? 'Incoming Call Transfer' : 'Call Transferred to You',
    message: isInitiated
      ? `${callerName} is transferring a call with ${customerLabel} to you.`
      : `Call with ${customerLabel} was handed off to you by ${callerName}.`,
    action_url: `/module/calls`,
    entity_type: 'call',
    entity_id: call?.call_id || transfer.call_id || null,
    metadata: {
      call_id: call?.call_id || transfer.call_id || null,
      transfer_id: transfer.transfer_id,
      caller_user_id: callerUserId,
      type,
    },
  });
}

/**
 * Dispatches notification when an agent is invited / added into a 3-way conference.
 */
async function notifyConferenceJoined(tenantId, pool, { transfer, call, callerUserId }) {
  if (!tenantId || !transfer) return null;

  const targetUserId = await resolveTargetUserId(tenantId, pool, transfer);
  if (!targetUserId) {
    console.warn('[callingNotification] notifyConferenceJoined: could not resolve target UUID for transfer:', transfer.target_label);
    return null;
  }

  const callerName = callerUserId ? (await getUserName(pool, callerUserId)) || 'A colleague' : 'A colleague';
  const customerLabel = await getCallLeadLabel(pool, call?.call_id || transfer.call_id, call?.lead_id);

  return notificationsService.createGenericNotification({
    recipient_type: 'tenant_user',
    recipient_id: targetUserId,
    tenant_id: tenantId,
    module: 'calling',
    notification_type: 'CALL_CONFERENCE_INVITED',
    title: '3-Way Conference Invitation',
    message: `${callerName} added you to a 3-way conference with ${customerLabel}.`,
    action_url: `/module/calls`,
    entity_type: 'call',
    entity_id: call?.call_id || transfer.call_id || null,
    metadata: {
      call_id: call?.call_id || transfer.call_id || null,
      transfer_id: transfer.transfer_id,
      caller_user_id: callerUserId,
    },
  });
}

/**
 * Dispatches high-priority system alert to Super Admins when TCN SIP or provider connection fails.
 */
async function notifyProviderAlert(tenantId, { title, message, errorDetail, tenantName }) {
  const superAdminIds = await notificationsRepository.findActiveSuperAdminIds();
  if (!superAdminIds || superAdminIds.length === 0) return [];

  const items = superAdminIds.map((adminId) => ({
    recipient_type: 'platform_user',
    recipient_id: adminId,
    tenant_id: null,
    module: 'calling',
    notification_type: 'CALL_SYSTEM_ALERT',
    title: title || 'Telephony Provider Alert',
    message: message || `Calling error for ${tenantName || 'tenant'}: ${errorDetail || 'Connection failed'}`,
    action_url: `/platform/calling`,
    entity_type: 'tenant_call_config',
    metadata: {
      tenant_id: tenantId,
      error: errorDetail,
    },
  }));

  return notificationsService.createBatchGenericNotifications(items);
}

module.exports = {
  getDirectSupervisor,
  getTenantAdmins,
  resolveTargetUserId,
  notifyMissedCall,
  notifyCallTransferred,
  notifyConferenceJoined,
  notifyProviderAlert,
};
