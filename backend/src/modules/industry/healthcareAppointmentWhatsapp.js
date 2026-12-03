const masterDb = require('../../infrastructure/masterDb');
const { resolveById } = require('../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../infrastructure/tenant/TenantConnectionManager');
const whatsapp = require('../platform/whatsapp/whatsapp.service');

const INTERVAL_MS = Number(process.env.HEALTHCARE_APPOINTMENT_WHATSAPP_INTERVAL_MS) || 60_000;
let timer = null;
let processing = false;

async function scheduleForAppointment(pool, { appointmentId, startsAt, status = 'scheduled', consentConfirmed, refreshConfirmation = false }) {
  if (!consentConfirmed || status !== 'scheduled') {
    await pool.query(`UPDATE healthcare_appointment_whatsapp_notifications
      SET status='cancelled',updated_at=NOW() WHERE appointment_id=$1 AND status IN ('queued','processing')`, [appointmentId]);
    return 0;
  }
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) throw new Error('Appointment date/time is invalid.');
  const configResult = await pool.query(`SELECT event_key,reminder_hours FROM healthcare_whatsapp_reminder_configs
    WHERE event_key IN ('appointment_confirmation','appointment_reminder') AND is_active=true`);
  const configs = new Map(configResult.rows.map(row => [row.event_key,row]));
  const notifications = [];
  if (configs.has('appointment_confirmation')) notifications.push({ type:'confirmation', time:Date.now(), due:true });
  for (const hours of configs.get('appointment_reminder')?.reminder_hours || []) {
    const time=start.getTime()-Number(hours)*60*60*1000;
    notifications.push({type:`reminder_${hours}h`,time,due:time>Date.now()});
  }
  const configuredTypes=notifications.map(item=>item.type);
  await pool.query(`UPDATE healthcare_appointment_whatsapp_notifications SET status='cancelled',locked_at=NULL,updated_at=NOW()
    WHERE appointment_id=$1 AND status IN ('queued','processing') AND NOT (notification_type=ANY($2::text[]))`, [appointmentId,configuredTypes]);
  for (const item of notifications) {
    if (item.due) {
      await pool.query(`INSERT INTO healthcare_appointment_whatsapp_notifications
          (appointment_id,notification_type,scheduled_at,status,attempts,locked_at,sent_at,provider_message_id,last_error,updated_at)
        VALUES($1,$2,$3,'queued',0,NULL,NULL,NULL,NULL,NOW())
        ON CONFLICT(appointment_id,notification_type) DO UPDATE SET
          scheduled_at=EXCLUDED.scheduled_at,status='queued',attempts=0,locked_at=NULL,
          sent_at=NULL,provider_message_id=NULL,last_error=NULL,updated_at=NOW()
        WHERE healthcare_appointment_whatsapp_notifications.status IN ('cancelled','failed')
          OR (EXCLUDED.notification_type='confirmation' AND $4=true)
          OR (EXCLUDED.notification_type<>'confirmation' AND healthcare_appointment_whatsapp_notifications.scheduled_at IS DISTINCT FROM EXCLUDED.scheduled_at)`,
        [appointmentId, item.type, new Date(item.time), refreshConfirmation]);
    } else {
      await pool.query(`UPDATE healthcare_appointment_whatsapp_notifications
        SET status='cancelled',locked_at=NULL,updated_at=NOW()
        WHERE appointment_id=$1 AND notification_type=$2 AND status IN ('queued','processing')`, [appointmentId, item.type]);
    }
  }
  return notifications.filter(item => item.due).length;
}

async function cancelForAppointment(pool, appointmentId) {
  await pool.query(`UPDATE healthcare_appointment_whatsapp_notifications
    SET status='cancelled',locked_at=NULL,updated_at=NOW()
    WHERE appointment_id=$1 AND status IN ('queued','processing')`, [appointmentId]);
}

