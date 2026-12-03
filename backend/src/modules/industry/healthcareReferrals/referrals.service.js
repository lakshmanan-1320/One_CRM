/**
 * Referral pipeline business rules.
 *
 * received → contacted → appointment_booked → visited → surgery_advised → surgery_done
 *     └──────────────── closed (with a reason) from any open step ─────────────┘
 */

const ApiError = require('../../../common/errors/ApiError');
const { audit } = require('../../../common/services/audit.service');
const logger = require('../../../common/utils/logger');
const leadsRepository = require('../../crm/repositories/leads.repository');
const referralsRepository = require('./referrals.repository');
const referrersRepository = require('./referrers.repository');
const lookupsRepository = require('./referralLookups.repository');
const {
  AUDIT_MODULE,
  ALLOWED_STATUS_TRANSITIONS,
  STATUS_TIMESTAMP_COLUMNS,
  LEAD_SOURCE_CODES,
  SERVICE_CATEGORIES,
  PRIORITIES,
  GENDERS,
  REFERRAL_SOURCES,
  REFERRAL_STATUSES,
  CLOSED_REASONS,
} = require('./referral.constants');
const { withTransaction, toPage, syncReferralTimeline } = require('./referral.helpers');

const FOLLOW_UP_ENTITY_TYPE = 'healthcare_referral';

// ---------- Internal helpers ----------

async function requireReferral(auth, referralId, visibility, options = {}) {
  const referral = await referralsRepository.findReferralById(auth, referralId, visibility, options);
  if (!referral) throw ApiError.notFound('Referral not found.', 'REFERRAL_NOT_FOUND');
  return referral;
}

async function assertActiveUser(auth, userId, label, { client } = {}) {
  if (!userId) return;
  const activeUserIds = await lookupsRepository.findActiveUserIds(auth, [userId], { client });
  if (!activeUserIds.has(userId)) {
    throw ApiError.badRequest(`Choose an active staff member as the ${label}.`, 'INVALID_USER');
  }
}

async function assertNoOpenDuplicate(auth, { mobileNumber, serviceCategory, excludeReferralId = null }, { client } = {}) {
  const duplicate = await referralsRepository.findOpenReferralByMobile(
    auth, { mobileNumber, serviceCategory, excludeReferralId }, { client }
  );
  if (duplicate) {
    throw ApiError.conflict(
      `An open referral (${duplicate.referral_code}) already exists for this mobile number and service.`,
      'DUPLICATE_OPEN_REFERRAL',
      { referralId: duplicate.referral_id, referralCode: duplicate.referral_code }
    );
  }
}

/** Uses the chosen patient, or the single active patient with this mobile number. */
async function resolvePatientId(auth, { patientId, mobileNumber }, { client } = {}) {
  if (patientId) {
    const patient = await lookupsRepository.findPatientById(auth, patientId, { client });
    if (!patient || !patient.is_active) throw ApiError.badRequest('Choose an active patient.', 'INVALID_PATIENT');
    return patient.patient_id;
  }
  const match = await lookupsRepository.findUniquePatientByMobile(auth, mobileNumber, { client });
  return match?.patient_id || null;
}

/** Links an existing lead with this mobile number, otherwise creates one. */
async function resolveLeadId(auth, { referralSource, patientName, mobileNumber, ownerUserId, sourceDetails }, { client }) {
  const existingLead = await lookupsRepository.findLeadByMobile(auth, mobileNumber, { client });
  if (existingLead) return existingLead.lead_id;

  const sourceCode = LEAD_SOURCE_CODES[referralSource];
  const sourceId = await lookupsRepository.findLeadSourceIdByCode(auth, sourceCode, { client });
  const created = await leadsRepository.createLead(auth, {
    name: patientName,
    phone: mobileNumber,
    sourceId,
    source: sourceCode,
    ownerUserId,
    captureMethod: referralSource === 'eye_camp' ? 'eye_camp' : 'referral',
    sourceDetails,
  }, { client });
  return created.rows[0].lead_id;
}

