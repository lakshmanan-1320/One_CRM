/**
 * Queries used by the referral alert job. The job has no request, so these
 * take a database (pool or client) directly.
 */

const masterDb = require('../../../infrastructure/masterDb');

/** Active workspaces that have at least one of the given modules switched on. */
async function listTenantIdsWithModules(moduleCodes) {
  const result = await masterDb.query(
    `SELECT DISTINCT tenant.tenant_id
       FROM public.tenants tenant
       JOIN public.tenant_features feature ON feature.tenant_id = tenant.tenant_id AND feature.enabled
       LEFT JOIN public.module_definitions module ON module.id = feature.module_id
      WHERE tenant.tenant_status = 'ACTIVE'
        AND (feature.feature_code = ANY($1::text[]) OR module.code = ANY($1::text[]))`,
    [moduleCodes]
  );
  return result.rows.map((row) => row.tenant_id);
}

/**
 * Locks referrals still waiting for first contact past their threshold that
 * have not been alerted yet. Must run inside a transaction.
 */
async function claimReferralsAwaitingContact(db, { referrerHours, eyeCampHours, limit = 200 }) {
  const result = await db.query(
    `SELECT referral.referral_id, referral.referral_code, referral.patient_name, referral.referral_source,
            COALESCE(referral.assigned_to_user_id, referral.created_by) AS alert_user_id
       FROM healthcare_referrals referral
      WHERE referral.is_active
        AND referral.referral_status = 'received'
        AND referral.overdue_alerted_at IS NULL
        AND referral.created_at < NOW() - make_interval(hours => CASE referral.referral_source
              WHEN 'eye_camp' THEN $2::int ELSE $1::int END)
      ORDER BY referral.created_at
      LIMIT $3
      FOR UPDATE SKIP LOCKED`,
    [referrerHours, eyeCampHours, limit]
  );
  return result.rows;
}

async function markReferralAlerted(db, referralId) {
  await db.query('UPDATE healthcare_referrals SET overdue_alerted_at = NOW() WHERE referral_id = $1', [referralId]);
}

/** Planned/ongoing camps happening tomorrow that have not been reminded yet. */
async function claimCampsDueTomorrow(db) {
  const result = await db.query(
    `SELECT camp.eye_camp_id, camp.eye_camp_code, camp.camp_name, camp.venue_name,
            camp.start_time::text AS start_time, camp.coordinator_user_id
       FROM healthcare_eye_camps camp
      WHERE camp.camp_status IN ('planned','ongoing')
        AND camp.reminder_sent_at IS NULL
        AND camp.camp_date = CURRENT_DATE + 1
      FOR UPDATE SKIP LOCKED`
  );
  return result.rows;
}

async function listCampStaffUserIds(db, eyeCampId) {
  const result = await db.query(
    `SELECT DISTINCT staff.user_id
       FROM healthcare_eye_camp_staff staff
       JOIN users staff_user ON staff_user.user_id = staff.user_id AND staff_user.user_status = 'active'
      WHERE staff.eye_camp_id = $1`,
    [eyeCampId]
  );
  return result.rows.map((row) => row.user_id);
}

async function markCampReminded(db, eyeCampId) {
  await db.query('UPDATE healthcare_eye_camps SET reminder_sent_at = NOW() WHERE eye_camp_id = $1', [eyeCampId]);
}

module.exports = {
  listTenantIdsWithModules,
  claimReferralsAwaitingContact,
  markReferralAlerted,
  claimCampsDueTomorrow,
  listCampStaffUserIds,
  markCampReminded,
};
