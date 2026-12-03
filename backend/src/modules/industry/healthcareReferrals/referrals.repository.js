/**
 * SQL for healthcare_referrals and healthcare_referral_status_history.
 */

const REFERRAL_COLUMNS = `
  referral.referral_id, referral.referral_code, referral.referral_source,
  referral.referrer_id, referrer.referrer_code, referrer.referrer_name, referrer.referrer_type,
  referral.eye_camp_id, camp.eye_camp_code, camp.camp_name,
  referral.camp_registration_id,
  referral.patient_name, referral.mobile_number, referral.age, referral.gender,
  referral.service_category, referral.referral_priority, referral.referral_date, referral.referral_notes,
  referral.lead_id, referral.patient_id, patient.patient_code,
  referral.appointment_id, appointment.appointment_code, appointment.starts_at AS appointment_starts_at,
  appointment.status AS appointment_status,
  referral.referral_status, referral.closed_reason, referral.closed_remarks,
  referral.contacted_at, referral.appointment_booked_at, referral.visited_at,
  referral.surgery_advised_at, referral.surgery_done_at, referral.closed_at,
  referral.assigned_to_user_id, assignee.user_name AS assigned_to_name,
  referral.outcome_shared_with_referrer, referral.outcome_shared_at,
  referral.is_active, referral.created_by, referral.created_at, referral.updated_at`;

const REFERRAL_JOINS = `
  FROM healthcare_referrals referral
  LEFT JOIN healthcare_referrers referrer ON referrer.referrer_id = referral.referrer_id
  LEFT JOIN healthcare_eye_camps camp ON camp.eye_camp_id = referral.eye_camp_id
  LEFT JOIN healthcare_patients patient ON patient.patient_id = referral.patient_id
  LEFT JOIN healthcare_appointments appointment ON appointment.appointment_id = referral.appointment_id
  LEFT JOIN users assignee ON assignee.user_id = referral.assigned_to_user_id`;

// Column that decides who can see a referral under "own"/"team" scopes.
const REFERRAL_VISIBILITY_COLUMN = 'COALESCE(referral.assigned_to_user_id, referral.created_by)';

function dbFor(auth, client) {
  return client || auth.tenantPool;
}

/**
 * visibility comes from visibleOwnerSql(req, REFERRAL_VISIBILITY_COLUMN, [], 1),
 * so its clause holds at most one "$1" placeholder. It is re-bound here.
 */
function appendVisibility(conditions, bind, visibility) {
  if (!visibility || visibility.clause === 'TRUE') return;
  const clause = visibility.params.length
    ? visibility.clause.replace('$1', bind(visibility.params[0]))
    : visibility.clause;
  conditions.push(`(${clause})`);
}

async function listReferrals(auth, filters, visibility, { client } = {}) {
  const values = [];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const conditions = [];

  if (!filters.includeInactive) conditions.push('referral.is_active');
  if (filters.referralStatus) conditions.push(`referral.referral_status = ${bind(filters.referralStatus)}`);
  if (filters.referralSource) conditions.push(`referral.referral_source = ${bind(filters.referralSource)}`);
  if (filters.serviceCategory) conditions.push(`referral.service_category = ${bind(filters.serviceCategory)}`);
  if (filters.referrerId) conditions.push(`referral.referrer_id = ${bind(filters.referrerId)}`);
  if (filters.eyeCampId) conditions.push(`referral.eye_camp_id = ${bind(filters.eyeCampId)}`);
  if (filters.assignedToUserId) conditions.push(`referral.assigned_to_user_id = ${bind(filters.assignedToUserId)}`);
  if (filters.from) conditions.push(`referral.referral_date >= ${bind(filters.from)}::date`);
  if (filters.to) conditions.push(`referral.referral_date <= ${bind(filters.to)}::date`);
  if (filters.search) {
    const term = bind(`%${filters.search}%`);
    conditions.push(`(referral.patient_name ILIKE ${term} OR referral.referral_code ILIKE ${term}
      OR referral.mobile_number ILIKE ${term} OR COALESCE(referrer.referrer_name,'') ILIKE ${term}
      OR COALESCE(camp.camp_name,'') ILIKE ${term})`);
  }
  appendVisibility(conditions, bind, visibility);

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = bind(filters.pageSize);
  const offset = bind((filters.page - 1) * filters.pageSize);

  const result = await dbFor(auth, client).query(
    `SELECT ${REFERRAL_COLUMNS}, COUNT(*) OVER()::int AS total_count
       ${REFERRAL_JOINS}
       ${where}
      ORDER BY referral.referral_date DESC, referral.created_at DESC
      LIMIT ${limit} OFFSET ${offset}`,
    values
  );
  return result.rows;
}

