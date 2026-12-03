const { ok, created } = require('../../common/utils/http');
const { upsertPatientTimelineEvent } = require('./healthcarePatientTimeline');
const healthcareWhatsapp = require('./healthcareAppointmentWhatsapp');
const whatsapp = require('../platform/whatsapp/whatsapp.service');

const OPHTHALMOLOGY_FEATURES = [
  { key: 'vision-refraction-tests', code: 'hc_ophthalmology_vision_tests', label: 'Vision & Refraction Tests' },
  { key: 'eye-examination', code: 'hc_ophthalmology_eye_examination', label: 'Eye Examination' },
  { key: 'diagnostics-imaging', code: 'hc_ophthalmology_diagnostics_imaging', label: 'Diagnostics & Imaging' },
  { key: 'treatment-plan', code: 'hc_ophthalmology_treatment_plan', label: 'Diagnosis & Treatment Plan' },
  { key: 'surgery-planning', code: 'hc_ophthalmology_surgery_planning', label: 'Surgery & Procedure Planning' },
  { key: 'optical-prescription', code: 'hc_ophthalmology_optical_prescription', label: 'Optical & Prescription' },
  { key: 'reports', code: 'hc_ophthalmology_reports', label: 'Ophthalmology Reports' },
];

function validUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validRecord(body) {
  return body && validUuid(body.patientId)
    && (!body.doctorId || validUuid(body.doctorId))
    && typeof body.title === 'string' && body.title.trim().length > 0
    && body.title.trim().length <= 240
    && (!body.recordDate || /^\d{4}-\d{2}-\d{2}$/.test(body.recordDate))
    && (!body.status || /^[a-z_]{2,30}$/.test(body.status))
    && body.details && typeof body.details === 'object' && !Array.isArray(body.details);
}

function validSurgeryReview(body, feature) {
  if (feature.key !== 'surgery-planning') return '';
  const consent = body.whatsappConsentConfirmed === true;
  const { surgeryDate, followUpDate, followUpTime } = body.details || {};
  if (body.status === 'completed' && consent) {
    if (!surgeryDate || !followUpDate || !followUpTime) return 'For WhatsApp review reminders, enter surgery date, review date, and review time.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(surgeryDate) || !/^\d{4}-\d{2}-\d{2}$/.test(followUpDate) || !/^\d{2}:\d{2}$/.test(followUpTime)) return 'Enter valid surgery and review dates and time.';
    if (followUpDate <= surgeryDate) return 'Post-surgery review date must be after the surgery date.';
  }
  return '';
}

const REVIEW_TEMPLATE_FIELDS = new Set(['patient_name','procedure','surgery_date','review_date','review_time','doctor_name']);
async function getSurgeryReviewReminderConfig(req, res, next) {
  try {
    const { rows } = await req.tenantPool.query(`SELECT event_key,template_name,template_language,variable_mapping,reminder_hours,is_active,updated_at
      FROM healthcare_whatsapp_reminder_configs WHERE event_key='post_surgery_review'`);
    return ok(res, rows[0] || null);
  } catch (error) { return next(error); }
}
async function saveSurgeryReviewReminderConfig(req, res, next) {
  try {
    const body = req.body || {};
    const templateName = String(body.templateName || '').trim();
    const language = String(body.language || '').trim();
    const mapping = body.variableMapping;
    const hours = body.reminderHours;
    if (!templateName || !language || !mapping || typeof mapping !== 'object' || Array.isArray(mapping)
      || !Array.isArray(hours) || hours.length < 1 || hours.length > 5
      || hours.some(value => !Number.isInteger(value) || value < 1 || value > 720)
      || new Set(hours).size !== hours.length
      || Object.entries(mapping).some(([key, value]) => !/^[a-zA-Z0-9_]+$/.test(key) || !REVIEW_TEMPLATE_FIELDS.has(value))) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_REMINDER_CONFIG', message: 'Choose an approved template, map every template variable, and choose 1–5 reminder times between 1 and 720 hours.' } });
    }
    const templates = await whatsapp.listTemplates(req.tenantId);
    const template = templates.find(item => item.name === templateName && item.language === language);
    if (!template) return res.status(400).json({ success: false, error: { code: 'TEMPLATE_NOT_APPROVED', message: 'That template is no longer approved. Refresh templates and select an approved one.' } });
    const text = template.components.find(component => component.type === 'BODY')?.text || '';
    const variables = [...new Set([...text.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map(match => match[1]))];
    const numbered = variables.every(value => /^\d+$/.test(value));
    if (!variables.length || (!numbered && variables.some(value => /^\d+$/.test(value)))
      || (numbered && variables.some((number,index) => Number(number) !== index + 1))
      || Object.keys(mapping).length !== variables.length || variables.some(variable => !mapping[variable])) {
      return res.status(400).json({ success: false, error: { code: 'TEMPLATE_MAPPING_MISMATCH', message: 'Map every numbered or named body variable. Header and button variables are not supported for reminders yet.' } });
    }
    const { rows } = await req.tenantPool.query(`INSERT INTO healthcare_whatsapp_reminder_configs(event_key,template_name,template_language,variable_mapping,reminder_hours,is_active,updated_by,updated_at)
      VALUES('post_surgery_review',$1,$2,$3::jsonb,$4,true,$5,NOW())
      ON CONFLICT(event_key) DO UPDATE SET template_name=EXCLUDED.template_name,template_language=EXCLUDED.template_language,variable_mapping=EXCLUDED.variable_mapping,reminder_hours=EXCLUDED.reminder_hours,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=NOW()
      RETURNING event_key,template_name,template_language,variable_mapping,reminder_hours,is_active,updated_at`,
      [templateName,language,JSON.stringify(mapping),hours,req.auth?.userId || null]);
    const { rows: records } = await req.tenantPool.query(`SELECT record_id FROM healthcare_ophthalmology_records WHERE feature_code='hc_ophthalmology_surgery_planning' AND status='completed' AND is_active=true`);
    for (const record of records) await healthcareWhatsapp.scheduleForSurgeryReview(req.tenantPool, record.record_id);
    return ok(res, rows[0]);
  } catch (error) { return next(error); }
}

