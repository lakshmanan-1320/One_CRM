/**
 * Read/write helpers on tables owned by other modules (users, patients, leads,
 * follow-ups, notifications) that the referral module needs.
 * Mobile numbers are matched on their last 10 digits so "+91 98…" and "98…"
 * find the same person.
 */

const LAST_TEN_DIGITS = (column) => `RIGHT(regexp_replace(COALESCE(${column}, ''), '\\D', '', 'g'), 10)`;

function dbFor(auth, client) {
  return client || auth.tenantPool;
}

function lastTenDigits(mobileNumber) {
  return String(mobileNumber || '').replace(/\D/g, '').slice(-10);
}

async function findActiveUserIds(auth, userIds, { client } = {}) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Set();
  const result = await dbFor(auth, client).query(
    `SELECT user_id FROM users WHERE user_id = ANY($1::uuid[]) AND user_status = 'active'`,
    [ids]
  );
  return new Set(result.rows.map((row) => row.user_id));
}

async function findActiveDoctorIds(auth, doctorIds, { client } = {}) {
  const ids = [...new Set(doctorIds.filter(Boolean))];
  if (!ids.length) return new Set();
  const result = await dbFor(auth, client).query(
    `SELECT doctor_id FROM healthcare_doctors WHERE doctor_id = ANY($1::uuid[]) AND status = 'active'`,
    [ids]
  );
  return new Set(result.rows.map((row) => row.doctor_id));
}

async function listActiveUserOptions(auth, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT user_id, user_name, email FROM users WHERE user_status = 'active' ORDER BY user_name`
  );
  return result.rows;
}

async function listActiveDoctorOptions(auth, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT doctor_id, doctor_code, doctor_name, specialty
       FROM healthcare_doctors WHERE status = 'active' ORDER BY doctor_name`
  );
  return result.rows;
}

async function listActiveReferrerOptions(auth, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT referrer_id, referrer_code, referrer_name, referrer_type, organisation_name, relationship_owner_user_id
       FROM healthcare_referrers WHERE referrer_status = 'active' ORDER BY referrer_name`
  );
  return result.rows;
}

async function findPatientById(auth, patientId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT patient_id, patient_code, patient_name, mobile_number, is_active
       FROM healthcare_patients WHERE patient_id = $1`,
    [patientId]
  );
  return result.rows[0] || null;
}

/** Only returns a patient when exactly one active patient has this number. */
async function findUniquePatientByMobile(auth, mobileNumber, { client } = {}) {
  const digits = lastTenDigits(mobileNumber);
  if (digits.length < 10) return null;
  const result = await dbFor(auth, client).query(
    `SELECT patient_id, patient_code, patient_name
       FROM healthcare_patients
      WHERE is_active AND ${LAST_TEN_DIGITS('mobile_number')} = $1
      LIMIT 2`,
    [digits]
  );
  return result.rowCount === 1 ? result.rows[0] : null;
}

async function findLeadByMobile(auth, mobileNumber, { client } = {}) {
  const digits = lastTenDigits(mobileNumber);
  if (digits.length < 10) return null;
  const result = await dbFor(auth, client).query(
    `SELECT lead_id, name
       FROM leads
      WHERE ${LAST_TEN_DIGITS('phone')} = $1
      ORDER BY created_at DESC
      LIMIT 1`,
    [digits]
  );
  return result.rows[0] || null;
}

async function findLeadSourceIdByCode(auth, sourceCode, { client } = {}) {
  const result = await dbFor(auth, client).query(
    'SELECT lead_source_id FROM lead_sources WHERE source_code = $1 LIMIT 1',
    [sourceCode]
  );
  return result.rows[0]?.lead_source_id || null;
}

async function insertFollowUp(auth, { ownerUserId, entityType, entityId, scheduledAt, channel, priority, notes }, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `INSERT INTO follow_ups (owner_user_id, entity_type, entity_id, scheduled_at, status, notes, channel, priority, is_active)
     VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7, true)
     RETURNING follow_up_id, owner_user_id, entity_type, entity_id, scheduled_at, status, notes, channel, priority`,
    [ownerUserId, entityType, entityId, scheduledAt, notes || null, channel, priority]
  );
  return result.rows[0];
}

async function listFollowUpsForEntity(auth, entityType, entityId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT follow_up.follow_up_id, follow_up.owner_user_id, owner.user_name AS owner_name,
            follow_up.scheduled_at, follow_up.status, follow_up.notes, follow_up.channel,
            follow_up.priority, follow_up.completed_at, follow_up.created_at
       FROM follow_ups follow_up
       LEFT JOIN users owner ON owner.user_id = follow_up.owner_user_id
      WHERE follow_up.entity_type = $1 AND follow_up.entity_id = $2 AND follow_up.is_active
      ORDER BY follow_up.scheduled_at DESC`,
    [entityType, entityId]
  );
  return result.rows;
}

async function findAppointmentById(auth, appointmentId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT appointment_id, appointment_code, patient_id, status
       FROM healthcare_appointments WHERE appointment_id = $1`,
    [appointmentId]
  );
  return result.rows[0] || null;
}

module.exports = {
  lastTenDigits,
  findActiveUserIds,
  findActiveDoctorIds,
  listActiveUserOptions,
  listActiveDoctorOptions,
  listActiveReferrerOptions,
  findPatientById,
  findUniquePatientByMobile,
  findLeadByMobile,
  findLeadSourceIdByCode,
  insertFollowUp,
  listFollowUpsForEntity,
  findAppointmentById,
};
