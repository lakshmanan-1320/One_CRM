/**
 * Eye camp planning, attendee registration and camp-to-hospital hand-off.
 *
 * An attendee becomes a referral (and a lead) only when they were advised to
 * visit the hospital AND agreed to be contacted AND gave a mobile number.
 */

const ApiError = require('../../../common/errors/ApiError');
const { audit } = require('../../../common/services/audit.service');
const eyeCampsRepository = require('./eyeCamps.repository');
const referrersRepository = require('./referrers.repository');
const lookupsRepository = require('./referralLookups.repository');
const referralsService = require('./referrals.service');
const { campRegistrationSchema } = require('./referral.validation');
const {
  AUDIT_MODULE,
  ALLOWED_CAMP_STATUS_TRANSITIONS,
  EYE_CAMP_TYPES,
  EYE_CAMP_STATUSES,
  EYE_CAMP_STAFF_ROLES,
  SERVICE_CATEGORIES,
  PRIORITIES,
  GENDERS,
  MAX_CAMP_IMPORT_ROWS,
} = require('./referral.constants');
const { withTransaction, toPage, percentage, divideMoney } = require('./referral.helpers');

// Why an attendee did or did not become a referral.
const REFERRAL_OUTCOMES = {
  CREATED: 'referral_created',
  LINKED_EXISTING: 'linked_to_open_referral',
  ALREADY_LINKED: 'already_linked',
  NOT_ADVISED: 'hospital_visit_not_advised',
  NO_CONSENT: 'no_contact_consent',
  NO_MOBILE: 'no_mobile_number',
};

// ---------- Internal helpers ----------

async function requireEyeCamp(auth, eyeCampId, options = {}) {
  const camp = await eyeCampsRepository.findEyeCampById(auth, eyeCampId, options);
  if (!camp) throw ApiError.notFound('Eye camp not found.', 'EYE_CAMP_NOT_FOUND');
  return camp;
}

function assertCampAcceptsChanges(camp) {
  if (camp.camp_status === 'cancelled') {
    throw ApiError.badRequest('This eye camp was cancelled and can no longer be changed.', 'EYE_CAMP_CANCELLED');
  }
}

async function validateCampReferences(auth, data) {
  if (data.partnerReferrerId) {
    const partner = await referrersRepository.findReferrerById(auth, data.partnerReferrerId);
    if (!partner) throw ApiError.badRequest('Choose a valid partner.', 'INVALID_PARTNER_REFERRER');
  }
  if (data.coordinatorUserId) {
    const activeUserIds = await lookupsRepository.findActiveUserIds(auth, [data.coordinatorUserId]);
    if (!activeUserIds.has(data.coordinatorUserId)) {
      throw ApiError.badRequest('Choose an active staff member as the camp coordinator.', 'INVALID_USER');
    }
  }
}

function referralBlocker(registration) {
  if (!registration.hospital_visit_advised) return REFERRAL_OUTCOMES.NOT_ADVISED;
  if (!registration.contact_consent) return REFERRAL_OUTCOMES.NO_CONSENT;
  if (!registration.mobile_number && !registration.guardian_mobile_number) return REFERRAL_OUTCOMES.NO_MOBILE;
  return null;
}

/**
 * Creates the referral for a saved registration when it qualifies.
 * Runs inside the caller's transaction.
 */
async function handOffToReferral(auth, client, camp, campRegistrationId) {
  const registration = await eyeCampsRepository.findCampRegistrationById(
    auth, camp.eye_camp_id, campRegistrationId, { client }
  );
  if (registration.referral_id) return { referralOutcome: REFERRAL_OUTCOMES.ALREADY_LINKED, registration };

  const blocker = referralBlocker(registration);
  if (blocker) return { referralOutcome: blocker, registration };

  let referralOutcome = REFERRAL_OUTCOMES.CREATED;
  let referralId;
  try {
    const referral = await referralsService.createReferralFromCampRegistration(auth, client, { camp, registration });
    referralId = referral.referral_id;
  } catch (err) {
    // The attendee already has an open referral for this service: link it
    // rather than creating a second one.
    if (err instanceof ApiError && err.code === 'DUPLICATE_OPEN_REFERRAL') {
      referralId = err.details.referralId;
      referralOutcome = REFERRAL_OUTCOMES.LINKED_EXISTING;
    } else {
      throw err;
    }
  }

  await eyeCampsRepository.linkRegistrationReferral(auth, campRegistrationId, referralId, { client });
  const linked = await eyeCampsRepository.findCampRegistrationById(auth, camp.eye_camp_id, campRegistrationId, { client });
  return { referralOutcome, registration: linked };
}

async function assertNotDuplicateRegistration(auth, eyeCampId, data, excludeRegistrationId = null, { client } = {}) {
  const duplicate = await eyeCampsRepository.findDuplicateRegistration(auth, {
    eyeCampId,
    attendeeName: data.attendeeName,
    mobileNumber: data.mobileNumber,
    excludeRegistrationId,
  }, { client });
  if (duplicate) {
    throw ApiError.conflict(
      `This attendee is already registered for the camp (${duplicate.camp_registration_code}).`,
      'DUPLICATE_CAMP_REGISTRATION',
      { campRegistrationId: duplicate.camp_registration_id }
    );
  }
}

