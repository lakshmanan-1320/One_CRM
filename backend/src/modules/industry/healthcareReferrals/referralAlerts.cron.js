/**
 * Background job: Referral & Eye Camp alerts.
 *
 *  1. A referral still "received" (nobody has contacted the patient) after
 *     FIRST_CONTACT_ALERT_HOURS → alert its coordinator once.
 *  2. An eye camp happening tomorrow → remind the coordinator and camp staff once.
 *
 * Alerts go through the shared in-app notifications (bell + realtime).
 * Each record is alerted only once (overdue_alerted_at / reminder_sent_at).
 */

const { resolveById } = require('../../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../../infrastructure/tenant/TenantConnectionManager');
const notificationsService = require('../../notifications/notifications.service');
const logger = require('../../../common/utils/logger');
const alertsRepository = require('./referralAlerts.repository');
const { MODULE_CODES, FIRST_CONTACT_ALERT_HOURS } = require('./referral.constants');

const NOTIFICATION_MODULE = 'healthcare_referrals';

let intervalId = null;
let startupTimeoutId = null;
let isProcessing = false;

async function tenantPool(tenantId) {
  return getTenantPool(tenantId, await resolveById(tenantId));
}

async function inTransaction(pool, fn) {
  const client = await pool.connect();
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

/** Notifications are sent before COMMIT so a failed send is retried next run. */
async function alertReferralsAwaitingContact(tenantId, pool) {
  return inTransaction(pool, async (client) => {
    const referrals = await alertsRepository.claimReferralsAwaitingContact(client, {
      referrerHours: FIRST_CONTACT_ALERT_HOURS.referrer,
      eyeCampHours: FIRST_CONTACT_ALERT_HOURS.eye_camp,
    });

    const notifications = referrals
      .filter((referral) => referral.alert_user_id)
      .map((referral) => ({
        recipient_type: 'tenant_user',
        recipient_id: referral.alert_user_id,
        tenant_id: tenantId,
        module: NOTIFICATION_MODULE,
        notification_type: 'REFERRAL_AWAITING_CONTACT',
        title: 'Referral waiting for first call',
        message: `${referral.patient_name} (${referral.referral_code}) has not been contacted yet.`,
        action_url: `/module/healthcare/referrals?referralId=${referral.referral_id}`,
        entity_type: 'healthcare_referral',
        entity_id: referral.referral_id,
        metadata: { referralSource: referral.referral_source },
      }));

    await notificationsService.createBatchGenericNotifications(notifications);
    for (const referral of referrals) {
      await alertsRepository.markReferralAlerted(client, referral.referral_id);
    }
    return referrals.length;
  });
}

async function remindCampsDueTomorrow(tenantId, pool) {
  return inTransaction(pool, async (client) => {
    const camps = await alertsRepository.claimCampsDueTomorrow(client);
    const notifications = [];

    for (const camp of camps) {
      const staffUserIds = await alertsRepository.listCampStaffUserIds(client, camp.eye_camp_id);
      const recipients = new Set([camp.coordinator_user_id, ...staffUserIds].filter(Boolean));
      const startsAt = camp.start_time ? ` at ${camp.start_time.slice(0, 5)}` : '';
      for (const userId of recipients) {
        notifications.push({
          recipient_type: 'tenant_user',
          recipient_id: userId,
          tenant_id: tenantId,
          module: NOTIFICATION_MODULE,
          notification_type: 'EYE_CAMP_TOMORROW',
          title: 'Eye camp tomorrow',
          message: `${camp.camp_name} (${camp.eye_camp_code}) is tomorrow${startsAt} at ${camp.venue_name}.`,
          action_url: `/module/healthcare/ophthalmology/eye-camps?eyeCampId=${camp.eye_camp_id}`,
          entity_type: 'healthcare_eye_camp',
          entity_id: camp.eye_camp_id,
          metadata: {},
        });
      }
    }

    await notificationsService.createBatchGenericNotifications(notifications);
    for (const camp of camps) {
      await alertsRepository.markCampReminded(client, camp.eye_camp_id);
    }
    return camps.length;
  });
}

async function processReferralAlerts() {
  if (isProcessing) return { skipped: true };
  isProcessing = true;
  const summary = { referralsAlerted: 0, campsReminded: 0, failedTenants: 0 };

  try {
    const [referralTenantIds, campTenantIds] = await Promise.all([
      alertsRepository.listTenantIdsWithModules([MODULE_CODES.REFERRALS]),
      alertsRepository.listTenantIdsWithModules([MODULE_CODES.EYE_CAMPS]),
    ]);
    const campTenants = new Set(campTenantIds);

    for (const tenantId of new Set([...referralTenantIds, ...campTenantIds])) {
      try {
        const pool = await tenantPool(tenantId);
        if (referralTenantIds.includes(tenantId)) {
          summary.referralsAlerted += await alertReferralsAwaitingContact(tenantId, pool);
        }
        if (campTenants.has(tenantId)) {
          summary.campsReminded += await remindCampsDueTomorrow(tenantId, pool);
        }
      } catch (err) {
        summary.failedTenants += 1;
        logger.warn(`[ReferralAlertsCron] Tenant ${tenantId} skipped: ${err.message}`);
      }
    }
  } catch (err) {
    logger.error('[ReferralAlertsCron] Run failed:', err.message);
  } finally {
    isProcessing = false;
  }
  return summary;
}

function startReferralAlertsCron(intervalMs = 30 * 60 * 1000) {
  if (intervalId) return;
  logger.info(`[ReferralAlertsCron] Background worker initialized (interval: ${intervalMs / 1000}s)`);
  startupTimeoutId = setTimeout(() => { processReferralAlerts().catch(() => {}); }, 20000);
  intervalId = setInterval(() => { processReferralAlerts().catch(() => {}); }, intervalMs);
}

function stopReferralAlertsCron() {
  if (startupTimeoutId) clearTimeout(startupTimeoutId);
  if (intervalId) clearInterval(intervalId);
  startupTimeoutId = null;
  intervalId = null;
}

module.exports = {
  processReferralAlerts,
  startReferralAlertsCron,
  stopReferralAlertsCron,
};
