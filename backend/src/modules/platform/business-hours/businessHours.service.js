/**
 * backend/src/modules/platform/business-hours/businessHours.service.js
 *
 * Support-hours calendars. A department's calendar decides when its SLA clock
 * runs; shifts keep deciding who is on duty. Editing a calendar affects new
 * SLA deadlines only — open tickets keep the calendar snapshot they started with.
 */

const masterDb = require('../../../infrastructure/masterDb');
const ApiError = require('../../../common/errors/ApiError');
const { audit } = require('../../../common/services/audit.service');
const repository = require('./businessHours.repository');
const slaCalendar = require('../sla/slaCalendar');
const { invalidateDefaultSupportHoursCache } = require('../shifts/shifts.service');

const withDescription = (row) => row && { ...row, description: slaCalendar.describeCalendar(slaCalendar.snapshotOf(row)) };

async function listBusinessHours() {
  return (await repository.list()).map(withDescription);
}

async function getOrThrow(id, db) {
  const row = await repository.findById(id, db);
  if (!row) throw ApiError.notFound('Support hours not found.', 'BUSINESS_HOURS_NOT_FOUND');
  return row;
}

function mapUniqueViolation(err) {
  if (err.code === '23505') return ApiError.conflict('A calendar with this name already exists.', 'BUSINESS_HOURS_NAME_EXISTS');
  return err;
}

async function createBusinessHours(auth, data) {
  try {
    const id = await repository.insert(data);
    const row = await repository.findById(id);
    await audit({ auth }, 'BUSINESS_HOURS_CREATED', 'SHIFT_MANAGEMENT', 'BUSINESS_HOURS', id, { name: row.name, is_24x7: row.is_24x7 });
    return withDescription(row);
  } catch (err) {
    throw mapUniqueViolation(err);
  }
}

async function updateBusinessHours(auth, id, data) {
  const existing = await getOrThrow(id);
  if (data.is_active === false && existing.is_default) {
    throw ApiError.conflict('The default calendar cannot be deactivated. Make another calendar the default first.', 'BUSINESS_HOURS_IS_DEFAULT');
  }
  if (data.is_active === false && existing.department_count > 0) {
    throw ApiError.conflict(
      `This calendar is used by ${existing.department_count} department(s). Move them to another calendar first.`,
      'BUSINESS_HOURS_IN_USE'
    );
  }
  try {
    await repository.update(id, data);
  } catch (err) {
    throw mapUniqueViolation(err);
  }
  invalidateDefaultSupportHoursCache();
  const row = await repository.findById(id);
  await audit({ auth }, 'BUSINESS_HOURS_UPDATED', 'SHIFT_MANAGEMENT', 'BUSINESS_HOURS', id, {
    name: row.name,
    before: slaCalendar.describeCalendar(slaCalendar.snapshotOf(existing)),
    after: slaCalendar.describeCalendar(slaCalendar.snapshotOf(row)),
  });
  return withDescription(row);
}

async function makeDefault(auth, id) {
  const existing = await getOrThrow(id);
  if (!existing.is_active) throw ApiError.badRequest('Activate the calendar before making it the default.', 'BUSINESS_HOURS_INACTIVE');
  await masterDb.withTransaction((client) => repository.setDefault(id, client));
  invalidateDefaultSupportHoursCache();
  await audit({ auth }, 'BUSINESS_HOURS_DEFAULT_CHANGED', 'SHIFT_MANAGEMENT', 'BUSINESS_HOURS', id, { name: existing.name });
  return withDescription(await repository.findById(id));
}

async function deleteBusinessHours(auth, id) {
  const existing = await getOrThrow(id);
  if (existing.is_default) {
    throw ApiError.conflict('The default calendar cannot be deleted.', 'BUSINESS_HOURS_IS_DEFAULT');
  }
  if (existing.department_count > 0) {
    throw ApiError.conflict(
      `This calendar is used by ${existing.department_count} department(s). Move them to another calendar first.`,
      'BUSINESS_HOURS_IN_USE'
    );
  }
  await repository.remove(id);
  await audit({ auth }, 'BUSINESS_HOURS_DELETED', 'SHIFT_MANAGEMENT', 'BUSINESS_HOURS', id, { name: existing.name });
  return { business_hours_id: id, deleted: true };
}

module.exports = { listBusinessHours, createBusinessHours, updateBusinessHours, makeDefault, deleteBusinessHours };