async function listOptions(req, res, next) {
  try {
    const [patients, doctors] = await Promise.all([
      req.tenantPool.query(`SELECT patient_id,patient_code,patient_name,mobile_number FROM healthcare_patients WHERE is_active=true ORDER BY patient_name`),
      req.tenantPool.query(`SELECT doctor_id,doctor_code,doctor_name,specialty FROM healthcare_doctors WHERE status='active' ORDER BY doctor_name`),
    ]);
    return ok(res, { patients: patients.rows, doctors: doctors.rows });
  } catch (error) { return next(error); }
}

async function listRecords(req, res, next, feature) {
  try {
    const result = await req.tenantPool.query(
      `SELECT record.record_id,record.feature_code,record.patient_id,record.doctor_id,
              record.record_date,record.title,record.status,record.is_active,record.details,
              record.created_at,record.updated_at,record.whatsapp_consent_confirmed,
              (SELECT json_agg(json_build_object('type',n.notification_type,'status',n.status,'scheduledAt',n.scheduled_at,'sentAt',n.sent_at) ORDER BY n.scheduled_at)
                 FROM healthcare_surgery_review_notifications n WHERE n.record_id=record.record_id) AS review_notifications,
              (SELECT json_build_object('status',n.status,'sentAt',n.sent_at,'lastError',n.last_error)
                 FROM healthcare_optical_order_notifications n WHERE n.record_id=record.record_id) AS optical_ready_alert,
              patient.patient_name,patient.patient_code,
              doctor.doctor_name,doctor.doctor_code
         FROM healthcare_ophthalmology_records record
         JOIN healthcare_patients patient ON patient.patient_id=record.patient_id
         LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id=record.doctor_id
        WHERE record.feature_code=$1 AND record.status <> 'archived'
        ORDER BY record.record_date DESC,record.created_at DESC`,
      [feature.code]
    );
    return ok(res, result.rows);
  } catch (error) { return next(error); }
}

async function createRecord(req, res, next, feature) {
  try {
    const body = req.body || {};
    if (!validRecord(body)) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Choose a patient and enter a title, valid date, status, and record details.' } });
    }
    const reviewError = validSurgeryReview(body, feature);
    if (reviewError) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: reviewError } });
    const consent = ['surgery-planning','optical-prescription'].includes(feature.key) && body.whatsappConsentConfirmed === true;
    const result = await req.tenantPool.query(
      `INSERT INTO healthcare_ophthalmology_records
         (feature_code,patient_id,doctor_id,record_date,title,status,details,created_by,whatsapp_consent_confirmed,whatsapp_consent_confirmed_at,whatsapp_consent_confirmed_by)
       VALUES ($1,$2,$3,COALESCE($4::date,CURRENT_DATE),$5,$6,$7::jsonb,$8,$9,CASE WHEN $9 THEN NOW() END,CASE WHEN $9 THEN $8 END)
       RETURNING record_id,feature_code,patient_id,doctor_id,record_date,title,status,is_active,details,created_at,updated_at,whatsapp_consent_confirmed`,
      [feature.code,body.patientId,body.doctorId || null,body.recordDate || null,body.title.trim(),body.status || 'active',JSON.stringify(body.details),req.auth?.userId || null,consent]
    );
    await syncPatientTimeline(req.tenantPool, result.rows[0], feature);
    if (feature.key === 'surgery-planning') await healthcareWhatsapp.scheduleForSurgeryReview(req.tenantPool, result.rows[0].record_id);
    if (feature.key === 'optical-prescription') await healthcareWhatsapp.scheduleForOpticalReady(req.tenantPool, result.rows[0].record_id);
    return created(res, result.rows[0]);
  } catch (error) { return next(error); }
}

