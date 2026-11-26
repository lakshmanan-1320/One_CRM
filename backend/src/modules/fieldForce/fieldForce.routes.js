const express = require('express');
const { z } = require('zod');
const { auth } = require('../../common/middlewares/auth');
const { requireFeature } = require('../../common/middlewares/feature.middleware');
const { requireTenantNavigationPermission, visibleOwnerSql } = require('../../common/middlewares/permissions');
const { reverseGeocode } = require('./fieldForceGeocoding.service');

const router = express.Router();
router.use(auth);

const uuid = z.string().uuid();
const coordinate = z.number().min(-180).max(180);
const teamSchema = z.object({
  name: z.string().trim().min(1).max(140),
  description: z.string().trim().max(2000).optional().nullable(),
  userIds: z.array(uuid).min(1).max(200),
  leadUserId: uuid.nullable().optional(),
});
const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: coordinate,
  accuracyM: z.number().min(0).max(100000).optional().nullable(),
});
const visitSchema = z.object({
  customerIds: z.array(uuid).min(1).max(200).optional(),
  customerId: uuid.optional().nullable(),
  customerName: z.string().trim().min(1).max(180).optional(),
  customerAddress: z.string().trim().max(500).optional().nullable(),
  assignedTo: uuid.optional(),
  plannedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  visitOrder: z.number().int().min(1).max(500).optional(),
  notes: z.string().trim().max(4000).optional().nullable(),
}).refine((value) => value.customerIds?.length || value.customerId || value.customerName, { message: 'Choose at least one customer or enter a customer name.' });
const outcomeSchema = z.object({
  outcome: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
  contactName: z.string().trim().max(180).optional().nullable(),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: coordinate.optional(),
  accuracyM: z.number().min(0).max(100000).optional().nullable(),
  accuracyM: z.number().min(0).max(100000).optional().nullable(),
});
const expenseSchema = z.object({
  assignedTo: uuid.optional(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().trim().min(1).max(100),
  amount: z.number().positive().max(100000000),
  notes: z.string().trim().max(4000).optional().nullable(),
  receiptUrl: z.string().url().max(2000).optional().nullable(),
});
const reportRangeSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).refine((range) => Boolean(range.startDate) === Boolean(range.endDate), { message: 'Both startDate and endDate are required together.' });
const settingsSchema = z.object({
  locationCaptureIntervalSeconds: z.number().int().min(15).max(3600),
  geofenceRadiusMeters: z.number().int().min(10).max(10000),
  requireVisitCheckInLocation: z.boolean(),
  expenseCategories: z.array(z.string().trim().min(1).max(100)).min(1).max(50),
});
const customerSchema = z.object({
  customerName: z.string().trim().min(1).max(180),
  shopName: z.string().trim().min(1).max(180),
  email: z.string().trim().email().max(254),
  address: z.string().trim().min(1).max(1000),
  pincode: z.string().trim().min(2).max(20).regex(/^[A-Za-z0-9][A-Za-z0-9 -]*$/),
  mobileNumber: z.string().trim().min(7).max(30).regex(/^\+?[\d\s().-]+$/),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
}).refine((value) => (value.latitude == null) === (value.longitude == null), { message: 'GPS latitude and longitude must both be provided.' });
const customerStatusSchema = z.object({ isActive: z.boolean() });

