/**
 * SQL for healthcare_eye_camps, healthcare_eye_camp_staff and
 * healthcare_eye_camp_registrations.
 */

const EYE_CAMP_COLUMNS = `
  camp.eye_camp_id, camp.eye_camp_code, camp.camp_name, camp.camp_type,
  camp.partner_referrer_id, partner.referrer_name AS partner_referrer_name,
  camp.partner_organisation_name, camp.venue_name, camp.venue_address, camp.city,
  camp.camp_date, camp.start_time, camp.end_time,
  camp.coordinator_user_id, coordinator.user_name AS coordinator_name,
  camp.target_registrations, camp.camp_cost, camp.camp_status, camp.cancellation_reason,
  camp.notes, camp.created_by, camp.created_at, camp.updated_at`;

const EYE_CAMP_JOINS = `
  FROM healthcare_eye_camps camp
  LEFT JOIN healthcare_referrers partner ON partner.referrer_id = camp.partner_referrer_id
  LEFT JOIN users coordinator ON coordinator.user_id = camp.coordinator_user_id`;

// Registration and conversion counts for one camp (correlated on camp.eye_camp_id).
const CAMP_COUNTS_LATERAL = `
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS registrations,
           COUNT(*) FILTER (WHERE registration.screening_completed)::int AS screened,
           COUNT(*) FILTER (WHERE registration.hospital_visit_advised)::int AS hospital_visit_advised
      FROM healthcare_eye_camp_registrations registration
     WHERE registration.eye_camp_id = camp.eye_camp_id AND registration.is_active
  ) registration_counts ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*) FILTER (WHERE referral.contacted_at IS NOT NULL)::int AS contacted,
           COUNT(*) FILTER (WHERE referral.appointment_booked_at IS NOT NULL)::int AS appointment_booked,
           COUNT(*) FILTER (WHERE referral.visited_at IS NOT NULL)::int AS visited,
           COUNT(*) FILTER (WHERE referral.surgery_done_at IS NOT NULL)::int AS surgery_done
      FROM healthcare_referrals referral
     WHERE referral.eye_camp_id = camp.eye_camp_id AND referral.is_active
  ) referral_counts ON TRUE`;

const REGISTRATION_COLUMNS = `
  registration.camp_registration_id, registration.camp_registration_code, registration.eye_camp_id,
  registration.attendee_name, registration.age, registration.gender, registration.mobile_number,
  registration.area, registration.guardian_name, registration.guardian_mobile_number,
  registration.contact_consent, registration.contact_consent_at,
  registration.screening_completed, registration.hospital_visit_advised,
  registration.advised_service_category, registration.advice_priority,
  registration.referral_id, referral.referral_code, referral.referral_status,
  registration.registration_remarks, registration.is_active,
  registration.created_by, registration.created_at, registration.updated_at`;

function dbFor(auth, client) {
  return client || auth.tenantPool;
}

// ---------- Camps ----------

async function listEyeCamps(auth, filters, { client } = {}) {
  const values = [];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const conditions = ['TRUE'];

  if (filters.campStatus) conditions.push(`camp.camp_status = ${bind(filters.campStatus)}`);
  if (filters.campType) conditions.push(`camp.camp_type = ${bind(filters.campType)}`);
  if (filters.coordinatorUserId) conditions.push(`camp.coordinator_user_id = ${bind(filters.coordinatorUserId)}`);
  if (filters.from) conditions.push(`camp.camp_date >= ${bind(filters.from)}::date`);
  if (filters.to) conditions.push(`camp.camp_date <= ${bind(filters.to)}::date`);
  if (filters.search) {
    const term = bind(`%${filters.search}%`);
    conditions.push(`(camp.camp_name ILIKE ${term} OR camp.eye_camp_code ILIKE ${term}
      OR camp.venue_name ILIKE ${term} OR COALESCE(camp.city,'') ILIKE ${term})`);
  }

  const limit = bind(filters.pageSize);
  const offset = bind((filters.page - 1) * filters.pageSize);

  const result = await dbFor(auth, client).query(
    `SELECT ${EYE_CAMP_COLUMNS},
            registration_counts.registrations, registration_counts.screened,
            registration_counts.hospital_visit_advised,
            referral_counts.visited, referral_counts.surgery_done,
            COUNT(*) OVER()::int AS total_count
       ${EYE_CAMP_JOINS}
       ${CAMP_COUNTS_LATERAL}
      WHERE ${conditions.join(' AND ')}
      ORDER BY camp.camp_date DESC, camp.created_at DESC
      LIMIT ${limit} OFFSET ${offset}`,
    values
  );
  return result.rows;
}