async function scheduleForSurgeryReview(pool, recordId) {
  const { rows } = await pool.query(`SELECT r.record_id,r.status,r.is_active,r.details,r.whatsapp_consent_confirmed,c.reminder_hours,
      ((r.details->>'followUpDate')::date + (r.details->>'followUpTime')::time) AT TIME ZONE $2 AS review_at
    FROM healthcare_ophthalmology_records r LEFT JOIN healthcare_whatsapp_reminder_configs c ON c.event_key='post_surgery_review' AND c.is_active=true
    WHERE r.record_id=$1 AND r.feature_code='hc_ophthalmology_surgery_planning'`,
    [recordId, process.env.HEALTHCARE_APPOINTMENT_TIMEZONE || 'Asia/Kolkata']);
  const record = rows[0];
  if (!record || !record.is_active || record.status !== 'completed' || !record.whatsapp_consent_confirmed || !record.reminder_hours?.length || !record.details?.surgeryDate || !record.details?.followUpDate || !record.details?.followUpTime) {
    await pool.query(`UPDATE healthcare_surgery_review_notifications SET status='cancelled',locked_at=NULL,updated_at=NOW() WHERE record_id=$1 AND status IN ('queued','processing')`, [recordId]);
    return 0;
  }
  const surgeryDate = record.details.surgeryDate;
  const reviewAt = new Date(record.review_at);
  if (Number.isNaN(reviewAt.getTime()) || String(record.details.followUpDate) <= String(surgeryDate)) throw new Error('Post-surgery review date must be after the surgery date.');
  let scheduled = 0;
  const configuredTypes = record.reminder_hours.map(hours => `review_${hours}h`);
  await pool.query(`UPDATE healthcare_surgery_review_notifications SET status='cancelled',locked_at=NULL,updated_at=NOW()
    WHERE record_id=$1 AND status IN ('queued','processing') AND NOT (notification_type=ANY($2::text[]))`, [recordId, configuredTypes]);
  for (const hours of record.reminder_hours) {
    const type = `review_${hours}h`;
    const dueAt = new Date(reviewAt.getTime() - Number(hours) * 60 * 60 * 1000);
    if (dueAt.getTime() > Date.now()) {
      await pool.query(`INSERT INTO healthcare_surgery_review_notifications(record_id,notification_type,scheduled_at,status,attempts,locked_at,sent_at,provider_message_id,last_error,updated_at)
        VALUES($1,$2,$3,'queued',0,NULL,NULL,NULL,NULL,NOW())
        ON CONFLICT(record_id,notification_type) DO UPDATE SET scheduled_at=EXCLUDED.scheduled_at,status='queued',attempts=0,locked_at=NULL,sent_at=NULL,provider_message_id=NULL,last_error=NULL,updated_at=NOW()
        WHERE healthcare_surgery_review_notifications.scheduled_at IS DISTINCT FROM EXCLUDED.scheduled_at OR healthcare_surgery_review_notifications.status IN ('cancelled','failed')`, [recordId, type, dueAt]);
      scheduled += 1;
    } else {
      await pool.query(`UPDATE healthcare_surgery_review_notifications SET status='cancelled',locked_at=NULL,updated_at=NOW() WHERE record_id=$1 AND notification_type=$2 AND status IN ('queued','processing')`, [recordId, type]);
    }
  }
  return scheduled;
}

async function claimSurgeryReviewBatch(pool, limit = 20) {
  const { rows } = await pool.query(`WITH due AS (
      SELECT n.notification_id FROM healthcare_surgery_review_notifications n
      JOIN healthcare_ophthalmology_records r ON r.record_id=n.record_id
      WHERE ((n.status='queued' AND n.scheduled_at<=NOW()) OR (n.status='processing' AND n.locked_at<NOW()-INTERVAL '5 minutes'))
        AND r.is_active=true AND r.status='completed' AND r.whatsapp_consent_confirmed=true
      ORDER BY n.scheduled_at LIMIT $1 FOR UPDATE OF n SKIP LOCKED
    )
    UPDATE healthcare_surgery_review_notifications n SET status='processing',attempts=n.attempts+1,locked_at=NOW(),updated_at=NOW()
    FROM due WHERE n.notification_id=due.notification_id
    RETURNING n.notification_id,n.record_id,n.notification_type,n.attempts`, [limit]);
  return rows;
}