async function updateRecord(req, res, next, feature) {
  try {
    const body = req.body || {};
    if (!validUuid(req.params.recordId) || !validRecord(body)) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Choose a patient and enter a title, valid date, status, and record details.' } });
    }
    const reviewError = validSurgeryReview(body, feature);
    if (reviewError) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: reviewError } });
    const consent = ['surgery-planning','optical-prescription'].includes(feature.key) && body.whatsappConsentConfirmed === true;
    const result = await req.tenantPool.query(
      `UPDATE healthcare_ophthalmology_records
          SET patient_id=$3,doctor_id=$4,record_date=COALESCE($5::date,CURRENT_DATE),
              title=$6,status=$7,details=$8::jsonb,whatsapp_consent_confirmed=$9,
              whatsapp_consent_confirmed_at=CASE WHEN $9 THEN COALESCE(whatsapp_consent_confirmed_at,NOW()) ELSE NULL END,
              whatsapp_consent_confirmed_by=CASE WHEN $9 THEN COALESCE(whatsapp_consent_confirmed_by,$10) ELSE NULL END,updated_at=NOW()
        WHERE record_id=$1 AND feature_code=$2 AND status <> 'archived'
        RETURNING record_id,feature_code,patient_id,doctor_id,record_date,title,status,is_active,details,created_at,updated_at,whatsapp_consent_confirmed`,
      [req.params.recordId,feature.code,body.patientId,body.doctorId || null,body.recordDate || null,body.title.trim(),body.status || 'active',JSON.stringify(body.details),consent,req.auth?.userId || null]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'OPHTHALMOLOGY_RECORD_NOT_FOUND', message: 'Record not found.' } });
    await syncPatientTimeline(req.tenantPool, result.rows[0], feature);
    if (feature.key === 'surgery-planning') await healthcareWhatsapp.scheduleForSurgeryReview(req.tenantPool, result.rows[0].record_id);
    if (feature.key === 'optical-prescription') await healthcareWhatsapp.scheduleForOpticalReady(req.tenantPool, result.rows[0].record_id);
    return ok(res, result.rows[0]);
  } catch (error) { return next(error); }
}

async function setRecordActive(req, res, next, feature) {
  try {
    const isActive = req.body?.isActive;
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'isActive must be true or false.' } });
    }
    const result = await req.tenantPool.query(
      `UPDATE healthcare_ophthalmology_records SET is_active=$3,updated_at=NOW()
        WHERE record_id=$1 AND feature_code=$2 RETURNING record_id,feature_code,patient_id,doctor_id,record_date,title,status,is_active,details`,
      [req.params.recordId,feature.code,isActive]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'OPHTHALMOLOGY_RECORD_NOT_FOUND', message: 'Record not found.' } });
    await syncPatientTimeline(req.tenantPool, result.rows[0], feature);
    if (feature.key === 'surgery-planning') await healthcareWhatsapp.scheduleForSurgeryReview(req.tenantPool, result.rows[0].record_id);
    if (feature.key === 'optical-prescription') await healthcareWhatsapp.scheduleForOpticalReady(req.tenantPool, result.rows[0].record_id);
    return ok(res, { recordId: result.rows[0].record_id, isActive: result.rows[0].is_active });
  } catch (error) { return next(error); }
}

async function syncPatientTimeline(pool, record, feature) {
  await upsertPatientTimelineEvent(pool, {
    patientId: record.patient_id,
    specialtyKey: 'ophthalmology',
    moduleCode: feature.code,
    menuKey: 'healthcare_crm',
    submenuKey: `ophthalmology-${feature.key}`,
    eventType: feature.key === 'surgery-planning' ? 'surgery_pipeline_stage' : 'clinical_record',
    title: record.title,
    summary: feature.label,
    status: record.is_active ? record.status : 'inactive',
    occurredAt: record.record_date,
    sourceType: 'healthcare_ophthalmology_record',
    sourceId: record.record_id,
    metadata: { doctorId: record.doctor_id, details: record.details || {} },
  });
}