async function findEyeCampById(auth, eyeCampId, { client, forUpdate = false } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT ${EYE_CAMP_COLUMNS}
       ${EYE_CAMP_JOINS}
      WHERE camp.eye_camp_id = $1
      ${forUpdate ? 'FOR UPDATE OF camp' : ''}`,
    [eyeCampId]
  );
  return result.rows[0] || null;
}

async function getEyeCampSummary(auth, eyeCampId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT registration_counts.registrations, registration_counts.screened,
            registration_counts.hospital_visit_advised,
            referral_counts.contacted, referral_counts.appointment_booked,
            referral_counts.visited, referral_counts.surgery_done
       FROM healthcare_eye_camps camp
       ${CAMP_COUNTS_LATERAL}
      WHERE camp.eye_camp_id = $1`,
    [eyeCampId]
  );
  return result.rows[0] || null;
}

async function insertEyeCamp(auth, camp, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `INSERT INTO healthcare_eye_camps
       (camp_name, camp_type, partner_referrer_id, partner_organisation_name, venue_name, venue_address,
        city, camp_date, start_time, end_time, coordinator_user_id, target_registrations, camp_cost,
        notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::time,$10::time,$11,$12,$13,$14,$15)
     RETURNING eye_camp_id`,
    [camp.campName, camp.campType, camp.partnerReferrerId || null, camp.partnerOrganisationName || null,
      camp.venueName, camp.venueAddress || null, camp.city || null, camp.campDate,
      camp.startTime || null, camp.endTime || null, camp.coordinatorUserId || null,
      camp.targetRegistrations ?? null, camp.campCost ?? 0, camp.notes || null, auth.userId || null]
  );
  return result.rows[0].eye_camp_id;
}

async function updateEyeCamp(auth, eyeCampId, camp, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_eye_camps
        SET camp_name = $2, camp_type = $3, partner_referrer_id = $4, partner_organisation_name = $5,
            venue_name = $6, venue_address = $7, city = $8, camp_date = $9::date,
            start_time = $10::time, end_time = $11::time, coordinator_user_id = $12,
            target_registrations = $13, camp_cost = $14, notes = $15,
            reminder_sent_at = CASE WHEN camp_date <> $9::date THEN NULL ELSE reminder_sent_at END,
            updated_at = NOW()
      WHERE eye_camp_id = $1
      RETURNING eye_camp_id`,
    [eyeCampId, camp.campName, camp.campType, camp.partnerReferrerId || null,
      camp.partnerOrganisationName || null, camp.venueName, camp.venueAddress || null, camp.city || null,
      camp.campDate, camp.startTime || null, camp.endTime || null, camp.coordinatorUserId || null,
      camp.targetRegistrations ?? null, camp.campCost ?? 0, camp.notes || null]
  );
  return result.rowCount > 0;
}

async function updateEyeCampStatus(auth, eyeCampId, { campStatus, cancellationReason }, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_eye_camps
        SET camp_status = $2::varchar,
            cancellation_reason = CASE WHEN $2::varchar = 'cancelled' THEN $3::text ELSE cancellation_reason END,
            updated_at = NOW()
      WHERE eye_camp_id = $1
      RETURNING eye_camp_id, camp_status, cancellation_reason`,
    [eyeCampId, campStatus, cancellationReason || null]
  );
  return result.rows[0] || null;
}

// ---------- Staff ----------

async function listEyeCampStaff(auth, eyeCampId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT staff.eye_camp_staff_id, staff.user_id, staff_user.user_name,
            staff.doctor_id, doctor.doctor_name, staff.staff_role
       FROM healthcare_eye_camp_staff staff
       LEFT JOIN users staff_user ON staff_user.user_id = staff.user_id
       LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id = staff.doctor_id
      WHERE staff.eye_camp_id = $1
      ORDER BY staff.staff_role, COALESCE(staff_user.user_name, doctor.doctor_name)`,
    [eyeCampId]
  );
  return result.rows;
}

async function replaceEyeCampStaff(auth, eyeCampId, staff, { client } = {}) {
  const db = dbFor(auth, client);
  await db.query('DELETE FROM healthcare_eye_camp_staff WHERE eye_camp_id = $1', [eyeCampId]);
  for (const member of staff) {
    await db.query(
      `INSERT INTO healthcare_eye_camp_staff (eye_camp_id, user_id, doctor_id, staff_role)
       VALUES ($1, $2, $3, $4)`,
      [eyeCampId, member.userId || null, member.doctorId || null, member.staffRole]
    );
  }
}

// ---------- Registrations ----------

async function listCampRegistrations(auth, eyeCampId, filters, { client } = {}) {
  const values = [eyeCampId];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const conditions = ['registration.eye_camp_id = $1', 'registration.is_active'];

  if (typeof filters.hospitalVisitAdvised === 'boolean') {
    conditions.push(`registration.hospital_visit_advised = ${bind(filters.hospitalVisitAdvised)}`);
  }
  if (typeof filters.contactConsent === 'boolean') {
    conditions.push(`registration.contact_consent = ${bind(filters.contactConsent)}`);
  }
  if (filters.search) {
    const term = bind(`%${filters.search}%`);
    conditions.push(`(registration.attendee_name ILIKE ${term} OR registration.camp_registration_code ILIKE ${term}
      OR COALESCE(registration.mobile_number,'') ILIKE ${term} OR COALESCE(registration.area,'') ILIKE ${term})`);
  }

  const limit = bind(filters.pageSize);
  const offset = bind((filters.page - 1) * filters.pageSize);

  const result = await dbFor(auth, client).query(
    `SELECT ${REGISTRATION_COLUMNS}, COUNT(*) OVER()::int AS total_count
       FROM healthcare_eye_camp_registrations registration
       LEFT JOIN healthcare_referrals referral ON referral.referral_id = registration.referral_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY registration.created_at DESC
      LIMIT ${limit} OFFSET ${offset}`,
    values
  );
  return result.rows;
}

async function findCampRegistrationById(auth, eyeCampId, campRegistrationId, { client, forUpdate = false } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT ${REGISTRATION_COLUMNS}
       FROM healthcare_eye_camp_registrations registration
       LEFT JOIN healthcare_referrals referral ON referral.referral_id = registration.referral_id
      WHERE registration.eye_camp_id = $1 AND registration.camp_registration_id = $2
      ${forUpdate ? 'FOR UPDATE OF registration' : ''}`,
    [eyeCampId, campRegistrationId]
  );
  return result.rows[0] || null;
}