// ---------- Camps ----------

/** Everything the camp and registration forms need in one call. */
async function getEyeCampFormOptions(auth) {
  const [partners, users, doctors] = await Promise.all([
    lookupsRepository.listActiveReferrerOptions(auth),
    lookupsRepository.listActiveUserOptions(auth),
    lookupsRepository.listActiveDoctorOptions(auth),
  ]);
  return {
    partners,
    users,
    doctors,
    campTypes: EYE_CAMP_TYPES,
    campStatuses: EYE_CAMP_STATUSES,
    allowedStatusTransitions: ALLOWED_CAMP_STATUS_TRANSITIONS,
    staffRoles: EYE_CAMP_STAFF_ROLES,
    serviceCategories: SERVICE_CATEGORIES,
    advicePriorities: PRIORITIES,
    genders: GENDERS,
    maxImportRows: MAX_CAMP_IMPORT_ROWS,
  };
}

async function listEyeCamps(auth, filters) {
  const rows = await eyeCampsRepository.listEyeCamps(auth, filters);
  return toPage(rows, filters);
}

async function getEyeCamp(auth, eyeCampId) {
  const camp = await requireEyeCamp(auth, eyeCampId);
  const [staff, summary] = await Promise.all([
    eyeCampsRepository.listEyeCampStaff(auth, eyeCampId),
    eyeCampsRepository.getEyeCampSummary(auth, eyeCampId),
  ]);
  return {
    ...camp,
    staff,
    summary: {
      ...summary,
      hospitalVisitRate: percentage(summary.visited, summary.hospital_visit_advised),
      costPerRegistration: divideMoney(camp.camp_cost, summary.registrations),
      costPerSurgery: divideMoney(camp.camp_cost, summary.surgery_done),
    },
  };
}

async function createEyeCamp(auth, data) {
  await validateCampReferences(auth, data);
  const eyeCampId = await eyeCampsRepository.insertEyeCamp(auth, {
    ...data,
    coordinatorUserId: data.coordinatorUserId || auth.userId || null,
  });
  await audit(auth, 'create', AUDIT_MODULE, 'healthcare_eye_camp', eyeCampId, { campName: data.campName });
  return getEyeCamp(auth, eyeCampId);
}

async function updateEyeCamp(auth, eyeCampId, data) {
  const camp = await requireEyeCamp(auth, eyeCampId);
  assertCampAcceptsChanges(camp);
  await validateCampReferences(auth, data);
  await eyeCampsRepository.updateEyeCamp(auth, eyeCampId, data);
  await audit(auth, 'update', AUDIT_MODULE, 'healthcare_eye_camp', eyeCampId, { campName: data.campName });
  return getEyeCamp(auth, eyeCampId);
}

async function changeEyeCampStatus(auth, eyeCampId, data) {
  const updated = await withTransaction(auth, async (client) => {
    const camp = await requireEyeCamp(auth, eyeCampId, { client, forUpdate: true });
    const allowed = ALLOWED_CAMP_STATUS_TRANSITIONS[camp.camp_status] || [];
    if (!allowed.includes(data.campStatus)) {
      throw ApiError.badRequest(
        `A ${camp.camp_status} camp cannot be marked ${data.campStatus}.`,
        'INVALID_EYE_CAMP_STATUS_CHANGE',
        { currentStatus: camp.camp_status, allowedStatuses: allowed }
      );
    }
    return eyeCampsRepository.updateEyeCampStatus(auth, eyeCampId, data, { client });
  });
  await audit(auth, 'status_change', AUDIT_MODULE, 'healthcare_eye_camp', eyeCampId, { campStatus: updated.camp_status });
  return { eyeCampId: updated.eye_camp_id, campStatus: updated.camp_status, cancellationReason: updated.cancellation_reason };
}

async function replaceEyeCampStaff(auth, eyeCampId, staff) {
  const camp = await requireEyeCamp(auth, eyeCampId);
  assertCampAcceptsChanges(camp);

  // One row per person: the last role given for a user/doctor wins.
  const uniqueStaff = [...new Map(staff.map((member) =>
    [member.userId ? `user:${member.userId}` : `doctor:${member.doctorId}`, member])).values()];

  const [activeUserIds, activeDoctorIds] = await Promise.all([
    lookupsRepository.findActiveUserIds(auth, uniqueStaff.map((member) => member.userId)),
    lookupsRepository.findActiveDoctorIds(auth, uniqueStaff.map((member) => member.doctorId)),
  ]);
  const invalid = uniqueStaff.find((member) =>
    (member.userId && !activeUserIds.has(member.userId)) || (member.doctorId && !activeDoctorIds.has(member.doctorId)));
  if (invalid) throw ApiError.badRequest('Choose only active staff members and doctors for the camp.', 'INVALID_CAMP_STAFF');

  await withTransaction(auth, (client) => eyeCampsRepository.replaceEyeCampStaff(auth, eyeCampId, uniqueStaff, { client }));
  await audit(auth, 'update', AUDIT_MODULE, 'healthcare_eye_camp_staff', eyeCampId, { staffCount: uniqueStaff.length });
  return eyeCampsRepository.listEyeCampStaff(auth, eyeCampId);
}