async function getReports(req, res, next) {
  try {
    const { from, to, feature, doctorId, status, search } = req.query;
    if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_REPORT_DATE', message: 'Enter valid report dates.' } });
    }
    if (from && to && from > to) return res.status(400).json({ success: false, error: { code: 'INVALID_REPORT_RANGE', message: 'From date must not be after the to date.' } });
    const featureCodes = OPHTHALMOLOGY_FEATURES.filter((item) => item.key !== 'reports').map((item) => item.code);
    if (feature && feature !== 'all' && !featureCodes.includes(feature)) return res.status(400).json({ success: false, error: { code: 'INVALID_REPORT_FEATURE', message: 'Choose a valid Ophthalmology module.' } });
    if (doctorId && !validUuid(doctorId)) return res.status(400).json({ success: false, error: { code: 'INVALID_REPORT_DOCTOR', message: 'Choose a valid doctor.' } });
    const values = [];
    const conditions = [`r.is_active=true`, `r.status <> 'archived'`];
    const bind = (value) => { values.push(value); return `$${values.length}`; };
    if (from) conditions.push(`r.record_date >= ${bind(from)}::date`);
    if (to) conditions.push(`r.record_date <= ${bind(to)}::date`);
    if (feature && feature !== 'all') conditions.push(`r.feature_code=${bind(feature)}`);
    if (doctorId) conditions.push(`r.doctor_id=${bind(doctorId)}::uuid`);
    if (status && status !== 'all') conditions.push(`r.status=${bind(status)}`);
    if (search && String(search).trim()) {
      const term = `%${String(search).trim().slice(0, 120)}%`;
      const token = bind(term);
      conditions.push(`(r.title ILIKE ${token} OR patient.patient_name ILIKE ${token} OR patient.patient_code ILIKE ${token} OR COALESCE(doctor.doctor_name,'') ILIKE ${token} OR r.details::text ILIKE ${token})`);
    }
    const where = conditions.join(' AND ');
    const [summary, modules, statuses, trend, rows, doctors] = await Promise.all([
      req.tenantPool.query(`SELECT COUNT(*)::int AS total_records,COUNT(DISTINCT r.patient_id)::int AS patients_seen,COUNT(*) FILTER (WHERE r.record_date=CURRENT_DATE)::int AS records_today,COUNT(*) FILTER (WHERE r.status IN ('ordered','scheduled','planned','in_progress','follow_up','advised','counselling','estimate_prepared','decision_pending','proceeding','booked'))::int AS open_items,COUNT(*) FILTER (WHERE r.status='completed')::int AS completed_records FROM healthcare_ophthalmology_records r JOIN healthcare_patients patient ON patient.patient_id=r.patient_id LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id=r.doctor_id WHERE ${where}`, values),
      req.tenantPool.query(`SELECT r.feature_code,COUNT(*)::int AS total_records,COUNT(*) FILTER (WHERE r.status IN ('ordered','scheduled','planned','in_progress','follow_up','advised','counselling','estimate_prepared','decision_pending','proceeding','booked'))::int AS open_items,COUNT(*) FILTER (WHERE r.status='completed')::int AS completed_records,MAX(r.record_date) AS latest_record_date FROM healthcare_ophthalmology_records r JOIN healthcare_patients patient ON patient.patient_id=r.patient_id LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id=r.doctor_id WHERE ${where} GROUP BY r.feature_code ORDER BY total_records DESC,r.feature_code`, values),
      req.tenantPool.query(`SELECT r.status,COUNT(*)::int AS total_records FROM healthcare_ophthalmology_records r JOIN healthcare_patients patient ON patient.patient_id=r.patient_id LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id=r.doctor_id WHERE ${where} GROUP BY r.status ORDER BY total_records DESC,r.status`, values),
      req.tenantPool.query(`SELECT r.record_date,COUNT(*)::int AS total_records,COUNT(*) FILTER (WHERE r.status='completed')::int AS completed_records FROM healthcare_ophthalmology_records r JOIN healthcare_patients patient ON patient.patient_id=r.patient_id LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id=r.doctor_id WHERE ${where} GROUP BY r.record_date ORDER BY r.record_date`, values),
      req.tenantPool.query(`SELECT r.record_id,r.feature_code,r.title,r.record_date,r.status,r.details,r.patient_id,r.doctor_id,patient.patient_name,patient.patient_code,doctor.doctor_name FROM healthcare_ophthalmology_records r JOIN healthcare_patients patient ON patient.patient_id=r.patient_id LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id=r.doctor_id WHERE ${where} ORDER BY r.record_date DESC,r.created_at DESC LIMIT 5000`, values),
      req.tenantPool.query(`SELECT doctor_id,doctor_name FROM healthcare_doctors WHERE status='active' ORDER BY doctor_name`),
    ]);
    return ok(res, { summary: summary.rows[0], modules: modules.rows, statuses: statuses.rows, trend: trend.rows, rows: rows.rows, doctors: doctors.rows, truncated: Number(summary.rows[0]?.total_records || 0) > rows.rows.length });
  } catch (error) { return next(error); }
}

module.exports = { OPHTHALMOLOGY_FEATURES, listOptions, listRecords, createRecord, updateRecord, setRecordActive, getReports, getSurgeryReviewReminderConfig, saveSurgeryReviewReminderConfig };