async function processSurgeryReviewNotification(tenantId, pool, notification) {
  const { rows } = await pool.query(`SELECT n.notification_id,n.notification_type,n.attempts,r.record_id,r.details,
      r.whatsapp_consent_confirmed,r.whatsapp_consent_confirmed_at,r.whatsapp_consent_confirmed_by,
      p.patient_id,p.patient_name,p.mobile_number,c.template_name,c.template_language,c.variable_mapping,
      COALESCE(d.doctor_name,r.details->>'surgeon','') AS doctor_name,
      ((r.details->>'followUpDate')::date + (r.details->>'followUpTime')::time) AT TIME ZONE $2 AS review_at
    FROM healthcare_surgery_review_notifications n
    JOIN healthcare_ophthalmology_records r ON r.record_id=n.record_id
    JOIN healthcare_patients p ON p.patient_id=r.patient_id
    JOIN healthcare_whatsapp_reminder_configs c ON c.event_key='post_surgery_review' AND c.is_active=true
    LEFT JOIN healthcare_doctors d ON d.doctor_id::text=r.details->>'surgeon'
    WHERE n.notification_id=$1 AND r.is_active=true AND r.status='completed' AND r.whatsapp_consent_confirmed=true`, [notification.notification_id, process.env.HEALTHCARE_APPOINTMENT_TIMEZONE || 'Asia/Kolkata']);
  const row = rows[0];
  if (!row) {
    await pool.query(`UPDATE healthcare_surgery_review_notifications SET status='cancelled',locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`, [notification.notification_id]);
    return 'cancelled';
  }
  try {
    const sent = await whatsapp.sendHealthcareSurgeryReviewTemplate(tenantId, {
      type: row.notification_type, phone: row.mobile_number, patientName: row.patient_name,
      patientId: row.patient_id, recordId: row.record_id, procedure: row.details.procedure || 'eye surgery',
      surgeryDate: row.details.surgeryDate, reviewAt: row.review_at, doctorName: row.doctor_name,
      templateName: row.template_name, templateLanguage: row.template_language, variableMapping: row.variable_mapping,
      consentConfirmed: row.whatsapp_consent_confirmed, consentAt: row.whatsapp_consent_confirmed_at,
      consentBy: row.whatsapp_consent_confirmed_by,
    });
    await pool.query(`UPDATE healthcare_surgery_review_notifications SET status='sent',sent_at=NOW(),provider_message_id=$2,last_error=NULL,locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`, [notification.notification_id, sent.messageId || null]);
    return 'sent';
  } catch (error) {
    const retryDelays=[60,300,900,3600], retryable=!error.status||error.status>=500, retry=retryable&&notification.attempts<5;
    const delay=retryDelays[Math.min(notification.attempts-1,retryDelays.length-1)];
    await pool.query(`UPDATE healthcare_surgery_review_notifications SET status=$2,scheduled_at=CASE WHEN $2='queued' THEN NOW()+($3::text||' seconds')::interval ELSE scheduled_at END,last_error=$4,locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`, [notification.notification_id,retry?'queued':'failed',delay,String(error.message||'WhatsApp delivery failed.').slice(0,1000)]);
    if(!retry)console.error(`[HealthcareSurgeryReviewWhatsApp] ${notification.notification_id} failed: ${error.message}`);
    return retry?'retried':'failed';
  }
}

