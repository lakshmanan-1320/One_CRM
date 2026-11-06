/**
 * backend/tests/callingNotification.test.js
 *
 * Unit tests for polymorphic in-app notifications and dynamic calling notification engine.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const callingNotification = require('../src/modules/calling/services/callingNotification.service');
const notificationsService = require('../src/modules/notifications/notifications.service');
const notificationsRepository = require('../src/modules/notifications/notifications.repository');

const AGENT_UUID = '11111111-1111-1111-1111-111111111111';
const MANAGER_UUID = '22222222-2222-2222-2222-222222222222';
const OWNER_UUID = '33333333-3333-3333-3333-333333333333';
const TARGET_UUID = '44444444-4444-4444-4444-444444444444';
const ADMIN_UUID = '55555555-5555-5555-5555-555555555555';

// ── 1. Dynamic Recipient Resolution (Zero static hardcoded roles) ────────────

test('getDirectSupervisor resolves manager through reports_to_user_id', async () => {
  const mockPool = {
    query: async (sql, params) => {
      assert.match(sql, /reports_to_user_id/);
      assert.equal(params[0], AGENT_UUID);
      return {
        rows: [
          {
            reports_to_user_id: MANAGER_UUID,
            manager_name: 'Priya Sharma (Sales Lead)',
            manager_email: 'priya@example.com',
          },
        ],
      };
    },
  };

  const supervisor = await callingNotification.getDirectSupervisor(mockPool, AGENT_UUID);
  assert.ok(supervisor);
  assert.equal(supervisor.reports_to_user_id, MANAGER_UUID);
  assert.equal(supervisor.manager_name, 'Priya Sharma (Sales Lead)');
});

test('getDirectSupervisor returns null if user has no reports_to_user_id', async () => {
  const mockPool = {
    query: async () => ({ rows: [] }),
  };
  const supervisor = await callingNotification.getDirectSupervisor(mockPool, AGENT_UUID);
  assert.equal(supervisor, null);
});

test('getTenantAdmins dynamically resolves admins via is_client_admin or hierarchy_level = 1', async () => {
  const mockPool = {
    query: async (sql) => {
      assert.match(sql, /is_client_admin = true OR r\.hierarchy_level = 1/);
      return {
        rows: [
          { user_id: ADMIN_UUID, user_name: 'Managing Director', email: 'director@tenant.com' },
        ],
      };
    },
  };

  const admins = await callingNotification.getTenantAdmins(mockPool);
  assert.equal(admins.length, 1);
  assert.equal(admins[0].user_id, ADMIN_UUID);
});

// ── 2. Calling Event Notifications ──────────────────────────────────────────

test('notifyMissedCall dispatches polymorphic notifications to agent and supervisor', async () => {
  const createdItems = [];
  const originalCreateBatch = notificationsService.createBatchGenericNotifications;
  notificationsService.createBatchGenericNotifications = async (items) => {
    createdItems.push(...items);
    return items;
  };

  const mockPool = {
    query: async (sql, params) => {
      if (sql.includes('reports_to_user_id')) {
        return {
          rows: [{ reports_to_user_id: MANAGER_UUID, manager_name: 'Team Lead', manager_email: 'lead@corp.com' }],
        };
      }
      if (sql.includes('SELECT user_name FROM users')) {
        return { rows: [{ user_name: 'Caller Agent' }] };
      }
      if (sql.includes('FROM leads WHERE lead_id')) {
        return { rows: [{ lead_id: '99999999-9999-9999-9999-999999999999', name: 'John Doe', phone: '+919876543210', owner_user_id: OWNER_UUID }] };
      }
      return { rows: [] };
    },
  };

  try {
    const call = {
      call_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      user_id: AGENT_UUID,
      lead_id: '99999999-9999-9999-9999-999999999999',
      direction: 'outbound',
      ended_by: 'Network',
      end_reason: 'No Answer',
    };

    await callingNotification.notifyMissedCall('tenant-abc', mockPool, { call });

    // Expect notifications for: 1) Agent, 2) Lead Owner, 3) Supervisor
    assert.equal(createdItems.length, 3);

    const agentNotif = createdItems.find((n) => n.recipient_id === AGENT_UUID);
    assert.ok(agentNotif);
    assert.equal(agentNotif.module, 'calling');
    assert.equal(agentNotif.notification_type, 'CALL_MISSED');
    assert.equal(agentNotif.action_url, '/module/calls?filter=missed');

    const ownerNotif = createdItems.find((n) => n.recipient_id === OWNER_UUID);
    assert.ok(ownerNotif);
    assert.equal(ownerNotif.notification_type, 'CALL_MISSED');

    const mgrNotif = createdItems.find((n) => n.recipient_id === MANAGER_UUID);
    assert.ok(mgrNotif);
    assert.equal(mgrNotif.title, 'Team Missed Call');
  } finally {
    notificationsService.createBatchGenericNotifications = originalCreateBatch;
  }
});

test('notifyCallTransferred creates notification for target agent', async () => {
  let createdNotif = null;
  const originalCreate = notificationsService.createGenericNotification;
  notificationsService.createGenericNotification = async (payload) => {
    createdNotif = payload;
    return payload;
  };

  const mockPool = {
    query: async (sql) => {
      if (sql.includes('user_name FROM users')) return { rows: [{ user_name: 'Transferring Agent' }] };
      if (sql.includes('FROM calls c')) return { rows: [{ name: 'Ashmitha', phone: '+918825909442' }] };
      return { rows: [] };
    },
  };

  try {
    const transfer = {
      transfer_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      call_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      target_type: 'agent',
      target_detail: TARGET_UUID,
      target_label: 'Anand Kumar',
    };

    await callingNotification.notifyCallTransferred('tenant-xyz', mockPool, {
      transfer,
      callerUserId: AGENT_UUID,
      type: 'initiated',
    });

    assert.ok(createdNotif);
    assert.equal(createdNotif.recipient_id, TARGET_UUID);
    assert.equal(createdNotif.module, 'calling');
    assert.equal(createdNotif.notification_type, 'CALL_TRANSFERRED');
    assert.equal(createdNotif.title, 'Incoming Call Transfer');
    assert.equal(createdNotif.action_url, '/module/calls');
  } finally {
    notificationsService.createGenericNotification = originalCreate;
  }
});

test('notifyConferenceJoined creates 3-way conference notification for invited colleague', async () => {
  let createdNotif = null;
  const originalCreate = notificationsService.createGenericNotification;
  notificationsService.createGenericNotification = async (payload) => {
    createdNotif = payload;
    return payload;
  };

  const mockPool = {
    query: async (sql) => {
      if (sql.includes('user_name FROM users')) return { rows: [{ user_name: 'Host Agent' }] };
      if (sql.includes('FROM calls c')) return { rows: [{ name: 'Ashmitha', phone: '+918825909442' }] };
      return { rows: [] };
    },
  };

  try {
    const transfer = {
      transfer_id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      call_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      target_type: 'agent',
      target_detail: TARGET_UUID,
      target_label: 'Sanjay',
    };

    await callingNotification.notifyConferenceJoined('tenant-xyz', mockPool, {
      transfer,
      callerUserId: AGENT_UUID,
    });

    assert.ok(createdNotif);
    assert.equal(createdNotif.recipient_id, TARGET_UUID);
    assert.equal(createdNotif.notification_type, 'CALL_CONFERENCE_INVITED');
    assert.equal(createdNotif.title, '3-Way Conference Invitation');
    assert.match(createdNotif.message, /added you to a 3-way conference/);
  } finally {
    notificationsService.createGenericNotification = originalCreate;
  }
});

test('notifyProviderAlert notifies all active platform super admins', async () => {
  const originalFindSuper = notificationsRepository.findActiveSuperAdminIds;
  const originalCreateBatch = notificationsService.createBatchGenericNotifications;

  notificationsRepository.findActiveSuperAdminIds = async () => [ADMIN_UUID];

  let batched = [];
  notificationsService.createBatchGenericNotifications = async (items) => {
    batched = items;
    return items;
  };

  try {
    await callingNotification.notifyProviderAlert('tenant-1', {
      title: 'TCN Token Failed',
      message: 'Token expired',
      errorDetail: 'OAuth 401',
      tenantName: 'BrightPath Learning',
    });

    assert.equal(batched.length, 1);
    assert.equal(batched[0].recipient_type, 'platform_user');
    assert.equal(batched[0].recipient_id, ADMIN_UUID);
    assert.equal(batched[0].notification_type, 'CALL_SYSTEM_ALERT');
    assert.equal(batched[0].action_url, '/platform/calling');
  } finally {
    notificationsRepository.findActiveSuperAdminIds = originalFindSuper;
    notificationsService.createBatchGenericNotifications = originalCreateBatch;
  }
});

// ── 3. Backward Compatibility: Ticket notifications unaffected ──────────────

test('createNotification supports both tickets with ticket_id and polymorphic calling with null ticket_id', async () => {
  const executedQueries = [];
  const mockDb = {
    query: async (sql, values) => {
      executedQueries.push({ sql, values });
      return { rows: [{ notification_id: 'notif-1', ...values }] };
    },
  };

  // Ticket notification: passes ticket_id and ticket_number
  await notificationsRepository.createNotification(mockDb, {
    recipient_type: 'platform_user',
    recipient_id: AGENT_UUID,
    ticket_id: 'ticket-uuid',
    ticket_number: 'TCK-1001',
    notification_type: 'TICKET_ASSIGNED',
    title: 'Ticket assigned',
    message: 'TCK-1001 assigned',
  });

  const ticketCall = executedQueries[0];
  assert.equal(ticketCall.values[3], 'ticket-uuid');
  assert.equal(ticketCall.values[4], 'TCK-1001');
  assert.equal(ticketCall.values[5], 'tickets'); // default module

  // Calling notification: ticket_id and ticket_number are omitted (null)
  await notificationsRepository.createNotification(mockDb, {
    recipient_type: 'tenant_user',
    recipient_id: TARGET_UUID,
    tenant_id: 'tenant-uuid',
    module: 'calling',
    notification_type: 'CALL_MISSED',
    title: 'Missed Call',
    message: 'Missed call with Lead',
    action_url: '/module/calls?filter=missed',
  });

  const callingCall = executedQueries[1];
  assert.equal(callingCall.values[3], null);
  assert.equal(callingCall.values[4], null);
  assert.equal(callingCall.values[5], 'calling');
  assert.equal(callingCall.values[6], '/module/calls?filter=missed');
});