async function findReferralById(auth, referralId, visibility = null, { client, forUpdate = false } = {}) {
  const values = [referralId];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const conditions = ['referral.referral_id = $1'];
  appendVisibility(conditions, bind, visibility);

  const result = await dbFor(auth, client).query(
    `SELECT ${REFERRAL_COLUMNS}
       ${REFERRAL_JOINS}
      WHERE ${conditions.join(' AND ')}
      ${forUpdate ? 'FOR UPDATE OF referral' : ''}`,
    values
  );
  return result.rows[0] || null;
}

async function findOpenReferralByMobile(auth, { mobileNumber, serviceCategory, excludeReferralId = null }, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT referral_id, referral_code, referral_status, patient_name
       FROM healthcare_referrals
      WHERE RIGHT(regexp_replace(mobile_number, '\\D', '', 'g'), 10) = RIGHT(regexp_replace($1::text, '\\D', '', 'g'), 10)
        AND service_category = $2 AND is_active
        AND referral_status NOT IN ('surgery_done','closed')
        AND referral_id IS DISTINCT FROM $3::uuid
      ORDER BY created_at DESC
      LIMIT 1`,
    [mobileNumber, serviceCategory, excludeReferralId]
  );
  return result.rows[0] || null;
}

async function listStatusHistory(auth, referralId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT history.referral_status_history_id, history.previous_status, history.new_status,
            history.change_source, history.change_note, history.changed_by_user_id,
            changer.user_name AS changed_by_name, history.changed_at
       FROM healthcare_referral_status_history history
       LEFT JOIN users changer ON changer.user_id = history.changed_by_user_id
      WHERE history.referral_id = $1
      ORDER BY history.changed_at DESC`,
    [referralId]
  );
  return result.rows;
}

async function insertReferral(auth, referral, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `INSERT INTO healthcare_referrals
       (referral_source, referrer_id, eye_camp_id, camp_registration_id, patient_name, mobile_number,
        age, gender, service_category, referral_priority, referral_date, referral_notes,
        lead_id, patient_id, assigned_to_user_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::date, CURRENT_DATE),$12,$13,$14,$15,$16)
     RETURNING referral_id, referral_code, referral_status`,
    [referral.referralSource, referral.referrerId || null, referral.eyeCampId || null,
      referral.campRegistrationId || null, referral.patientName, referral.mobileNumber,
      referral.age ?? null, referral.gender || null, referral.serviceCategory,
      referral.referralPriority || 'routine', referral.referralDate || null, referral.referralNotes || null,
      referral.leadId || null, referral.patientId || null, referral.assignedToUserId || null,
      auth.userId || null]
  );
  return result.rows[0];
}