async function scheduleForOpticalReady(pool, recordId) {
  const { rows } = await pool.query(`SELECT r.record_id,r.status,r.is_active,r.whatsapp_consent_confirmed,c.event_key
    FROM healthcare_ophthalmology_records r
    LEFT JOIN healthcare_whatsapp_reminder_configs c ON c.event_key='optical_order_ready' AND c.is_active=true
    WHERE r.record_id=$1 AND r.feature_code='hc_ophthalmology_optical_prescription'`,[recordId]);
  const record=rows[0];
  if(!record||!record.is_active||record.status!=='ready'||!record.whatsapp_consent_confirmed||!record.event_key){
    await pool.query(`UPDATE healthcare_optical_order_notifications SET status='cancelled',locked_at=NULL,updated_at=NOW() WHERE record_id=$1 AND status IN ('queued','processing')`,[recordId]);
    return 0;
  }
  const result=await pool.query(`INSERT INTO healthcare_optical_order_notifications(record_id,status,attempts,updated_at)
    VALUES($1,'queued',0,NOW()) ON CONFLICT(record_id) DO UPDATE SET status='queued',attempts=0,locked_at=NULL,sent_at=NULL,provider_message_id=NULL,last_error=NULL,updated_at=NOW()
    WHERE healthcare_optical_order_notifications.status IN ('cancelled','failed')`,[recordId]);
  return result.rowCount;
}

async function claimOpticalReadyBatch(pool,limit=20){
  const {rows}=await pool.query(`WITH due AS (
    SELECT n.notification_id FROM healthcare_optical_order_notifications n
    JOIN healthcare_ophthalmology_records r ON r.record_id=n.record_id
    WHERE ((n.status='queued' AND n.created_at<=NOW()) OR (n.status='processing' AND n.locked_at<NOW()-INTERVAL '5 minutes'))
      AND r.is_active=true AND r.status='ready' AND r.whatsapp_consent_confirmed=true
    ORDER BY n.created_at LIMIT $1 FOR UPDATE OF n SKIP LOCKED)
    UPDATE healthcare_optical_order_notifications n SET status='processing',attempts=n.attempts+1,locked_at=NOW(),updated_at=NOW()
    FROM due WHERE n.notification_id=due.notification_id RETURNING n.notification_id,n.record_id,n.attempts`,[limit]);
  return rows;
}

async function processOpticalReadyNotification(tenantId,pool,notification){
  const {rows}=await pool.query(`SELECT n.notification_id,n.attempts,r.record_id,r.record_date,r.title,r.details,
      r.whatsapp_consent_confirmed,r.whatsapp_consent_confirmed_at,r.whatsapp_consent_confirmed_by,
      p.patient_id,p.patient_name,p.mobile_number,c.template_name,c.template_language,c.variable_mapping
    FROM healthcare_optical_order_notifications n JOIN healthcare_ophthalmology_records r ON r.record_id=n.record_id
    JOIN healthcare_patients p ON p.patient_id=r.patient_id
    JOIN healthcare_whatsapp_reminder_configs c ON c.event_key='optical_order_ready' AND c.is_active=true
    WHERE n.notification_id=$1 AND r.is_active=true AND r.status='ready' AND r.whatsapp_consent_confirmed=true`,[notification.notification_id]);
  const row=rows[0];
  if(!row){await pool.query(`UPDATE healthcare_optical_order_notifications SET status='cancelled',locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`,[notification.notification_id]);return 'cancelled';}
  try{
    const sent=await whatsapp.sendHealthcareOpticalReadyTemplate(tenantId,{phone:row.mobile_number,patientName:row.patient_name,patientId:row.patient_id,recordId:row.record_id,orderNumber:row.details.orderNumber||row.title,lensType:row.details.lensType||'',orderDate:row.details.orderDate||row.record_date,expectedReadyDate:row.details.expectedReadyDate||'',opticalStore:row.details.opticalStore||'',templateName:row.template_name,templateLanguage:row.template_language,variableMapping:row.variable_mapping,consentConfirmed:row.whatsapp_consent_confirmed,consentAt:row.whatsapp_consent_confirmed_at,consentBy:row.whatsapp_consent_confirmed_by});
    await pool.query(`UPDATE healthcare_optical_order_notifications SET status='sent',sent_at=NOW(),provider_message_id=$2,last_error=NULL,locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`,[notification.notification_id,sent.messageId||null]);return 'sent';
  }catch(error){const delays=[60,300,900,3600],retryable=!error.status||error.status>=500,retry=retryable&&notification.attempts<5,delay=delays[Math.min(notification.attempts-1,delays.length-1)];await pool.query(`UPDATE healthcare_optical_order_notifications SET status=$2,created_at=CASE WHEN $2='queued' THEN NOW()+($3::text||' seconds')::interval ELSE created_at END,last_error=$4,locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`,[notification.notification_id,retry?'queued':'failed',delay,String(error.message||'WhatsApp delivery failed.').slice(0,1000)]);if(!retry)console.error(`[HealthcareOpticalReadyWhatsApp] ${notification.notification_id} failed: ${error.message}`);return retry?'retried':'failed';}
}