async function recordStatusChange(auth, client, referral, { newStatus, changeSource, changeNote, closedReason, closedRemarks, appointmentId }) {
  await referralsRepository.updateReferralStatus(auth, referral.referral_id, {
    referralStatus: newStatus,
    timestampColumn: STATUS_TIMESTAMP_COLUMNS[newStatus] || null,
    closedReason,
    closedRemarks,
    appointmentId,
  }, { client });
  await referralsRepository.insertStatusHistory(auth, {
    referralId: referral.referral_id,
    previousStatus: referral.referral_status,
    newStatus,
    changeSource,
    changeNote: changeNote || null,
  }, { client });
}

async function reloadAndSyncTimeline(auth, client, referralId) {
  const referral = await referralsRepository.findReferralById(auth, referralId, null, { client });
  await syncReferralTimeline(client, referral);
  return referral;
}

// ---------- Queries ----------

/** Everything the referral form and filters need in one call. */
async function getReferralFormOptions(auth) {
  const [referrers, users] = await Promise.all([
    lookupsRepository.listActiveReferrerOptions(auth),
    lookupsRepository.listActiveUserOptions(auth),
  ]);
  return {
    referrers,
    users,
    serviceCategories: SERVICE_CATEGORIES,
    priorities: PRIORITIES,
    genders: GENDERS,
    referralSources: REFERRAL_SOURCES,
    referralStatuses: REFERRAL_STATUSES,
    closedReasons: CLOSED_REASONS,
    allowedStatusTransitions: ALLOWED_STATUS_TRANSITIONS,
  };
}

async function listReferrals(auth, filters, visibility) {
  const rows = await referralsRepository.listReferrals(auth, filters, visibility);
  return toPage(rows, filters);
}

async function getReferral(auth, referralId, visibility) {
  const referral = await requireReferral(auth, referralId, visibility);
  const [statusHistory, followUps] = await Promise.all([
    referralsRepository.listStatusHistory(auth, referralId),
    lookupsRepository.listFollowUpsForEntity(auth, FOLLOW_UP_ENTITY_TYPE, referralId),
  ]);
  return { ...referral, statusHistory, followUps };
}

// ---------- Create ----------

/**
 * Shared by referrer referrals and eye-camp referrals. Must run inside a
 * transaction (client is required).
 */
async function createReferralRecord(auth, client, referral) {
  await assertNoOpenDuplicate(auth, referral, { client });

  const patientId = await resolvePatientId(auth, referral, { client });
  const leadId = await resolveLeadId(auth, {
    referralSource: referral.referralSource,
    patientName: referral.patientName,
    mobileNumber: referral.mobileNumber,
    ownerUserId: referral.assignedToUserId,
    sourceDetails: {
      referralSource: referral.referralSource,
      referrerId: referral.referrerId || null,
      eyeCampId: referral.eyeCampId || null,
    },
  }, { client });

  const inserted = await referralsRepository.insertReferral(auth, { ...referral, patientId, leadId }, { client });
  await referralsRepository.insertStatusHistory(auth, {
    referralId: inserted.referral_id,
    previousStatus: null,
    newStatus: inserted.referral_status,
    changeSource: referral.referralSource === 'eye_camp' ? 'system' : 'manual',
    changeNote: referral.referralSource === 'eye_camp' ? 'Created from eye camp registration' : null,
  }, { client });

  return reloadAndSyncTimeline(auth, client, inserted.referral_id);
}

async function createReferral(auth, data) {
  const referrer = await referrersRepository.findReferrerById(auth, data.referrerId);
  if (!referrer) throw ApiError.badRequest('Choose a valid referrer.', 'INVALID_REFERRER');
  if (referrer.referrer_status !== 'active') {
    throw ApiError.badRequest('This referrer is inactive. Activate the referrer before adding referrals.', 'REFERRER_INACTIVE');
  }

  const assignedToUserId = data.assignedToUserId || referrer.relationship_owner_user_id || auth.userId || null;
  if (data.assignedToUserId) await assertActiveUser(auth, data.assignedToUserId, 'coordinator');

  const referral = await withTransaction(auth, (client) => createReferralRecord(auth, client, {
    ...data,
    referralSource: 'referrer',
    assignedToUserId,
  }));

  await audit(auth, 'create', AUDIT_MODULE, 'healthcare_referral', referral.referral_id, {
    referralCode: referral.referral_code, referrerId: referral.referrer_id,
  });
  return referral;
}