async function findDuplicateRegistration(auth, { eyeCampId, attendeeName, mobileNumber, excludeRegistrationId = null }, { client } = {}) {
  if (!mobileNumber) return null;
  const result = await dbFor(auth, client).query(
    `SELECT camp_registration_id, camp_registration_code
       FROM healthcare_eye_camp_registrations
      WHERE eye_camp_id = $1 AND LOWER(attendee_name) = LOWER($3) AND is_active
        AND RIGHT(regexp_replace(COALESCE(mobile_number, ''), '\\D', '', 'g'), 10) = RIGHT(regexp_replace($2::text, '\\D', '', 'g'), 10)
        AND camp_registration_id IS DISTINCT FROM $4::uuid
      LIMIT 1`,
    [eyeCampId, mobileNumber, attendeeName, excludeRegistrationId]
  );
  return result.rows[0] || null;
}

async function insertCampRegistration(auth, eyeCampId, registration, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `INSERT INTO healthcare_eye_camp_registrations
       (eye_camp_id, attendee_name, age, gender, mobile_number, area, guardian_name, guardian_mobile_number,
        contact_consent, contact_consent_at, screening_completed, hospital_visit_advised,
        advised_service_category, advice_priority, registration_remarks, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $9 THEN NOW() ELSE NULL END,$10,$11,$12,$13,$14,$15)
     RETURNING camp_registration_id, camp_registration_code`,
    [eyeCampId, registration.attendeeName, registration.age ?? null, registration.gender || null,
      registration.mobileNumber || null, registration.area || null, registration.guardianName || null,
      registration.guardianMobileNumber || null, Boolean(registration.contactConsent),
      Boolean(registration.screeningCompleted), Boolean(registration.hospitalVisitAdvised),
      registration.hospitalVisitAdvised ? registration.advisedServiceCategory : null,
      registration.advicePriority || 'routine', registration.registrationRemarks || null, auth.userId || null]
  );
  return result.rows[0];
}

async function updateCampRegistration(auth, campRegistrationId, registration, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_eye_camp_registrations
        SET attendee_name = $2, age = $3, gender = $4, mobile_number = $5, area = $6,
            guardian_name = $7, guardian_mobile_number = $8,
            contact_consent = $9,
            contact_consent_at = CASE WHEN $9 THEN COALESCE(contact_consent_at, NOW()) ELSE NULL END,
            screening_completed = $10, hospital_visit_advised = $11,
            advised_service_category = $12, advice_priority = $13, registration_remarks = $14,
            updated_at = NOW()
      WHERE camp_registration_id = $1
      RETURNING camp_registration_id`,
    [campRegistrationId, registration.attendeeName, registration.age ?? null, registration.gender || null,
      registration.mobileNumber || null, registration.area || null, registration.guardianName || null,
      registration.guardianMobileNumber || null, Boolean(registration.contactConsent),
      Boolean(registration.screeningCompleted), Boolean(registration.hospitalVisitAdvised),
      registration.hospitalVisitAdvised ? registration.advisedServiceCategory : null,
      registration.advicePriority || 'routine', registration.registrationRemarks || null]
  );
  return result.rowCount > 0;
}

async function linkRegistrationReferral(auth, campRegistrationId, referralId, { client } = {}) {
  await dbFor(auth, client).query(
    `UPDATE healthcare_eye_camp_registrations SET referral_id = $2, updated_at = NOW()
      WHERE camp_registration_id = $1`,
    [campRegistrationId, referralId]
  );
}

module.exports = {
  listEyeCamps,
  findEyeCampById,
  getEyeCampSummary,
  insertEyeCamp,
  updateEyeCamp,
  updateEyeCampStatus,
  listEyeCampStaff,
  replaceEyeCampStaff,
  listCampRegistrations,
  findCampRegistrationById,
  findDuplicateRegistration,
  insertCampRegistration,
  updateCampRegistration,
  linkRegistrationReferral,
};