async function claimBatch(pool, limit = 20) {
  const result = await pool.query(`WITH due AS (
      SELECT notification.notification_id
        FROM healthcare_appointment_whatsapp_notifications notification
        JOIN healthcare_appointments appointment ON appointment.appointment_id=notification.appointment_id
       WHERE ((notification.status='queued' AND notification.scheduled_at<=NOW())
          OR (notification.status='processing' AND notification.locked_at<NOW()-INTERVAL '5 minutes'))
         AND appointment.status='scheduled' AND appointment.appointment_whatsapp_opt_in=true
       ORDER BY notification.scheduled_at
       LIMIT $1 FOR UPDATE OF notification SKIP LOCKED
    )
    UPDATE healthcare_appointment_whatsapp_notifications notification
       SET status='processing',attempts=notification.attempts+1,locked_at=NOW(),updated_at=NOW()
      FROM due WHERE notification.notification_id=due.notification_id
      RETURNING notification.notification_id,notification.appointment_id,notification.notification_type,notification.attempts`, [limit]);
  return result.rows;
}

async function processNotification(tenantId, pool, notification) {
  const rowResult = await pool.query(`SELECT n.notification_id,n.notification_type,n.attempts,
      a.appointment_id,a.appointment_code,a.starts_at,a.appointment_whatsapp_opt_in,
      p.patient_id,p.patient_name,p.mobile_number,a.appointment_whatsapp_opt_in_at,a.appointment_whatsapp_opt_in_by,
      doctor.doctor_name,department.department_name,a.appointment_type,c.template_name,c.template_language,c.variable_mapping
    FROM healthcare_appointment_whatsapp_notifications n
    JOIN healthcare_appointments a ON a.appointment_id=n.appointment_id
    JOIN healthcare_patients p ON p.patient_id=a.patient_id
    JOIN healthcare_doctors doctor ON doctor.doctor_id=a.doctor_id
    JOIN healthcare_departments department ON department.department_id=a.department_id
    JOIN healthcare_whatsapp_reminder_configs c ON c.event_key=CASE WHEN n.notification_type='confirmation' THEN 'appointment_confirmation' ELSE 'appointment_reminder' END AND c.is_active=true
    WHERE n.notification_id=$1 AND a.status='scheduled' AND a.appointment_whatsapp_opt_in=true`, [notification.notification_id]);
  const row = rowResult.rows[0];
  if (!row) {
    await pool.query(`UPDATE healthcare_appointment_whatsapp_notifications SET status='cancelled',locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`, [notification.notification_id]);
    return 'cancelled';
  }
  try {
    const sent = await whatsapp.sendHealthcareAppointmentTemplate(tenantId, {
      type: row.notification_type,
      phone: row.mobile_number,
      patientName: row.patient_name,
      patientId: row.patient_id,
      appointmentId: row.appointment_id,
      appointmentCode: row.appointment_code,
      startsAt: row.starts_at,
      doctorName: row.doctor_name,
      departmentName: row.department_name,
      appointmentType: row.appointment_type,
      templateName: row.template_name,
      templateLanguage: row.template_language,
      variableMapping: row.variable_mapping,
      consentConfirmed: row.appointment_whatsapp_opt_in,
      consentAt: row.appointment_whatsapp_opt_in_at,
      consentBy: row.appointment_whatsapp_opt_in_by,
    });
    await pool.query(`UPDATE healthcare_appointment_whatsapp_notifications SET status='sent',sent_at=NOW(),
      provider_message_id=$2,last_error=NULL,locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`, [notification.notification_id, sent.messageId || null]);
    return 'sent';
  } catch (error) {
    const retryDelays = [60, 300, 900, 3600];
    const retryable = !error.status || error.status >= 500;
    const retry = retryable && notification.attempts < 5;
    const delay = retryDelays[Math.min(notification.attempts - 1, retryDelays.length - 1)];
    await pool.query(`UPDATE healthcare_appointment_whatsapp_notifications
      SET status=$2,scheduled_at=CASE WHEN $2='queued' THEN NOW()+($3::text||' seconds')::interval ELSE scheduled_at END,
          last_error=$4,locked_at=NULL,updated_at=NOW() WHERE notification_id=$1`,
      [notification.notification_id, retry ? 'queued' : 'failed', delay, String(error.message || 'WhatsApp delivery failed.').slice(0, 1000)]);
    if (!retry) console.error(`[HealthcareAppointmentWhatsApp] ${notification.notification_id} failed: ${error.message}`);
    return retry ? 'retried' : 'failed';
  }
}

