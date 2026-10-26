/**
 * backend/src/modules/platform/business-hours/businessHours.repository.js
 */

const masterDb = require('../../../infrastructure/masterDb');

const COLUMNS = `bh.business_hours_id, bh.name, bh.timezone, bh.is_24x7, bh.schedule, bh.holidays,
  bh.is_default, bh.is_active, bh.created_at, bh.updated_at`;

async function list(db = masterDb) {
  const res = await db.query(
    `SELECT ${COLUMNS},
            (SELECT count(*)::int FROM platform_departments d WHERE d.business_hours_id = bh.business_hours_id) AS department_count
     FROM platform_business_hours bh
     ORDER BY bh.is_default DESC, bh.is_24x7 DESC, LOWER(bh.name)`
  );
  return res.rows;
}

async function findById(id, db = masterDb) {
  const res = await db.query(
    `SELECT ${COLUMNS},
            (SELECT count(*)::int FROM platform_departments d WHERE d.business_hours_id = bh.business_hours_id) AS department_count
     FROM platform_business_hours bh WHERE bh.business_hours_id = $1`,
    [id]
  );
  return res.rows[0] || null;
}

async function insert(data, db = masterDb) {
  const res = await db.query(
    `INSERT INTO platform_business_hours (name, timezone, is_24x7, schedule, holidays, is_active)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6, true))
     RETURNING business_hours_id`,
    [data.name, data.timezone, data.is_24x7, JSON.stringify(data.is_24x7 ? [] : data.schedule), JSON.stringify(data.is_24x7 ? [] : data.holidays), data.is_active ?? null]
  );
  return res.rows[0].business_hours_id;
}

async function update(id, data, db = masterDb) {
  await db.query(
    `UPDATE platform_business_hours
     SET name = $2, timezone = $3, is_24x7 = $4, schedule = $5, holidays = $6, is_active = COALESCE($7, is_active)
     WHERE business_hours_id = $1`,
    [id, data.name, data.timezone, data.is_24x7, JSON.stringify(data.is_24x7 ? [] : data.schedule), JSON.stringify(data.is_24x7 ? [] : data.holidays), data.is_active ?? null]
  );
}

async function setDefault(id, db) {
  await db.query('UPDATE platform_business_hours SET is_default = false WHERE is_default = true AND business_hours_id <> $1', [id]);
  await db.query('UPDATE platform_business_hours SET is_default = true WHERE business_hours_id = $1', [id]);
}

async function remove(id, db = masterDb) {
  await db.query('DELETE FROM platform_business_hours WHERE business_hours_id = $1', [id]);
}

module.exports = { list, findById, insert, update, setDefault, remove };