// ---------- Registrations ----------

async function listCampRegistrations(auth, eyeCampId, filters) {
  await requireEyeCamp(auth, eyeCampId);
  const rows = await eyeCampsRepository.listCampRegistrations(auth, eyeCampId, filters);
  return toPage(rows, filters);
}

async function addCampRegistration(auth, eyeCampId, data) {
  const camp = await requireEyeCamp(auth, eyeCampId);
  assertCampAcceptsChanges(camp);
  await assertNotDuplicateRegistration(auth, eyeCampId, data);

  const result = await withTransaction(auth, async (client) => {
    const inserted = await eyeCampsRepository.insertCampRegistration(auth, eyeCampId, data, { client });
    return handOffToReferral(auth, client, camp, inserted.camp_registration_id);
  });
  await audit(auth, 'create', AUDIT_MODULE, 'healthcare_eye_camp_registration', result.registration.camp_registration_id, {
    eyeCampId, referralOutcome: result.referralOutcome,
  });
  return result;
}

async function updateCampRegistration(auth, eyeCampId, campRegistrationId, data) {
  const camp = await requireEyeCamp(auth, eyeCampId);
  assertCampAcceptsChanges(camp);
  const current = await eyeCampsRepository.findCampRegistrationById(auth, eyeCampId, campRegistrationId);
  if (!current || !current.is_active) throw ApiError.notFound('Camp registration not found.', 'CAMP_REGISTRATION_NOT_FOUND');
  if (current.referral_id && !data.hospitalVisitAdvised) {
    throw ApiError.badRequest(
      `This attendee already has referral ${current.referral_code}. Close that referral instead of removing the hospital-visit advice.`,
      'REGISTRATION_HAS_REFERRAL'
    );
  }
  await assertNotDuplicateRegistration(auth, eyeCampId, data, campRegistrationId);

  const result = await withTransaction(auth, async (client) => {
    await eyeCampsRepository.updateCampRegistration(auth, campRegistrationId, data, { client });
    return handOffToReferral(auth, client, camp, campRegistrationId);
  });
  await audit(auth, 'update', AUDIT_MODULE, 'healthcare_eye_camp_registration', campRegistrationId, {
    eyeCampId, referralOutcome: result.referralOutcome,
  });
  return result;
}

/**
 * Bulk import (camps are often recorded on paper or a spreadsheet first).
 * Each row is validated and saved on its own savepoint, so one bad row does
 * not stop the rest.
 */
async function importCampRegistrations(auth, eyeCampId, rows) {
  const camp = await requireEyeCamp(auth, eyeCampId);
  assertCampAcceptsChanges(camp);

  const summary = { created: 0, referralsCreated: 0, skipped: [], failed: [] };

  await withTransaction(auth, async (client) => {
    for (let index = 0; index < rows.length; index += 1) {
      const rowNumber = index + 1;
      const parsed = campRegistrationSchema.safeParse(rows[index]);
      if (!parsed.success) {
        summary.failed.push({
          rowNumber,
          errors: parsed.error.issues.map((issue) => `${issue.path.join('.') || 'row'}: ${issue.message}`),
        });
        continue;
      }

      await client.query('SAVEPOINT camp_registration_row');
      try {
        await assertNotDuplicateRegistration(auth, eyeCampId, parsed.data, null, { client });
        const inserted = await eyeCampsRepository.insertCampRegistration(auth, eyeCampId, parsed.data, { client });
        const { referralOutcome } = await handOffToReferral(auth, client, camp, inserted.camp_registration_id);
        await client.query('RELEASE SAVEPOINT camp_registration_row');
        summary.created += 1;
        if (referralOutcome === REFERRAL_OUTCOMES.CREATED) summary.referralsCreated += 1;
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT camp_registration_row');
        if (err instanceof ApiError && err.status < 500) {
          const target = err.code === 'DUPLICATE_CAMP_REGISTRATION' ? summary.skipped : summary.failed;
          target.push({ rowNumber, errors: [err.message] });
        } else {
          throw err;
        }
      }
    }
  });

  await audit(auth, 'import', AUDIT_MODULE, 'healthcare_eye_camp_registration', eyeCampId, {
    created: summary.created, skipped: summary.skipped.length, failed: summary.failed.length,
  });
  return summary;
}

module.exports = {
  REFERRAL_OUTCOMES,
  getEyeCampFormOptions,
  listEyeCamps,
  getEyeCamp,
  createEyeCamp,
  updateEyeCamp,
  changeEyeCampStatus,
  replaceEyeCampStaff,
  listCampRegistrations,
  addCampRegistration,
  updateCampRegistration,
  importCampRegistrations,
};