function validate(schema) {
  return (req, res, next) => {
    try { req.body = schema.parse(req.body); next(); } catch (error) { next(error); }
  };
}
function fail(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  throw error;
}
function send(res, data, status = 200) {
  return res.status(status).json({ success: true, data });
}
function feature(code, submenu, action = 'view') {
  return [
    requireFeature('field_sales'),
    requireFeature(code, { exact: true }),
    requireTenantNavigationPermission('field_sales', submenu, action),
  ];
}
function isAdmin(req) {
  return req.auth.panel === 'client_admin' || Boolean(req.auth.user?.is_client_admin);
}
function recordVisibility(req, column = 'user_id', startIndex = 1) {
  return isAdmin(req)
    ? { clause: 'TRUE', params: [] }
    : visibleOwnerSql(req, column, [], startIndex);
}
function validateUsers(req, userIds) {
  const visibility = recordVisibility(req, 'u.user_id', 2);
  return req.auth.tenantPool.query(
    `SELECT u.user_id
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
      WHERE u.user_id = ANY($1::uuid[])
        AND u.user_status = 'active'
        AND COALESCE(r.is_client_admin, false) = false
        AND ${visibility.clause}`,
    [userIds, ...visibility.params]
  );
}
async function canManageTeam(req, teamId) {
  if (isAdmin(req)) return true;
  const visibility = recordVisibility(req, 'member_scope.user_id', 2);
  const { rowCount } = await req.auth.tenantPool.query(
    `SELECT 1 FROM field_force_teams t
      WHERE t.team_id=$1 AND EXISTS (
        SELECT 1 FROM field_force_team_members member_scope
         WHERE member_scope.team_id=t.team_id AND ${visibility.clause}
      ) LIMIT 1`,
    [teamId, ...visibility.params]
  );
  return rowCount > 0;
}
async function inTransaction(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
async function getFieldActivity(req, dateRange = null) {
  const db = req.auth.tenantPool;
  const visitVisibility = recordVisibility(req, 'v.user_id');
  const attendanceVisibility = recordVisibility(req, 'a.user_id');
  const expenseVisibility = recordVisibility(req, 'e.user_id');
  const rangeSql = (column, visibility) => dateRange
    ? ` AND ${column}>$${visibility.params.length + 1}::date AND ${column}<$${visibility.params.length + 2}::date`
    : '';
  const rangeParams = (visibility) => dateRange
    ? [...visibility.params, dateRange.startDate, dateRange.endDate]
    : visibility.params;
  const [visits, attendance, expenses] = await Promise.all([
    db.query(`SELECT v.visit_id AS activity_id,'visit' AS activity_type,v.planned_date AS activity_date,u.user_name,v.customer_name AS title,COALESCE(v.outcome,v.notes,'') AS details,v.status,NULL::numeric AS amount
      FROM field_force_visits v JOIN users u ON u.user_id=v.user_id WHERE ${visitVisibility.clause}${rangeSql('v.planned_date', visitVisibility)} ORDER BY v.planned_date DESC LIMIT 500`, rangeParams(visitVisibility)),
    db.query(`SELECT a.attendance_id AS activity_id,'attendance' AS activity_type,a.attendance_date AS activity_date,u.user_name,'Field attendance'::text AS title,
        CONCAT('Check-in: ',TO_CHAR(a.check_in_at,'YYYY-MM-DD HH24:MI'),CASE WHEN a.check_out_at IS NOT NULL THEN CONCAT(' · Check-out: ',TO_CHAR(a.check_out_at,'YYYY-MM-DD HH24:MI')) ELSE '' END,
          CASE WHEN a.check_in_location_name IS NOT NULL THEN CONCAT(' · Check-in place: ',a.check_in_location_name) ELSE '' END,
          CASE WHEN a.check_out_location_name IS NOT NULL THEN CONCAT(' · Check-out place: ',a.check_out_location_name) ELSE '' END) AS details,
        CASE WHEN a.check_out_at IS NULL THEN 'in_progress' ELSE 'completed' END AS status,NULL::numeric AS amount
      FROM field_force_attendance a JOIN users u ON u.user_id=a.user_id WHERE ${attendanceVisibility.clause}${rangeSql('a.attendance_date', attendanceVisibility)} ORDER BY a.attendance_date DESC LIMIT 500`, rangeParams(attendanceVisibility)),
    db.query(`SELECT e.expense_id AS activity_id,'expense' AS activity_type,e.expense_date AS activity_date,u.user_name,e.category AS title,COALESCE(e.notes,'') AS details,e.status,e.amount
      FROM field_force_expenses e JOIN users u ON u.user_id=e.user_id WHERE ${expenseVisibility.clause}${rangeSql('e.expense_date', expenseVisibility)} ORDER BY e.expense_date DESC LIMIT 500`, rangeParams(expenseVisibility)),
  ]);
  return [...visits.rows, ...attendance.rows, ...expenses.rows]
    .sort((a, b) => new Date(b.activity_date) - new Date(a.activity_date));
}

// Dashboard summary
router.get('/dashboard', ...feature('field_sales_dashboard', 'field-dashboard'), async (req, res, next) => {
  try {
    const db = req.auth.tenantPool;
    const visitsVisibility = recordVisibility(req, 'user_id');
    const attendanceVisibility = recordVisibility(req, 'user_id');
    const expenseVisibility = recordVisibility(req, 'user_id');
    const visits = await db.query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE status='completed')::int AS completed,
      count(*) FILTER (WHERE status='in_progress')::int AS in_progress
      FROM field_force_visits WHERE ${visitsVisibility.clause}`, visitsVisibility.params);
    const attendance = await db.query(`SELECT count(*)::int AS today,
      count(*) FILTER (WHERE check_out_at IS NULL)::int AS currently_out
      FROM field_force_attendance WHERE attendance_date=CURRENT_DATE AND ${attendanceVisibility.clause}`, attendanceVisibility.params);
    const expenses = await db.query(`SELECT count(*) FILTER (WHERE status='pending')::int AS pending,
      COALESCE(sum(amount) FILTER (WHERE status='pending'),0)::numeric(12,2) AS pending_amount
      FROM field_force_expenses WHERE ${expenseVisibility.clause}`, expenseVisibility.params);
    const teamVisibility = recordVisibility(req, 'tm.user_id');
    const teams = await db.query(`SELECT count(DISTINCT tm.team_id)::int AS total
      FROM field_force_team_members tm WHERE ${teamVisibility.clause}`, teamVisibility.params);
    const reps = await db.query(`SELECT count(DISTINCT tm.user_id)::int AS total
      FROM field_force_team_members tm WHERE ${teamVisibility.clause}`, teamVisibility.params);
    return send(res, { visits: visits.rows[0], attendance: attendance.rows[0], expenses: expenses.rows[0], teams: teams.rows[0].total, representatives: reps.rows[0].total });
  } catch (error) { next(error); }
});
router.get('/dashboard/activity', ...feature('field_sales_dashboard', 'field-dashboard'), async (req, res, next) => {
  try {
    const { startDate, endDate } = reportRangeSchema.parse(req.query);
    return send(res, await getFieldActivity(req, startDate ? { startDate, endDate } : null));
  }
  catch (error) { next(error); }
});

// Field team management. Client Admins can select any active non-admin user.
router.get('/users', ...feature('field_sales_team', 'field-team'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'u.user_id');
    const { rows } = await req.auth.tenantPool.query(
      `SELECT u.user_id, u.user_name, u.email, r.role_name
         FROM users u JOIN roles r ON r.role_id=u.role_id
        WHERE u.user_status='active' AND COALESCE(r.is_client_admin,false)=false
          AND ${visibility.clause}
        ORDER BY u.user_name`, visibility.params
    );
    return send(res, rows);
  } catch (error) { next(error); }
});
router.get('/customers', ...feature('field_sales_customers', 'customers'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'created_by');
    const { rows } = await req.auth.tenantPool.query(
      `SELECT customer_id,customer_name,shop_name,email,address,pincode,mobile_number,latitude,longitude,is_active,created_by,created_at,updated_at
         FROM field_force_customers WHERE ${visibility.clause}
        ORDER BY created_at DESC LIMIT 1000`, visibility.params);
    return send(res, rows);
  } catch (error) { next(error); }
});
router.post('/customers', ...feature('field_sales_customers', 'customers', 'create'), validate(customerSchema), async (req, res, next) => {
  try {
    const { customerName, shopName, email, address, pincode, mobileNumber, latitude, longitude } = req.body;
    const { rows } = await req.auth.tenantPool.query(
      `INSERT INTO field_force_customers(customer_name,shop_name,email,address,pincode,mobile_number,latitude,longitude,created_by,updated_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9) RETURNING *`,
      [customerName, shopName, email, address, pincode, mobileNumber, latitude ?? null, longitude ?? null, req.auth.userId]);
    return send(res, rows[0], 201);
  } catch (error) { next(error); }
});
router.put('/customers/:id', ...feature('field_sales_customers', 'customers', 'edit'), validate(customerSchema), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'created_by', 2);
    const firstValue = 2 + visibility.params.length;
    const values = [req.params.id, ...visibility.params, req.body.customerName, req.body.shopName, req.body.email, req.body.address, req.body.pincode, req.body.mobileNumber, req.body.latitude ?? null, req.body.longitude ?? null, req.auth.userId];
    const { rows } = await req.auth.tenantPool.query(
      `UPDATE field_force_customers SET customer_name=$${firstValue},shop_name=$${firstValue + 1},email=$${firstValue + 2},
         address=$${firstValue + 3},pincode=$${firstValue + 4},mobile_number=$${firstValue + 5},latitude=$${firstValue + 6},longitude=$${firstValue + 7},updated_by=$${firstValue + 8},updated_at=NOW()
        WHERE customer_id=$1 AND (${visibility.clause}) RETURNING *`, values);
    if (!rows.length) return fail(404, 'FIELD_CUSTOMER_NOT_FOUND', 'Customer not found or outside your access scope.');
    return send(res, rows[0]);
  } catch (error) { next(error); }
});
router.patch('/customers/:id/status', ...feature('field_sales_customers', 'customers', 'edit'), validate(customerStatusSchema), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'created_by', 2);
    const statusIndex = 2 + visibility.params.length;
    const { rows } = await req.auth.tenantPool.query(
      `UPDATE field_force_customers SET is_active=$${statusIndex},updated_by=$${statusIndex + 1},updated_at=NOW()
        WHERE customer_id=$1 AND (${visibility.clause}) RETURNING *`,
      [req.params.id, ...visibility.params, req.body.isActive, req.auth.userId]);
    if (!rows.length) return fail(404, 'FIELD_CUSTOMER_NOT_FOUND', 'Customer not found or outside your access scope.');
    return send(res, rows[0]);
  } catch (error) { next(error); }
});
router.delete('/customers/:id', ...feature('field_sales_customers', 'customers', 'delete'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'created_by', 2);
    const { rows } = await req.auth.tenantPool.query(
      `DELETE FROM field_force_customers WHERE customer_id=$1 AND (${visibility.clause}) RETURNING customer_id`,
      [req.params.id, ...visibility.params]);
    if (!rows.length) return fail(404, 'FIELD_CUSTOMER_NOT_FOUND', 'Customer not found or outside your access scope.');
    return send(res, { deleted: true, customerId: rows[0].customer_id });
  } catch (error) { next(error); }
});
router.get('/teams', ...feature('field_sales_team', 'field-team'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'member_scope.user_id');
    const { rows } = await req.auth.tenantPool.query(
      `SELECT t.team_id, t.name, t.description, t.lead_user_id, t.created_at, t.updated_at,
         COALESCE(json_agg(json_build_object('user_id',u.user_id,'user_name',u.user_name,'email',u.email,'role_name',r.role_name,'is_lead',u.user_id=t.lead_user_id))
           FILTER (WHERE u.user_id IS NOT NULL), '[]'::json) AS members
       FROM field_force_teams t
       LEFT JOIN field_force_team_members tm ON tm.team_id=t.team_id
       LEFT JOIN users u ON u.user_id=tm.user_id
       LEFT JOIN roles r ON r.role_id=u.role_id
       WHERE ${isAdmin(req) ? 'TRUE' : `EXISTS (SELECT 1 FROM field_force_team_members member_scope WHERE member_scope.team_id=t.team_id AND ${visibility.clause})`}
       GROUP BY t.team_id ORDER BY t.name`, visibility.params
    );
    return send(res, rows);
  } catch (error) { next(error); }
});
router.post('/teams', ...feature('field_sales_team', 'field-team', 'create'), validate(teamSchema), async (req, res, next) => {
  try {
    const db = req.auth.tenantPool;
    if (req.body.userIds.some((userId) => userId !== req.auth.userId) || (req.body.leadUserId && req.body.leadUserId !== req.auth.userId)) return fail(403, 'SELF_ASSIGNMENT_ONLY', 'Field teams can only include the currently signed-in user.');
    const self = await db.query("SELECT user_id FROM users WHERE user_id=$1 AND user_status='active'", [req.auth.userId]);
    if (!self.rowCount) return fail(400, 'INVALID_TEAM_MEMBERS', 'The current user is not active.');
    const userIds = [req.auth.userId];
    const team = await inTransaction(db, async (client) => {
      const created = await client.query('INSERT INTO field_force_teams(name,description,lead_user_id,created_by) VALUES($1,$2,$3,$4) RETURNING *', [req.body.name, req.body.description || null, req.body.leadUserId ? req.auth.userId : null, req.auth.userId]);
      for (const userId of userIds) await client.query('INSERT INTO field_force_team_members(team_id,user_id,assigned_by) VALUES($1,$2,$3)', [created.rows[0].team_id, userId, req.auth.userId]);
      return created.rows[0];
    });
    return send(res, team, 201);
  } catch (error) { next(error); }
});
router.put('/teams/:id', ...feature('field_sales_team', 'field-team', 'edit'), validate(teamSchema), async (req, res, next) => {
  try {
    const db = req.auth.tenantPool;
    if (!await canManageTeam(req, req.params.id)) return fail(404, 'FIELD_TEAM_NOT_FOUND', 'Team not found.');
    if (req.body.userIds.some((userId) => userId !== req.auth.userId) || (req.body.leadUserId && req.body.leadUserId !== req.auth.userId)) return fail(403, 'SELF_ASSIGNMENT_ONLY', 'Field teams can only include the currently signed-in user.');
    const self = await db.query("SELECT user_id FROM users WHERE user_id=$1 AND user_status='active'", [req.auth.userId]);
    if (!self.rowCount) return fail(400, 'INVALID_TEAM_MEMBERS', 'The current user is not active.');
    const userIds = [req.auth.userId];
    const result = await inTransaction(db, async (client) => {
      const updated = await client.query('UPDATE field_force_teams SET name=$2,description=$3,lead_user_id=$4,updated_at=NOW() WHERE team_id=$1 RETURNING *', [req.params.id, req.body.name, req.body.description || null, req.body.leadUserId ? req.auth.userId : null]);
      if (!updated.rowCount) return null;
      await client.query('DELETE FROM field_force_team_members WHERE team_id=$1', [req.params.id]);
      for (const userId of userIds) await client.query('INSERT INTO field_force_team_members(team_id,user_id,assigned_by) VALUES($1,$2,$3)', [req.params.id, userId, req.auth.userId]);
      return updated.rows[0];
    });
    if (!result) return fail(404, 'FIELD_TEAM_NOT_FOUND', 'Team not found.');
    return send(res, result);
  } catch (error) { next(error); }
});
router.delete('/teams/:id', ...feature('field_sales_team', 'field-team', 'delete'), async (req, res, next) => {
  try {
    if (!await canManageTeam(req, req.params.id)) return fail(404, 'FIELD_TEAM_NOT_FOUND', 'Team not found.');
    const result = await req.auth.tenantPool.query('DELETE FROM field_force_teams WHERE team_id=$1 RETURNING team_id', [req.params.id]);
    if (!result.rowCount) return fail(404, 'FIELD_TEAM_NOT_FOUND', 'Team not found.');
    return send(res, { deleted: true });
  } catch (error) { next(error); }
});

// GPS: the browser submits periodic, consent-based location samples.
router.get('/locations', ...feature('field_sales_gps', 'gps-location-tracking'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'l.user_id');
    const { rows } = await req.auth.tenantPool.query(
      `SELECT DISTINCT ON (l.user_id) l.location_id,l.user_id,u.user_name,l.latitude,l.longitude,l.recorded_at,
         COALESCE((SELECT string_agg(t.name, ', ' ORDER BY t.name)
                     FROM field_force_team_members tm
                     JOIN field_force_teams t ON t.team_id=tm.team_id
                    WHERE tm.user_id=l.user_id), 'Unassigned') AS team_names
         FROM field_force_locations l JOIN users u ON u.user_id=l.user_id
         WHERE ${visibility.clause} ORDER BY l.user_id,l.recorded_at DESC`, visibility.params);
    const locations = await Promise.all(rows.map(async (row) => ({
      ...row,
      location_name: await reverseGeocode(row.latitude, row.longitude),
    })));
    return send(res, locations);
  } catch (error) { next(error); }
});
router.post('/locations', ...feature('field_sales_gps', 'gps-location-tracking', 'create'), validate(locationSchema), async (req, res, next) => {
  try {
    const { rows } = await req.auth.tenantPool.query(
      'INSERT INTO field_force_locations(user_id,latitude,longitude,accuracy_m) VALUES($1,$2,$3,$4) RETURNING location_id,user_id,latitude,longitude,accuracy_m,recorded_at',
      [req.auth.userId, req.body.latitude, req.body.longitude, req.body.accuracyM ?? null]);
    return send(res, rows[0], 201);
  } catch (error) { next(error); }
});

// Visits and check-ins
router.get('/visits/customers', ...feature('field_sales_visits', 'visits-check-in'), async (req, res, next) => {
  try {
    const { rows } = await req.auth.tenantPool.query(
      `SELECT customer_id,customer_name,shop_name,address,pincode,mobile_number,latitude,longitude
         FROM field_force_customers WHERE is_active=TRUE
        ORDER BY shop_name,customer_name LIMIT 2000`);
    return send(res, rows);
  } catch (error) { next(error); }
});
router.get('/visits', ...feature('field_sales_visits', 'visits-check-in'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'v.user_id');
    const { rows } = await req.auth.tenantPool.query(
      `SELECT v.*,u.user_name,c.latitude AS customer_latitude,c.longitude AS customer_longitude,latest.latitude AS latest_latitude,latest.longitude AS latest_longitude,latest.recorded_at AS latest_location_at
         FROM field_force_visits v JOIN users u ON u.user_id=v.user_id
         LEFT JOIN field_force_customers c ON c.customer_id=v.customer_id
         LEFT JOIN LATERAL (SELECT latitude,longitude,recorded_at FROM field_force_visit_locations WHERE visit_id=v.visit_id ORDER BY recorded_at DESC LIMIT 1) latest ON TRUE
        WHERE ${visibility.clause} ORDER BY v.planned_date DESC,v.visit_order,v.created_at DESC LIMIT 500`, visibility.params);
    return send(res, rows);
  } catch (error) { next(error); }
});
router.get('/visits/assignees', ...feature('field_sales_visits', 'visits-check-in', 'create'), async (req, res, next) => {
  try {
    const scope = isAdmin(req) ? 'all' : (req.permission?.scope || 'own');
    const visibility = recordVisibility(req, 'u.user_id', 1);
    const { rows } = await req.auth.tenantPool.query(
      `SELECT u.user_id,u.user_name,r.role_name
         FROM users u JOIN roles r ON r.role_id=u.role_id
        WHERE u.user_status='active' AND COALESCE(r.is_client_admin,false)=false
          AND ${visibility.clause}
        ORDER BY r.hierarchy_level,u.user_name`, visibility.params);
    return send(res, { canAssign: scope !== 'own', users: rows });
  } catch (error) { next(error); }
});
router.post('/visits', ...feature('field_sales_visits', 'visits-check-in', 'create'), validate(visitSchema), async (req, res, next) => {
  try {
    if (req.body.assignedTo && req.body.assignedTo !== req.auth.userId) return fail(403, 'SELF_ASSIGNMENT_ONLY', 'Visits can only be assigned to the currently signed-in user.');
    const assignedTo = req.auth.userId;
    const plannedDate = req.body.plannedDate || new Date().toISOString().slice(0, 10);
    const customerIds = req.body.customerIds || (req.body.customerId ? [req.body.customerId] : []);
    const selectedCustomers = customerIds.length ? await req.auth.tenantPool.query(
      'SELECT customer_id,customer_name,shop_name,address FROM field_force_customers WHERE customer_id=ANY($1::uuid[]) AND is_active=TRUE ORDER BY shop_name,customer_name',
      [customerIds]) : null;
    if (selectedCustomers && selectedCustomers.rowCount !== new Set(customerIds).size) return fail(400, 'INVALID_VISIT_CUSTOMER', 'Choose active customers from the customer list.');
    const records = await inTransaction(req.auth.tenantPool, async (client) => {
      let nextOrder = req.body.visitOrder || Number((await client.query(
        'SELECT COALESCE(MAX(visit_order),0)+1 AS next_order FROM field_force_visits WHERE user_id=$1 AND planned_date=$2::date',
        [assignedTo, plannedDate])).rows[0].next_order);
      const customers = selectedCustomers?.rows || [{ customer_id: null, customer_name: req.body.customerName, shop_name: null, address: req.body.customerAddress || null }];
      const inserted = [];
      for (const customer of customers) {
        const { rows } = await client.query(
          `INSERT INTO field_force_visits(user_id,customer_id,customer_name,customer_address,notes,planned_date,visit_order)
           VALUES($1,$2,$3,$4,$5,$6::date,$7) RETURNING *`,
          [assignedTo, customer.customer_id, customer.shop_name || customer.customer_name, customer.address, req.body.notes || null, plannedDate, nextOrder++]);
        inserted.push(rows[0]);
      }
      return inserted;
    });
    return send(res, records.length === 1 ? records[0] : records, 201);
  } catch (error) { next(error); }
});
router.put('/visits/:id', ...feature('field_sales_visits', 'visits-check-in', 'edit'), validate(visitSchema), async (req, res, next) => {
  try {
    if (req.body.assignedTo && req.body.assignedTo !== req.auth.userId) return fail(403, 'SELF_ASSIGNMENT_ONLY', 'Visits can only be assigned to the currently signed-in user.');
    const assignedTo = req.auth.userId;
    let customerName = req.body.customerName;
    let customerAddress = req.body.customerAddress || null;
    if (req.body.customerId) {
      const customerResult = await req.auth.tenantPool.query(
        'SELECT customer_name,shop_name,address FROM field_force_customers WHERE customer_id=$1 AND is_active=TRUE',
        [req.body.customerId]);
      if (!customerResult.rowCount) return fail(400, 'INVALID_VISIT_CUSTOMER', 'Choose an active customer from the customer list.');
      customerName = customerResult.rows[0].shop_name || customerResult.rows[0].customer_name;
      customerAddress = customerResult.rows[0].address;
    }
    const visibility = recordVisibility(req, 'user_id', 2);
    const customerIndex = 2 + visibility.params.length;
    const { rows } = await req.auth.tenantPool.query(
      `UPDATE field_force_visits SET user_id=$${customerIndex},customer_id=$${customerIndex + 1},customer_name=$${customerIndex + 2},customer_address=$${customerIndex + 3},notes=$${customerIndex + 4},planned_date=$${customerIndex + 5}::date,updated_at=NOW()
        WHERE visit_id=$1 AND (${visibility.clause}) AND ($${customerIndex + 6}::boolean OR status IN ('planned','cancelled')) RETURNING *`,
      [req.params.id, ...visibility.params, assignedTo, req.body.customerId || null, customerName, customerAddress, req.body.notes || null, req.body.plannedDate || new Date().toISOString().slice(0, 10), isAdmin(req)]);
    if (!rows.length) return fail(404, 'FIELD_VISIT_NOT_FOUND', 'Only an admin can edit a visit after it has started or completed.');
    return send(res, rows[0]);
  } catch (error) { next(error); }
});
router.patch('/visits/:id/status', ...feature('field_sales_visits', 'visits-check-in', 'edit'), async (req, res, next) => {
  try {
    const desiredActive = req.body?.isActive === true;
    const visibility = recordVisibility(req, 'user_id', 2);
    const activeIndex = 2 + visibility.params.length;
    const { rows } = await req.auth.tenantPool.query(
      `UPDATE field_force_visits SET is_active=$${activeIndex},
          status=CASE WHEN $${activeIndex}=TRUE AND status='cancelled' THEN 'planned' ELSE status END,
          updated_at=NOW()
        WHERE visit_id=$1 AND (${visibility.clause})
          AND ($${activeIndex + 1}::boolean OR status IN ('planned','cancelled'))
        RETURNING *`,
      [req.params.id, ...visibility.params, desiredActive, isAdmin(req)]);
    if (!rows.length) return fail(409, 'FIELD_VISIT_STATUS_CHANGE_DENIED', 'Only an admin can change active status after a visit has started or completed.');
    return send(res, rows[0]);
  } catch (error) { next(error); }
});
router.post('/visits/:id/check-in', ...feature('field_sales_visits', 'visits-check-in', 'edit'), validate(locationSchema), async (req, res, next) => {
  try {
    const { rows } = await req.auth.tenantPool.query(
      `WITH updated AS (
         UPDATE field_force_visits SET status='in_progress',check_in_at=NOW(),check_in_latitude=$3,check_in_longitude=$4,check_in_accuracy_m=$5,updated_at=NOW()
          WHERE visit_id=$1 AND user_id=$2 AND status='planned' AND is_active=TRUE RETURNING *
       ), sample AS (
         INSERT INTO field_force_visit_locations(visit_id,user_id,latitude,longitude,accuracy_m)
         SELECT visit_id,user_id,$3,$4,$5 FROM updated RETURNING visit_id
       ) SELECT * FROM updated`,
      [req.params.id, req.auth.userId, req.body.latitude, req.body.longitude, req.body.accuracyM ?? null]);
    if (!rows.length) return fail(404, 'FIELD_VISIT_NOT_FOUND', 'Visit not found or not in planned status.');
    return send(res, rows[0]);
  } catch (error) { next(error); }
});
router.post('/visits/:id/location', ...feature('field_sales_visits', 'visits-check-in', 'edit'), validate(locationSchema), async (req, res, next) => {
  try {
    const { rows } = await req.auth.tenantPool.query(
      `INSERT INTO field_force_visit_locations(visit_id,user_id,latitude,longitude,accuracy_m)
       SELECT visit_id,user_id,$3,$4,$5 FROM field_force_visits
        WHERE visit_id=$1 AND user_id=$2 AND status='in_progress'
       RETURNING visit_id,latitude,longitude,accuracy_m,recorded_at`,
      [req.params.id, req.auth.userId, req.body.latitude, req.body.longitude, req.body.accuracyM ?? null]);
    if (!rows.length) {
      const visit = await req.auth.tenantPool.query(
        `SELECT status FROM field_force_visits WHERE visit_id=$1 AND user_id=$2`,
        [req.params.id, req.auth.userId]);
      if (visit.rows[0]?.status === 'completed') return send(res, { ignored: true, reason: 'visit_completed' });
      return fail(404, 'FIELD_VISIT_NOT_FOUND', 'Active visit not found for this user.');
    }
    return send(res, rows[0], 201);
  } catch (error) { next(error); }
});
router.patch('/visits/:id', ...feature('field_sales_visits', 'visits-check-in', 'edit'), validate(outcomeSchema), async (req, res, next) => {
  try {
    const { rows } = await req.auth.tenantPool.query(
      `UPDATE field_force_visits SET outcome=$3,notes=COALESCE($4,notes),contact_name=$5,follow_up_date=$6::date,status='completed',check_out_at=NOW(),
       check_out_latitude=$7,check_out_longitude=$8,check_out_accuracy_m=$9,updated_at=NOW()
       WHERE visit_id=$1 AND user_id=$2 AND status='in_progress' RETURNING *`,
      [req.params.id, req.auth.userId, req.body.outcome || null, req.body.notes || null, req.body.contactName || null, req.body.followUpDate || null, req.body.latitude ?? null, req.body.longitude ?? null, req.body.accuracyM ?? null]);
    if (!rows.length) {
      const completed = await req.auth.tenantPool.query(
        `SELECT * FROM field_force_visits WHERE visit_id=$1 AND user_id=$2 AND status='completed'`,
        [req.params.id, req.auth.userId]);
      if (completed.rowCount) return send(res, completed.rows[0]);
      return fail(404, 'FIELD_VISIT_NOT_FOUND', 'Active visit not found for this user.');
    }
    return send(res, rows[0]);
  } catch (error) { next(error); }
});

// Attendance is recorded against the current user's GPS coordinates.
router.get('/attendance', ...feature('field_sales_attendance', 'field-attendance'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'a.user_id');
    const { rows } = await req.auth.tenantPool.query(
      `SELECT a.*,u.user_name FROM field_force_attendance a JOIN users u ON u.user_id=a.user_id
       WHERE ${visibility.clause} ORDER BY a.attendance_date DESC,a.check_in_at DESC LIMIT 500`, visibility.params);
    return send(res, rows);
  } catch (error) { next(error); }
});
router.post('/attendance/check-in', ...feature('field_sales_attendance', 'field-attendance', 'create'), validate(locationSchema), async (req, res, next) => {
  try {
    const checkInLocationName = await reverseGeocode(req.body.latitude, req.body.longitude);
    const { rows } = await req.auth.tenantPool.query(
      `INSERT INTO field_force_attendance(user_id,check_in_latitude,check_in_longitude,check_in_location_name)
       VALUES($1,$2,$3,$4) ON CONFLICT(user_id,attendance_date) DO NOTHING RETURNING *`,
      [req.auth.userId, req.body.latitude, req.body.longitude, checkInLocationName]);
    if (!rows.length) return fail(409, 'ATTENDANCE_ALREADY_STARTED', 'You already checked in today.');
    return send(res, rows[0], 201);
  } catch (error) { next(error); }
});
router.post('/attendance/check-out', ...feature('field_sales_attendance', 'field-attendance', 'edit'), validate(locationSchema), async (req, res, next) => {
  try {
    const checkOutLocationName = await reverseGeocode(req.body.latitude, req.body.longitude);
    const { rows } = await req.auth.tenantPool.query(
      `UPDATE field_force_attendance SET check_out_at=NOW(),check_out_latitude=$2,check_out_longitude=$3,check_out_location_name=$4
       WHERE user_id=$1 AND attendance_date=CURRENT_DATE AND check_out_at IS NULL RETURNING *`,
      [req.auth.userId, req.body.latitude, req.body.longitude, checkOutLocationName]);
    if (!rows.length) return fail(409, 'ATTENDANCE_NOT_OPEN', 'Check in before checking out.');
    return send(res, rows[0]);
  } catch (error) { next(error); }
});

// Expense claims; Client Admins review claims.
router.get('/expenses/assignees', ...feature('field_sales_expenses', 'expense-management', 'create'), async (req, res, next) => {
  try {
    const scope = isAdmin(req) ? 'all' : (req.permission?.scope || 'own');
    const visibility = recordVisibility(req, 'u.user_id', 1);
    const { rows } = await req.auth.tenantPool.query(
      `SELECT u.user_id,u.user_name,r.role_name
         FROM users u JOIN roles r ON r.role_id=u.role_id
        WHERE u.user_status='active' AND COALESCE(r.is_client_admin,false)=false
          AND ${visibility.clause}
        ORDER BY u.user_name`, visibility.params);
    return send(res, { canAssign: scope !== 'own', users: rows });
  } catch (error) { next(error); }
});
router.get('/expenses', ...feature('field_sales_expenses', 'expense-management'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'e.user_id');
    const { rows } = await req.auth.tenantPool.query(
      `SELECT e.*,u.user_name FROM field_force_expenses e JOIN users u ON u.user_id=e.user_id
       WHERE ${visibility.clause} ORDER BY e.expense_date DESC,e.created_at DESC LIMIT 500`, visibility.params);
    return send(res, rows);
  } catch (error) { next(error); }
});
router.post('/expenses', ...feature('field_sales_expenses', 'expense-management', 'create'), validate(expenseSchema), async (req, res, next) => {
  try {
    if (req.body.assignedTo && req.body.assignedTo !== req.auth.userId) return fail(403, 'SELF_ASSIGNMENT_ONLY', 'Expenses can only be assigned to the currently signed-in user.');
    const assignedTo = req.auth.userId;
    const { rows } = await req.auth.tenantPool.query(
      `INSERT INTO field_force_expenses(user_id,expense_date,category,amount,notes,receipt_url)
       VALUES($1,$2::date,$3,$4,$5,$6) RETURNING *`,
      [assignedTo, req.body.expenseDate, req.body.category, req.body.amount, req.body.notes || null, req.body.receiptUrl || null]);
    return send(res, rows[0], 201);
  } catch (error) { next(error); }
});
router.put('/expenses/:id', ...feature('field_sales_expenses', 'expense-management', 'edit'), validate(expenseSchema), async (req, res, next) => {
  try {
    if (req.body.assignedTo && req.body.assignedTo !== req.auth.userId) return fail(403, 'SELF_ASSIGNMENT_ONLY', 'Expenses can only be assigned to the currently signed-in user.');
    const assignedTo = req.auth.userId;
    const visibility = recordVisibility(req, 'user_id', 2);
    const fieldIndex = 2 + visibility.params.length;
    const { rows } = await req.auth.tenantPool.query(
      `UPDATE field_force_expenses SET user_id=$${fieldIndex},expense_date=$${fieldIndex + 1}::date,category=$${fieldIndex + 2},amount=$${fieldIndex + 3},notes=$${fieldIndex + 4},receipt_url=$${fieldIndex + 5},status='pending',reviewed_by=NULL,reviewed_at=NULL,review_note=NULL,updated_at=NOW()
        WHERE expense_id=$1 AND ${visibility.clause} RETURNING *`,
      [req.params.id, ...visibility.params, assignedTo, req.body.expenseDate, req.body.category, req.body.amount, req.body.notes || null, req.body.receiptUrl || null]);
    if (!rows.length) return fail(404, 'EXPENSE_NOT_FOUND', 'Expense not found or outside your access scope.');
    return send(res, rows[0]);
  } catch (error) { next(error); }
});
router.delete('/expenses/:id', ...feature('field_sales_expenses', 'expense-management', 'delete'), async (req, res, next) => {
  try {
    const visibility = recordVisibility(req, 'user_id', 2);
    const { rows } = await req.auth.tenantPool.query(
      `DELETE FROM field_force_expenses WHERE expense_id=$1 AND ${visibility.clause} RETURNING expense_id`,
      [req.params.id, ...visibility.params]);
    if (!rows.length) return fail(404, 'EXPENSE_NOT_FOUND', 'Expense not found or outside your access scope.');
    return send(res, { deleted: true });
  } catch (error) { next(error); }
});
router.patch('/expenses/:id/review', ...feature('field_sales_expenses', 'expense-management', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({ status: z.enum(['approved','rejected']), reviewNote: z.string().trim().max(2000).optional().nullable() }).parse(req.body);
    const visibility = recordVisibility(req, 'e.user_id', 5);
    const { rows } = await req.auth.tenantPool.query(
      `UPDATE field_force_expenses SET status=$2,review_note=$3,reviewed_by=$4,reviewed_at=NOW(),updated_at=NOW()
       WHERE expense_id=$1 AND status='pending' AND ${visibility.clause} RETURNING *`,
      [req.params.id, body.status, body.reviewNote || null, req.auth.userId, ...visibility.params]);
    if (!rows.length) return fail(404, 'PENDING_EXPENSE_NOT_FOUND', 'Pending expense not found.');
    return send(res, rows[0]);
  } catch (error) { next(error); }
});

// Reports and workspace settings
router.get('/reports', ...feature('field_sales_reports', 'field-reports'), async (req, res, next) => {
  try {
    const { startDate, endDate } = reportRangeSchema.parse(req.query);
    const visitsVisibility = recordVisibility(req, 'user_id');
    const attendanceVisibility = recordVisibility(req, 'user_id');
    const expenseVisibility = recordVisibility(req, 'user_id');
    const rangeClause = (column, visibility) => startDate
      ? ` AND ${column}>$${visibility.params.length + 1}::date AND ${column}<$${visibility.params.length + 2}::date`
      : '';
    const rangeParams = (visibility) => startDate
      ? [...visibility.params, startDate, endDate]
      : visibility.params;
    const [visits, attendance, expenses] = await Promise.all([
      req.auth.tenantPool.query(`SELECT count(*)::int AS total,count(*) FILTER(WHERE status='completed')::int AS completed FROM field_force_visits WHERE ${visitsVisibility.clause}${rangeClause('planned_date', visitsVisibility)}`, rangeParams(visitsVisibility)),
      req.auth.tenantPool.query(`SELECT count(*)::int AS days,count(DISTINCT user_id)::int AS people FROM field_force_attendance WHERE ${attendanceVisibility.clause}${rangeClause('attendance_date', attendanceVisibility)}`, rangeParams(attendanceVisibility)),
      req.auth.tenantPool.query(`SELECT count(*)::int AS claims,COALESCE(sum(amount),0)::numeric(12,2) AS amount,count(*) FILTER(WHERE status='pending')::int AS pending FROM field_force_expenses WHERE ${expenseVisibility.clause}${rangeClause('expense_date', expenseVisibility)}`, rangeParams(expenseVisibility)),
    ]);
    return send(res, { period: startDate ? { startDate, endDate } : null, visits: visits.rows[0], attendance: attendance.rows[0], expenses: expenses.rows[0] });
  } catch (error) { next(error); }
});
router.get('/reports/activity', ...feature('field_sales_reports', 'field-reports'), async (req, res, next) => {
  try {
    const { startDate, endDate } = reportRangeSchema.parse(req.query);
    return send(res, await getFieldActivity(req, startDate ? { startDate, endDate } : null));
  }
  catch (error) { next(error); }
});
router.get('/settings/effective', ...feature('field_sales_gps', 'gps-location-tracking'), async (req, res, next) => {
  try {
    const { rows } = await req.auth.tenantPool.query("SELECT setting_value FROM field_force_settings WHERE setting_key='general'");
    return send(res, rows[0]?.setting_value || { locationCaptureIntervalSeconds: 30 });
  } catch (error) { next(error); }
});
router.get('/settings', ...feature('field_sales_settings', 'field-force-settings'), async (req, res, next) => {
  try {
    const { rows } = await req.auth.tenantPool.query('SELECT setting_key,setting_value FROM field_force_settings ORDER BY setting_key');
    return send(res, Object.fromEntries(rows.map((row) => [row.setting_key, row.setting_value])));
  } catch (error) { next(error); }
});
router.put('/settings', ...feature('field_sales_settings', 'field-force-settings', 'edit'), validate(settingsSchema), async (req, res, next) => {
  try {
    const db = req.auth.tenantPool;
    await db.query(`INSERT INTO field_force_settings(setting_key,setting_value,updated_by,updated_at)
      VALUES('general',$1::jsonb,$2,NOW()) ON CONFLICT(setting_key) DO UPDATE SET setting_value=field_force_settings.setting_value || EXCLUDED.setting_value,updated_by=EXCLUDED.updated_by,updated_at=NOW()`, [JSON.stringify({ locationCaptureIntervalSeconds: req.body.locationCaptureIntervalSeconds, geofenceRadiusMeters: req.body.geofenceRadiusMeters, requireVisitCheckInLocation: req.body.requireVisitCheckInLocation }), req.auth.userId]);
    await db.query(`INSERT INTO field_force_settings(setting_key,setting_value,updated_by,updated_at)
      VALUES('expense_categories',$1::jsonb,$2,NOW()) ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_by=EXCLUDED.updated_by,updated_at=NOW()`, [JSON.stringify(req.body.expenseCategories), req.auth.userId]);
    const { rows } = await db.query('SELECT setting_key,setting_value FROM field_force_settings ORDER BY setting_key');
    return send(res, Object.fromEntries(rows.map((row) => [row.setting_key, row.setting_value])));
  } catch (error) { next(error); }
});

module.exports = router;
