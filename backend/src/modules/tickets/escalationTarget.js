/**
 * backend/src/modules/tickets/escalationTarget.js
 *
 * Chooses WHO receives a first-response SLA escalation, respecting shifts:
 *   1. the assignee's reporting manager, if on duty
 *   2. the next senior person up the reporting chain who is on duty
 *   3. an on-duty supervisory member of the ticket's department
 *   4. nobody -> caller escalates to the Super Admin Concern Queue
 * Super Admins are never picked here; they are the final Concern Queue fallback.
 */

const masterDb = require('../../infrastructure/masterDb');
const shiftsService = require('../platform/shifts/shifts.service');

async function findReportingChain(db, userId) {
  const res = await db.query(
    `WITH RECURSIVE chain AS (
       SELECT u.platform_user_id, u.reports_to_id, 0 AS depth, ARRAY[u.platform_user_id] AS path
       FROM platform_users u WHERE u.platform_user_id = $1
       UNION ALL
       SELECT m.platform_user_id, m.reports_to_id, c.depth + 1, c.path || m.platform_user_id
       FROM platform_users m
       JOIN chain c ON m.platform_user_id = c.reports_to_id
       WHERE NOT (m.platform_user_id = ANY(c.path)) AND c.depth < 10
     )
     SELECT u.platform_user_id, u.platform_user_name, u.platform_user_email, u.role, c.depth
     FROM chain c
     JOIN platform_users u ON u.platform_user_id = c.platform_user_id
     WHERE c.depth > 0 AND u.platform_user_status = 'active'
     ORDER BY c.depth ASC`,
    [userId]
  );
  return res.rows;
}

async function findDepartmentSupervisors(db, departmentId, excludeUserIds) {
  if (!departmentId) return [];
  const res = await db.query(
    `SELECT u.platform_user_id, u.platform_user_name, u.platform_user_email, u.role
     FROM platform_department_members m
     JOIN platform_users u ON u.platform_user_id = m.platform_user_id AND u.platform_user_status = 'active'
     JOIN platform_roles r ON r.role_code = u.role AND r.is_supervisory = true
     WHERE m.department_id = $1 AND m.is_active = true
       AND u.role <> 'super_admin'
       AND NOT (u.platform_user_id = ANY($2::uuid[]))
     ORDER BY m.created_at ASC`,
    [departmentId, excludeUserIds]
  );
  return res.rows;
}

async function isOnDuty(userId, at) {
  const duty = await shiftsService.isUserCurrentlyOnShift(userId, at);
  return Boolean(duty?.on_duty);
}

/**
 * @returns {Promise<{ target: object|null, path: string }>}
 *   path: REPORTING_MANAGER | SENIOR_IN_CHAIN | DEPARTMENT_SUPERVISOR | NO_MANAGER | NO_ON_DUTY_MANAGER
 */
async function findOnDutyEscalationTarget({ ticket, at = new Date(), db = masterDb }) {
  if (!ticket?.assigned_to) return { target: null, path: 'NO_MANAGER' };

  const chain = (await findReportingChain(db, ticket.assigned_to)).filter((u) => u.role !== 'super_admin');
  for (let i = 0; i < chain.length; i += 1) {
    if (await isOnDuty(chain[i].platform_user_id, at)) {
      return { target: chain[i], path: i === 0 ? 'REPORTING_MANAGER' : 'SENIOR_IN_CHAIN' };
    }
  }

  const supervisors = await findDepartmentSupervisors(db, ticket.department_id, [ticket.assigned_to]);
  for (const supervisor of supervisors) {
    if (await isOnDuty(supervisor.platform_user_id, at)) {
      return { target: supervisor, path: 'DEPARTMENT_SUPERVISOR' };
    }
  }

  return { target: null, path: chain.length || supervisors.length ? 'NO_ON_DUTY_MANAGER' : 'NO_MANAGER' };
}

module.exports = { findOnDutyEscalationTarget, findReportingChain, findDepartmentSupervisors };