/**
 * Called by the eye-camp service when an attendee is advised to visit the
 * hospital and has agreed to be contacted. Runs inside the caller's transaction.
 */
async function createReferralFromCampRegistration(auth, client, { camp, registration }) {
  const referral = await createReferralRecord(auth, client, {
    referralSource: 'eye_camp',
    eyeCampId: camp.eye_camp_id,
    campRegistrationId: registration.camp_registration_id,
    patientName: registration.attendee_name,
    mobileNumber: registration.mobile_number || registration.guardian_mobile_number,
    age: registration.age,
    gender: registration.gender,
    serviceCategory: registration.advised_service_category,
    referralPriority: registration.advice_priority,
    // Passed through as read: node-pg sends a Date in local time, so ::date keeps the same day.
    referralDate: camp.camp_date,
    referralNotes: null,
    assignedToUserId: camp.coordinator_user_id || auth.userId || null,
  });
  await audit(auth, 'create', AUDIT_MODULE, 'healthcare_referral', referral.referral_id, {
    referralCode: referral.referral_code, eyeCampId: camp.eye_camp_id,
  });
  return referral;
}

// ---------- Update ----------

async function updateReferral(auth, referralId, data, visibility) {
  const current = await requireReferral(auth, referralId, visibility);
  if (!current.is_active) throw ApiError.badRequest('Reactivate this referral before editing it.', 'REFERRAL_INACTIVE');
  if (data.assignedToUserId && data.assignedToUserId !== current.assigned_to_user_id) {
    await assertActiveUser(auth, data.assignedToUserId, 'coordinator');
  }
  if (!['surgery_done', 'closed'].includes(current.referral_status)) {
    await assertNoOpenDuplicate(auth, {
      mobileNumber: data.mobileNumber, serviceCategory: data.serviceCategory, excludeReferralId: referralId,
    });
  }

  const referral = await withTransaction(auth, async (client) => {
    await referralsRepository.updateReferralDetails(auth, referralId, data, { client });
    return reloadAndSyncTimeline(auth, client, referralId);
  });
  await audit(auth, 'update', AUDIT_MODULE, 'healthcare_referral', referralId, { referralCode: referral.referral_code });
  return referral;
}

async function changeReferralStatus(auth, referralId, data, visibility) {
  const referral = await withTransaction(auth, async (client) => {
    const current = await requireReferral(auth, referralId, visibility, { client, forUpdate: true });
    if (!current.is_active) throw ApiError.badRequest('Reactivate this referral before changing its status.', 'REFERRAL_INACTIVE');

    const allowed = ALLOWED_STATUS_TRANSITIONS[current.referral_status] || [];
    if (!allowed.includes(data.referralStatus)) {
      throw ApiError.badRequest(
        `A referral that is "${current.referral_status.replace(/_/g, ' ')}" cannot move to "${data.referralStatus.replace(/_/g, ' ')}".`,
        'INVALID_REFERRAL_STATUS_CHANGE',
        { currentStatus: current.referral_status, allowedStatuses: allowed }
      );
    }

    await recordStatusChange(auth, client, current, {
      newStatus: data.referralStatus,
      changeSource: 'manual',
      changeNote: data.changeNote,
      closedReason: data.closedReason,
      closedRemarks: data.closedRemarks,
    });
    return reloadAndSyncTimeline(auth, client, referralId);
  });

  await audit(auth, 'status_change', AUDIT_MODULE, 'healthcare_referral', referralId, {
    referralCode: referral.referral_code, referralStatus: referral.referral_status,
  });
  return referral;
}

async function linkReferralPatient(auth, referralId, patientId, visibility) {
  await requireReferral(auth, referralId, visibility);
  const patient = await lookupsRepository.findPatientById(auth, patientId);
  if (!patient || !patient.is_active) throw ApiError.badRequest('Choose an active patient.', 'INVALID_PATIENT');

  const referral = await withTransaction(auth, async (client) => {
    await referralsRepository.linkReferralPatient(auth, referralId, patientId, { client });
    return reloadAndSyncTimeline(auth, client, referralId);
  });
  await audit(auth, 'link_patient', AUDIT_MODULE, 'healthcare_referral', referralId, { patientId });
  return referral;
}