async function processTenant(tenantId) {
  const pool = getTenantPool(tenantId, await resolveById(tenantId));
  const notifications = await claimBatch(pool);
  const reviewNotifications = await claimSurgeryReviewBatch(pool);
  const opticalNotifications = await claimOpticalReadyBatch(pool);
  const summary = { claimed: notifications.length, sent: 0, retried: 0, failed: 0, cancelled: 0 };
  for (const notification of notifications) {
    const status = await processNotification(tenantId, pool, notification);
    if (summary[status] !== undefined) summary[status] += 1;
  }
  for (const notification of reviewNotifications) {
    summary.claimed += 1;
    const status = await processSurgeryReviewNotification(tenantId, pool, notification);
    if (summary[status] !== undefined) summary[status] += 1;
  }
  for(const notification of opticalNotifications){summary.claimed+=1;const status=await processOpticalReadyNotification(tenantId,pool,notification);if(summary[status]!==undefined)summary[status]+=1;}
  return summary;
}

async function processDueOnce() {
  const { rows } = await masterDb.query(`SELECT tenant_id FROM public.tenants WHERE tenant_status='ACTIVE'`);
  const total = { tenants: rows.length, claimed: 0, sent: 0, retried: 0, failed: 0, cancelled: 0 };
  for (const tenant of rows) {
    try {
      const result = await processTenant(tenant.tenant_id);
      for (const key of ['claimed','sent','retried','failed','cancelled']) total[key] += result[key];
    } catch (error) {
      console.error(`[HealthcareAppointmentWhatsApp] tenant ${tenant.tenant_id} failed: ${error.message}`);
    }
  }
  return total;
}

async function tick() {
  if (processing) return;
  processing = true;
  try {
    const summary = await processDueOnce();
    if (summary.claimed) console.log(`[HealthcareAppointmentWhatsApp] ${JSON.stringify(summary)}`);
  } catch (error) {
    console.error(`[HealthcareAppointmentWhatsApp] worker cycle failed: ${error.message}`);
  } finally { processing = false; }
}

function start() {
  if (timer) return;
  timer = setInterval(() => tick().catch(() => {}), INTERVAL_MS);
  setTimeout(() => tick().catch(() => {}), 20_000);
  console.log(`[HealthcareAppointmentWhatsApp] Worker started (every ${INTERVAL_MS / 1000}s).`);
}

function stop() { if (timer) clearInterval(timer); timer = null; }

module.exports = { scheduleForAppointment, cancelForAppointment, scheduleForSurgeryReview, scheduleForOpticalReady, processDueOnce, start, stop };
