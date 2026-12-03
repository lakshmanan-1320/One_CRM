/**
 * Aggregate queries for the "Referral & camp ROI" reports.
 * Revenue is limited to consultation fees already stored on linked
 * appointments; surgery billing stays in the hospital HIS.
 */

const STEP_COUNTS = `
  COUNT(referral.referral_id)::int AS total_referrals,
  COUNT(referral.contacted_at)::int AS contacted,
  COUNT(referral.appointment_booked_at)::int AS appointment_booked,
  COUNT(referral.visited_at)::int AS visited,
  COUNT(referral.surgery_advised_at)::int AS surgery_advised,
  COUNT(referral.surgery_done_at)::int AS surgery_done,
  COUNT(referral.referral_id) FILTER (WHERE referral.referral_status = 'closed')::int AS closed`;

const { appendVisibility } = require('./referrals.repository');

function dbFor(auth, client) {
  return client || auth.tenantPool;
}

function referralFilters(filters, bind, { dateColumn = 'referral.referral_date' } = {}) {
  const conditions = [];
  if (filters.from) conditions.push(`${dateColumn} >= ${bind(filters.from)}::date`);
  if (filters.to) conditions.push(`${dateColumn} <= ${bind(filters.to)}::date`);
  if (filters.serviceCategory) conditions.push(`referral.service_category = ${bind(filters.serviceCategory)}`);
  return conditions;
}

async function getReferralSummary(auth, filters, { client } = {}) {
  const values = [];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const conditions = ['referral.is_active', ...referralFilters(filters, bind)];

  const result = await dbFor(auth, client).query(
    `SELECT ${STEP_COUNTS},
            COUNT(referral.referral_id) FILTER (WHERE referral.referral_source = 'referrer')::int AS from_referrers,
            COUNT(referral.referral_id) FILTER (WHERE referral.referral_source = 'eye_camp')::int AS from_eye_camps,
            ROUND(AVG(EXTRACT(EPOCH FROM (referral.contacted_at - referral.created_at)) / 3600.0)
                  FILTER (WHERE referral.contacted_at IS NOT NULL)::numeric, 1) AS average_hours_to_first_contact
       FROM healthcare_referrals referral
      WHERE ${conditions.join(' AND ')}`,
    values
  );
  return result.rows[0];
}

async function getReferrerPerformance(auth, filters, inactiveDays, { client } = {}) {
  const values = [];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const joinConditions = ['referral.referrer_id = referrer.referrer_id', 'referral.is_active',
    ...referralFilters(filters, bind)];
  const referrerConditions = ['TRUE'];
  if (filters.referrerType) referrerConditions.push(`referrer.referrer_type = ${bind(filters.referrerType)}`);
  const inactive = bind(inactiveDays);

  const result = await dbFor(auth, client).query(
    `SELECT referrer.referrer_id, referrer.referrer_code, referrer.referrer_name, referrer.referrer_type,
            referrer.organisation_name, referrer.city, referrer.referrer_status,
            owner.user_name AS relationship_owner_name,
            ${STEP_COUNTS},
            COALESCE(SUM(appointment.consultation_fee) FILTER (WHERE referral.visited_at IS NOT NULL), 0)::numeric(14,2)
              AS consultation_revenue,
            last_referral.last_referral_date::text AS last_referral_date,
            (referrer.referrer_status = 'active'
              AND (last_referral.last_referral_date IS NULL
                   OR last_referral.last_referral_date < CURRENT_DATE - ${inactive}::int)) AS is_inactive_referrer
       FROM healthcare_referrers referrer
       LEFT JOIN users owner ON owner.user_id = referrer.relationship_owner_user_id
       LEFT JOIN healthcare_referrals referral ON ${joinConditions.join(' AND ')}
       LEFT JOIN healthcare_appointments appointment ON appointment.appointment_id = referral.appointment_id
       LEFT JOIN LATERAL (
         SELECT MAX(all_referrals.referral_date) AS last_referral_date
           FROM healthcare_referrals all_referrals
          WHERE all_referrals.referrer_id = referrer.referrer_id AND all_referrals.is_active
       ) last_referral ON TRUE
      WHERE ${referrerConditions.join(' AND ')}
      GROUP BY referrer.referrer_id, owner.user_name, last_referral.last_referral_date
      ORDER BY total_referrals DESC, referrer.referrer_name`,
    values
  );
  return result.rows;
}

