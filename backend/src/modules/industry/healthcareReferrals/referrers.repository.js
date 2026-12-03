/**
 * SQL for healthcare_referrers.
 * Every function takes the request auth (for auth.tenantPool) and an optional
 * transaction client, following the crm repositories.
 */

const REFERRER_COLUMNS = `
  referrer.referrer_id, referrer.referrer_code, referrer.referrer_name, referrer.referrer_type,
  referrer.organisation_name, referrer.mobile_number, referrer.email, referrer.city, referrer.area,
  referrer.registration_number, referrer.relationship_owner_user_id,
  owner.user_name AS relationship_owner_name,
  referrer.referrer_status, referrer.notes, referrer.created_by,
  referrer.created_at, referrer.updated_at`;

function dbFor(auth, client) {
  return client || auth.tenantPool;
}

async function listReferrers(auth, filters, { client } = {}) {
  const values = [];
  const bind = (value) => { values.push(value); return `$${values.length}`; };
  const conditions = ['TRUE'];

  if (filters.referrerType) conditions.push(`referrer.referrer_type = ${bind(filters.referrerType)}`);
  if (filters.referrerStatus) conditions.push(`referrer.referrer_status = ${bind(filters.referrerStatus)}`);
  if (filters.city) conditions.push(`LOWER(referrer.city) = LOWER(${bind(filters.city)})`);
  if (filters.relationshipOwnerUserId) conditions.push(`referrer.relationship_owner_user_id = ${bind(filters.relationshipOwnerUserId)}`);
  if (filters.search) {
    const term = bind(`%${filters.search}%`);
    conditions.push(`(referrer.referrer_name ILIKE ${term} OR referrer.referrer_code ILIKE ${term}
      OR COALESCE(referrer.organisation_name,'') ILIKE ${term} OR COALESCE(referrer.mobile_number,'') ILIKE ${term})`);
  }

  const where = conditions.join(' AND ');
  const limit = bind(filters.pageSize);
  const offset = bind((filters.page - 1) * filters.pageSize);

  const result = await dbFor(auth, client).query(
    `SELECT ${REFERRER_COLUMNS},
            COALESCE(stats.total_referrals, 0)::int AS total_referrals,
            COALESCE(stats.visited_referrals, 0)::int AS visited_referrals,
            stats.last_referral_date,
            COUNT(*) OVER()::int AS total_count
       FROM healthcare_referrers referrer
       LEFT JOIN users owner ON owner.user_id = referrer.relationship_owner_user_id
       LEFT JOIN LATERAL (
         SELECT COUNT(*) AS total_referrals,
                COUNT(*) FILTER (WHERE referral.visited_at IS NOT NULL) AS visited_referrals,
                MAX(referral.referral_date) AS last_referral_date
           FROM healthcare_referrals referral
          WHERE referral.referrer_id = referrer.referrer_id AND referral.is_active
       ) stats ON TRUE
      WHERE ${where}
      ORDER BY referrer.referrer_name
      LIMIT ${limit} OFFSET ${offset}`,
    values
  );
  return result.rows;
}

async function findReferrerById(auth, referrerId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT ${REFERRER_COLUMNS}
       FROM healthcare_referrers referrer
       LEFT JOIN users owner ON owner.user_id = referrer.relationship_owner_user_id
      WHERE referrer.referrer_id = $1`,
    [referrerId]
  );
  return result.rows[0] || null;
}

async function findReferrerByNameAndMobile(auth, { referrerName, mobileNumber, excludeReferrerId = null }, { client } = {}) {
  if (!mobileNumber) return null;
  const result = await dbFor(auth, client).query(
    `SELECT referrer_id, referrer_code, referrer_name
       FROM healthcare_referrers
      WHERE LOWER(referrer_name) = LOWER($1)
        AND RIGHT(regexp_replace(COALESCE(mobile_number, ''), '\\D', '', 'g'), 10) = RIGHT(regexp_replace($2::text, '\\D', '', 'g'), 10)
        AND referrer_id IS DISTINCT FROM $3::uuid
      LIMIT 1`,
    [referrerName, mobileNumber, excludeReferrerId]
  );
  return result.rows[0] || null;
}

async function getReferrerConversionSummary(auth, referrerId, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `SELECT COUNT(*)::int AS total_referrals,
            COUNT(*) FILTER (WHERE contacted_at IS NOT NULL)::int AS contacted,
            COUNT(*) FILTER (WHERE appointment_booked_at IS NOT NULL)::int AS appointment_booked,
            COUNT(*) FILTER (WHERE visited_at IS NOT NULL)::int AS visited,
            COUNT(*) FILTER (WHERE surgery_advised_at IS NOT NULL)::int AS surgery_advised,
            COUNT(*) FILTER (WHERE surgery_done_at IS NOT NULL)::int AS surgery_done,
            COUNT(*) FILTER (WHERE referral_status = 'closed')::int AS closed,
            MAX(referral_date) AS last_referral_date
       FROM healthcare_referrals
      WHERE referrer_id = $1 AND is_active`,
    [referrerId]
  );
  return result.rows[0];
}

async function insertReferrer(auth, referrer, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `INSERT INTO healthcare_referrers
       (referrer_name, referrer_type, organisation_name, mobile_number, email, city, area,
        registration_number, relationship_owner_user_id, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING referrer_id`,
    [referrer.referrerName, referrer.referrerType, referrer.organisationName || null,
      referrer.mobileNumber || null, referrer.email || null, referrer.city || null, referrer.area || null,
      referrer.registrationNumber || null, referrer.relationshipOwnerUserId || null,
      referrer.notes || null, auth.userId || null]
  );
  return result.rows[0].referrer_id;
}

async function updateReferrer(auth, referrerId, referrer, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_referrers
        SET referrer_name = $2, referrer_type = $3, organisation_name = $4, mobile_number = $5,
            email = $6, city = $7, area = $8, registration_number = $9,
            relationship_owner_user_id = $10, notes = $11, updated_at = NOW()
      WHERE referrer_id = $1
      RETURNING referrer_id`,
    [referrerId, referrer.referrerName, referrer.referrerType, referrer.organisationName || null,
      referrer.mobileNumber || null, referrer.email || null, referrer.city || null, referrer.area || null,
      referrer.registrationNumber || null, referrer.relationshipOwnerUserId || null, referrer.notes || null]
  );
  return result.rowCount > 0;
}

async function updateReferrerStatus(auth, referrerId, referrerStatus, { client } = {}) {
  const result = await dbFor(auth, client).query(
    `UPDATE healthcare_referrers SET referrer_status = $2, updated_at = NOW()
      WHERE referrer_id = $1
      RETURNING referrer_id, referrer_status`,
    [referrerId, referrerStatus]
  );
  return result.rows[0] || null;
}

module.exports = {
  listReferrers,
  findReferrerById,
  findReferrerByNameAndMobile,
  getReferrerConversionSummary,
  insertReferrer,
  updateReferrer,
  updateReferrerStatus,
};
