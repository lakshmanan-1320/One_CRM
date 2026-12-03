const ApiError = require('../../../common/errors/ApiError');
const { audit } = require('../../../common/services/audit.service');
const referrersRepository = require('./referrers.repository');
const lookupsRepository = require('./referralLookups.repository');
const { AUDIT_MODULE } = require('./referral.constants');
const { toPage, percentage } = require('./referral.helpers');

async function requireReferrer(auth, referrerId) {
  const referrer = await referrersRepository.findReferrerById(auth, referrerId);
  if (!referrer) throw ApiError.notFound('Referrer not found.', 'REFERRER_NOT_FOUND');
  return referrer;
}

async function validateReferrer(auth, data, excludeReferrerId = null) {
  if (data.relationshipOwnerUserId) {
    const activeUserIds = await lookupsRepository.findActiveUserIds(auth, [data.relationshipOwnerUserId]);
    if (!activeUserIds.has(data.relationshipOwnerUserId)) {
      throw ApiError.badRequest('Choose an active staff member as the relationship owner.', 'INVALID_USER');
    }
  }
  const duplicate = await referrersRepository.findReferrerByNameAndMobile(auth, {
    referrerName: data.referrerName, mobileNumber: data.mobileNumber, excludeReferrerId,
  });
  if (duplicate) {
    throw ApiError.conflict(
      `${duplicate.referrer_name} (${duplicate.referrer_code}) is already registered with this mobile number.`,
      'DUPLICATE_REFERRER',
      { referrerId: duplicate.referrer_id }
    );
  }
}

async function listReferrers(auth, filters) {
  const rows = await referrersRepository.listReferrers(auth, filters);
  return toPage(rows, filters);
}

async function getReferrer(auth, referrerId) {
  const referrer = await requireReferrer(auth, referrerId);
  const summary = await referrersRepository.getReferrerConversionSummary(auth, referrerId);
  return {
    ...referrer,
    conversion: {
      ...summary,
      visitRate: percentage(summary.visited, summary.total_referrals),
      surgeryRate: percentage(summary.surgery_done, summary.total_referrals),
    },
  };
}

async function createReferrer(auth, data) {
  await validateReferrer(auth, data);
  const referrerId = await referrersRepository.insertReferrer(auth, data);
  await audit(auth, 'create', AUDIT_MODULE, 'healthcare_referrer', referrerId, { referrerName: data.referrerName });
  return referrersRepository.findReferrerById(auth, referrerId);
}

async function updateReferrer(auth, referrerId, data) {
  await requireReferrer(auth, referrerId);
  await validateReferrer(auth, data, referrerId);
  await referrersRepository.updateReferrer(auth, referrerId, data);
  await audit(auth, 'update', AUDIT_MODULE, 'healthcare_referrer', referrerId, { referrerName: data.referrerName });
  return referrersRepository.findReferrerById(auth, referrerId);
}

async function setReferrerStatus(auth, referrerId, referrerStatus) {
  const updated = await referrersRepository.updateReferrerStatus(auth, referrerId, referrerStatus);
  if (!updated) throw ApiError.notFound('Referrer not found.', 'REFERRER_NOT_FOUND');
  await audit(auth, 'status_change', AUDIT_MODULE, 'healthcare_referrer', referrerId, { referrerStatus });
  return { referrerId: updated.referrer_id, referrerStatus: updated.referrer_status };
}

module.exports = {
  listReferrers,
  getReferrer,
  createReferrer,
  updateReferrer,
  setReferrerStatus,
};