async function getEyeCampPerformance(auth, filters, { client } = {}) {
  const values = [];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const campConditions = ["camp.camp_status <> 'cancelled'"];
  if (filters.from) campConditions.push(`camp.camp_date >= ${bind(filters.from)}::date`);
  if (filters.to) campConditions.push(`camp.camp_date <= ${bind(filters.to)}::date`);
  const referralCondition = filters.serviceCategory
    ? `AND referral.service_category = ${bind(filters.serviceCategory)}`
    : '';

  const result = await dbFor(auth, client).query(
    `SELECT camp.eye_camp_id, camp.eye_camp_code, camp.camp_name, camp.camp_type, camp.camp_date::text AS camp_date,
            camp.city, camp.camp_status, camp.camp_cost, camp.target_registrations,
            coordinator.user_name AS coordinator_name,
            registration_counts.registrations, registration_counts.screened,
            registration_counts.hospital_visit_advised, registration_counts.consented,
            referral_counts.contacted, referral_counts.appointment_booked,
            referral_counts.visited, referral_counts.surgery_advised, referral_counts.surgery_done,
            referral_counts.consultation_revenue
       FROM healthcare_eye_camps camp
       LEFT JOIN users coordinator ON coordinator.user_id = camp.coordinator_user_id
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::int AS registrations,
                COUNT(*) FILTER (WHERE registration.screening_completed)::int AS screened,
                COUNT(*) FILTER (WHERE registration.hospital_visit_advised)::int AS hospital_visit_advised,
                COUNT(*) FILTER (WHERE registration.contact_consent)::int AS consented
           FROM healthcare_eye_camp_registrations registration
          WHERE registration.eye_camp_id = camp.eye_camp_id AND registration.is_active
       ) registration_counts ON TRUE
       LEFT JOIN LATERAL (
         SELECT COUNT(referral.contacted_at)::int AS contacted,
                COUNT(referral.appointment_booked_at)::int AS appointment_booked,
                COUNT(referral.visited_at)::int AS visited,
                COUNT(referral.surgery_advised_at)::int AS surgery_advised,
                COUNT(referral.surgery_done_at)::int AS surgery_done,
                COALESCE(SUM(appointment.consultation_fee) FILTER (WHERE referral.visited_at IS NOT NULL), 0)::numeric(14,2)
                  AS consultation_revenue
           FROM healthcare_referrals referral
           LEFT JOIN healthcare_appointments appointment ON appointment.appointment_id = referral.appointment_id
          WHERE referral.eye_camp_id = camp.eye_camp_id AND referral.is_active ${referralCondition}
       ) referral_counts ON TRUE
      WHERE ${campConditions.join(' AND ')}
      ORDER BY camp.camp_date DESC`,
    values
  );
  return result.rows;
}

async function getPendingFirstContact(auth, { referrerHours, eyeCampHours }, visibility, { client } = {}) {
  const values = [referrerHours, eyeCampHours];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const conditions = [
    'referral.is_active',
    "referral.referral_status = 'received'",
    `referral.created_at < NOW() - make_interval(hours => CASE referral.referral_source
       WHEN 'eye_camp' THEN $2::int ELSE $1::int END)`,
  ];
  appendVisibility(conditions, bind, visibility);

  const result = await dbFor(auth, client).query(
    `SELECT referral.referral_id, referral.referral_code, referral.referral_source,
            referral.patient_name, referral.mobile_number, referral.service_category,
            referral.referral_priority, referral.referral_date::text AS referral_date, referral.created_at,
            ROUND(EXTRACT(EPOCH FROM (NOW() - referral.created_at)) / 3600.0)::int AS hours_waiting,
            referrer.referrer_name, camp.camp_name,
            referral.assigned_to_user_id, assignee.user_name AS assigned_to_name
       FROM healthcare_referrals referral
       LEFT JOIN healthcare_referrers referrer ON referrer.referrer_id = referral.referrer_id
       LEFT JOIN healthcare_eye_camps camp ON camp.eye_camp_id = referral.eye_camp_id
       LEFT JOIN users assignee ON assignee.user_id = referral.assigned_to_user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY (referral.referral_priority = 'urgent') DESC, referral.created_at
      LIMIT 1000`,
    values
  );
  return result.rows;
}

async function getReferralTrend(auth, filters, { client } = {}) {
  const values = [];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const conditions = ['referral.is_active', ...referralFilters(filters, bind)];
  const where = conditions.join(' AND ');

  const [byMonth, byServiceCategory] = await Promise.all([
    dbFor(auth, client).query(
      `SELECT TO_CHAR(DATE_TRUNC('month', referral.referral_date), 'YYYY-MM') AS month,
              COUNT(*) FILTER (WHERE referral.referral_source = 'referrer')::int AS from_referrers,
              COUNT(*) FILTER (WHERE referral.referral_source = 'eye_camp')::int AS from_eye_camps,
              COUNT(referral.visited_at)::int AS visited,
              COUNT(referral.surgery_done_at)::int AS surgery_done
         FROM healthcare_referrals referral
        WHERE ${where}
        GROUP BY 1
        ORDER BY 1`,
      values
    ),
    dbFor(auth, client).query(
      `SELECT referral.service_category, ${STEP_COUNTS}
         FROM healthcare_referrals referral
        WHERE ${where}
        GROUP BY referral.service_category
        ORDER BY total_referrals DESC`,
      values
    ),
  ]);
  return { byMonth: byMonth.rows, byServiceCategory: byServiceCategory.rows };
}

module.exports = {
  getReferralSummary,
  getReferrerPerformance,
  getEyeCampPerformance,
  getPendingFirstContact,
  getReferralTrend,
};