async function scheduleReferralFollowUp(auth, referralId, data, visibility) {
  const referral = await requireReferral(auth, referralId, visibility);
  if (['surgery_done', 'closed'].includes(referral.referral_status) || !referral.is_active) {
    throw ApiError.badRequest('Follow-ups can only be scheduled for open referrals.', 'REFERRAL_NOT_OPEN');
  }
  const ownerUserId = data.ownerUserId || referral.assigned_to_user_id || auth.userId;
  await assertActiveUser(auth, ownerUserId, 'follow-up owner');

  const followUp = await lookupsRepository.insertFollowUp(auth, {
    ownerUserId,
    entityType: FOLLOW_UP_ENTITY_TYPE,
    entityId: referralId,
    scheduledAt: data.scheduledAt,
    channel: data.channel,
    priority: data.priority,
    notes: data.notes || `Follow up referral ${referral.referral_code} – ${referral.patient_name}`,
  });
  await audit(auth, 'create', AUDIT_MODULE, 'follow_up', followUp.follow_up_id, { referralId });
  return followUp;
}

async function setReferralOutcomeShared(auth, referralId, outcomeShared, visibility) {
  const referral = await requireReferral(auth, referralId, visibility);
  if (referral.referral_source !== 'referrer') {
    throw ApiError.badRequest('Only referrals sent by a referrer have an outcome to share.', 'NOT_A_REFERRER_REFERRAL');
  }
  if (outcomeShared && referral.referral_status === 'received') {
    throw ApiError.badRequest('Contact the patient before sharing an outcome with the referrer.', 'NO_OUTCOME_YET');
  }
  const updated = await referralsRepository.updateOutcomeShared(auth, referralId, outcomeShared);
  await audit(auth, 'update', AUDIT_MODULE, 'healthcare_referral', referralId, { outcomeShared });
  return updated;
}

async function setReferralActive(auth, referralId, isActive, visibility) {
  await requireReferral(auth, referralId, visibility);
  const referral = await withTransaction(auth, async (client) => {
    await referralsRepository.updateReferralActive(auth, referralId, isActive, { client });
    return reloadAndSyncTimeline(auth, client, referralId);
  });
  await audit(auth, isActive ? 'activate' : 'deactivate', AUDIT_MODULE, 'healthcare_referral', referralId);
  return { referralId: referral.referral_id, isActive: referral.is_active };
}

// ---------- Appointment hook ----------

// Appointment status → referral status it implies.
const APPOINTMENT_STATUS_TO_REFERRAL_STATUS = {
  scheduled: 'appointment_booked',
  completed: 'visited',
};

/**
 * Moves open referrals forward when a linked patient's appointment is booked
 * or completed. Never throws: an appointment must save even if this fails.
 */
async function syncReferralsFromAppointment(auth, appointmentId) {
  if (!appointmentId || !auth?.tenantPool) return;

  try {
    const appointment = await lookupsRepository.findAppointmentById(auth, appointmentId);
    const targetStatus = APPOINTMENT_STATUS_TO_REFERRAL_STATUS[appointment?.status];
    if (!targetStatus || !appointment.patient_id) return;

    await withTransaction(auth, async (client) => {
      const referrals = await referralsRepository.findOpenReferralsForPatient(auth, appointment.patient_id, { client });
      for (const referral of referrals) {
        const allowed = ALLOWED_STATUS_TRANSITIONS[referral.referral_status] || [];
        if (!allowed.includes(targetStatus)) continue;
        await recordStatusChange(auth, client, referral, {
          newStatus: targetStatus,
          changeSource: 'appointment',
          changeNote: `Updated from appointment ${appointment.appointment_code || appointment.appointment_id}`,
          appointmentId: appointment.appointment_id,
        });
        await reloadAndSyncTimeline(auth, client, referral.referral_id);
      }
    });
  } catch (err) {
    logger.error('[healthcareReferrals] Could not update referrals from appointment', appointmentId, err.message);
  }
}

module.exports = {
  getReferralFormOptions,
  listReferrals,
  getReferral,
  createReferral,
  createReferralFromCampRegistration,
  updateReferral,
  changeReferralStatus,
  linkReferralPatient,
  scheduleReferralFollowUp,
  setReferralOutcomeShared,
  setReferralActive,
  syncReferralsFromAppointment,
};
