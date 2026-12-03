/**
 * Small shared helpers for the referral services.
 */

const { upsertPatientTimelineEvent } = require('../healthcarePatientTimeline');
const { MENU_KEY, SUBMENU_KEYS, MODULE_CODES } = require('./referral.constants');

/** Runs fn(client) inside BEGIN/COMMIT on the tenant database. */
async function withTransaction(auth, fn) {
  const client = await auth.tenantPool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Turns rows carrying COUNT(*) OVER() as total_count into a page object. */
function toPage(rows, { page, pageSize }) {
  const total = rows.length ? Number(rows[0].total_count) : 0;
  return {
    items: rows.map(({ total_count: _totalCount, ...row }) => row),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

/** Percentage of part in whole, one decimal; null when whole is 0. */
function percentage(part, whole) {
  const denominator = Number(whole) || 0;
  if (!denominator) return null;
  return Math.round((Number(part || 0) / denominator) * 1000) / 10;
}

function divideMoney(amount, count) {
  const denominator = Number(count) || 0;
  if (!denominator) return null;
  return Math.round((Number(amount || 0) / denominator) * 100) / 100;
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = value instanceof Date ? value.toISOString() : String(value);
  // Prevent spreadsheet formula injection, then quote.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** columns: [[header, key], ...] */
function toCsv(rows, columns) {
  const header = columns.map(([label]) => csvCell(label)).join(',');
  const body = rows.map((row) => columns.map(([, key]) => csvCell(row[key])).join(','));
  return [header, ...body].join('\r\n');
}

const SOURCE_TYPE = 'healthcare_referral';

/**
 * Keeps the patient history in step with a referral. Engagement facts only:
 * who referred the patient and where the referral stands.
 */
async function syncReferralTimeline(db, referral) {
  if (!referral?.patient_id) return;
  const fromCamp = referral.referral_source === 'eye_camp';
  await upsertPatientTimelineEvent(db, {
    patientId: referral.patient_id,
    specialtyKey: fromCamp ? 'ophthalmology' : 'healthcare',
    moduleCode: MODULE_CODES.REFERRALS,
    menuKey: MENU_KEY,
    submenuKey: SUBMENU_KEYS.REFERRALS,
    eventType: fromCamp ? 'eye_camp_referral' : 'referral',
    title: fromCamp
      ? `Advised at eye camp${referral.camp_name ? ` · ${referral.camp_name}` : ''}`
      : `Referred by ${referral.referrer_name || 'referrer'}`,
    summary: [referral.referral_code, referral.service_category?.replace(/_/g, ' ')].filter(Boolean).join(' · '),
    status: referral.is_active === false ? 'inactive' : referral.referral_status,
    occurredAt: referral.referral_date,
    sourceType: SOURCE_TYPE,
    sourceId: referral.referral_id,
    metadata: {
      referralSource: referral.referral_source,
      referrerId: referral.referrer_id || null,
      eyeCampId: referral.eye_camp_id || null,
    },
  });
}

module.exports = {
  withTransaction,
  toPage,
  percentage,
  divideMoney,
  toCsv,
  syncReferralTimeline,
};
