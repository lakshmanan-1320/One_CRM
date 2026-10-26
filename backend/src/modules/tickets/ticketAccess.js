/**
 * backend/src/modules/tickets/ticketAccess.js
 *
 * Department-based ticket access for platform users (one rule for list,
 * detail, actions, attachments and realtime):
 *
 *   Super Admin                -> every ticket
 *   Everyone else              -> tickets of the departments they actively belong to,
 *                                 plus tickets assigned to them or escalated to them
 *                                 (an SLA escalation can reach a manager in another
 *                                 department through the reporting chain)
 *   Unclassified (Needs Review) -> Super Admin and every manager (supervisory role);
 *                                 a manager classifies them into their OWN departments
 *                                 (see canClaimDepartment), which claims the ticket
 *
 * What a user may DO on an accessible ticket is still decided by their role
 * (supervisory roles reassign / reclassify / close; agents reply and resolve).
 */

const masterDb = require('../../infrastructure/masterDb');
const ApiError = require('../../common/errors/ApiError');

function isSuperAdmin(auth) {
  const role = auth?.role || auth?.user?.role || auth?.roleCode;
  return auth?.panel === 'super_admin' || role === 'super_admin';
}

async function getUserDepartmentIds(userId, db = masterDb) {
  if (!userId) return [];
  const res = await db.query(
    `SELECT m.department_id
     FROM platform_department_members m
     JOIN platform_departments d ON d.department_id = m.department_id AND d.is_active = true
     WHERE m.platform_user_id = $1 AND m.is_active = true`,
    [userId]
  );
  return res.rows.map((r) => r.department_id);
}

function isSupervisory(auth) {
  return auth?.user?.is_supervisory === true;
}

/**
 * Visibility filter for ticket lists. `null` = no restriction (Super Admin).
 * @returns {Promise<null|{ userId: string, departmentIds: string[], canTriage: boolean }>}
 */
async function getTicketScope(auth) {
  if (isSuperAdmin(auth)) return null;
  const userId = auth?.platformUserId || null;
  return { userId, departmentIds: await getUserDepartmentIds(userId), canTriage: isSupervisory(auth) };
}

/** Does this scope allow this ticket? (pure; ticket needs department_id / assigned_to / escalated_to_manager_id) */
function scopeAllows(scope, ticket) {
  if (!scope) return true;
  if (!ticket) return false;
  if (scope.userId && (ticket.assigned_to === scope.userId || ticket.escalated_to_manager_id === scope.userId)) return true;
  if (!ticket.department_id) return Boolean(scope.canTriage && ticket.needs_triage);
  return scope.departmentIds.includes(ticket.department_id);
}

/** May this user classify a Needs Review ticket into a category of this department? */
function canClaimDepartment(scope, departmentId) {
  if (!scope) return true;
  return Boolean(scope.canTriage && departmentId && scope.departmentIds.includes(departmentId));
}

async function canAccessTicket(auth, ticket) {
  return scopeAllows(await getTicketScope(auth), ticket);
}

/** Throws 403 unless the user may access the ticket. */
async function assertTicketAccess(auth, ticket, message = 'You can only access tickets of your own departments.') {
  if (!(await canAccessTicket(auth, ticket))) {
    throw ApiError.forbidden(message, 'FORBIDDEN_TICKET_ACCESS');
  }
}

module.exports = {
  isSuperAdmin,
  getUserDepartmentIds,
  getTicketScope,
  scopeAllows,
  canClaimDepartment,
  isSupervisory,
  canAccessTicket,
  assertTicketAccess,
};