async function updateReferralDetails(auth, referralId, referral, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_referrals
        SET patient_name = $2, mobile_number = $3, age = $4, gender = $5, service_category = $6,
            referral_priority = $7, referral_date = $8::date, referral_notes = $9,
            assigned_to_user_id = $10, updated_at = NOW()
      WHERE referral_id = $1
      RETURNING referral_id`,
    [referralId, referral.patientName, referral.mobileNumber, referral.age ?? null, referral.gender || null,
      referral.serviceCategory, referral.referralPriority, referral.referralDate,
      referral.referralNotes || null, referral.assignedToUserId || null]
  );
  return result.rowCount > 0;
}

/**
 * timestampColumn is taken from STATUS_TIMESTAMP_COLUMNS (a fixed allow-list),
 * never from request input.
 */
async function updateReferralStatus(auth, referralId, { referralStatus, timestampColumn, closedReason, closedRemarks, appointmentId }, { client } = {}) {
  // contacted_at is handled by the CASE below, so it is never stamped twice.
  const stamp = timestampColumn && timestampColumn !== 'contacted_at'
    ? `, ${timestampColumn} = COALESCE(${timestampColumn}, NOW())`
    : '';
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_referrals
        SET referral_status = $2::varchar,
            -- "contacted" or any forward step past it means the patient was reached.
            contacted_at = CASE WHEN $2::varchar IN ('contacted','appointment_booked','visited','surgery_advised','surgery_done')
                                THEN COALESCE(contacted_at, NOW()) ELSE contacted_at END,
            closed_reason = CASE WHEN $2::varchar = 'closed' THEN $3::varchar ELSE closed_reason END,
            closed_remarks = CASE WHEN $2::varchar = 'closed' THEN $4::text ELSE closed_remarks END,
            appointment_id = COALESCE($5::uuid, appointment_id),
            updated_at = NOW()${stamp}
      WHERE referral_id = $1
      RETURNING referral_id, referral_status`,
    [referralId, referralStatus, closedReason || null, closedRemarks || null, appointmentId || null]
  );
  return result.rows[0] || null;
}

async function insertStatusHistory(auth, { referralId, previousStatus, newStatus, changeSource = 'manual', changeNote = null }, { client } = {}) {
  await dbFor(auth, client).query(
    `INSERT INTO healthcare_referral_status_history
       (referral_id, previous_status, new_status, change_source, change_note, changed_by_user_id)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [referralId, previousStatus, newStatus, changeSource, changeNote, auth.userId || null]
  );
}

async function linkReferralPatient(auth, referralId, patientId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_referrals SET patient_id = $2, updated_at = NOW()
      WHERE referral_id = $1 RETURNING referral_id`,
    [referralId, patientId]
  );
  return result.rowCount > 0;
}

async function linkReferralLead(auth, referralId, leadId, { client } = {}) {
  await dbFor(auth, client).query(
    'UPDATE healthcare_referrals SET lead_id = $2, updated_at = NOW() WHERE referral_id = $1',
    [referralId, leadId]
  );
}

async function updateOutcomeShared(auth, referralId, outcomeShared, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_referrals
        SET outcome_shared_with_referrer = $2,
            outcome_shared_at = CASE WHEN $2 THEN NOW() ELSE NULL END,
            updated_at = NOW()
      WHERE referral_id = $1
      RETURNING referral_id, outcome_shared_with_referrer, outcome_shared_at`,
    [referralId, outcomeShared]
  );
  return result.rows[0] || null;
}

async function updateReferralActive(auth, referralId, isActive, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_referrals SET is_active = $2, updated_at = NOW()
      WHERE referral_id = $1 RETURNING referral_id, is_active`,
    [referralId, isActive]
  );
  return result.rows[0] || null;
}

/** Open referrals for a patient that an appointment can move forward. */
async function findOpenReferralsForPatient(auth, patientId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT referral_id, referral_code, referral_status, appointment_id
       FROM healthcare_referrals
      WHERE patient_id = $1 AND is_active
        AND referral_status IN ('received','contacted','appointment_booked')
      ORDER BY created_at
      FOR UPDATE`,
    [patientId]
  );
  return result.rows;
}

module.exports = {
  REFERRAL_VISIBILITY_COLUMN,
  appendVisibility,
  listReferrals,
  findReferralById,
  findOpenReferralByMobile,
  listStatusHistory,
  insertReferral,
  updateReferralDetails,
  updateReferralStatus,
  insertStatusHistory,
  linkReferralPatient,
  linkReferralLead,
  updateOutcomeShared,
  updateReferralActive,
  findOpenReferralsForPatient,
};
