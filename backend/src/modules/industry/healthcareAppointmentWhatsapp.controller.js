const { ok } = require('../../common/utils/http');
const whatsapp = require('../platform/whatsapp/whatsapp.service');
const appointmentWhatsapp = require('./healthcareAppointmentWhatsapp');

const APPOINTMENT_FIELDS = new Set(['patient_name','appointment_code','appointment_date','appointment_time','doctor_name','department_name','appointment_type']);

async function getConfig(req, res, next) {
  try {
    const { rows } = await req.tenantPool.query(`SELECT event_key,template_name,template_language,variable_mapping,reminder_hours,is_active
      FROM healthcare_whatsapp_reminder_configs WHERE event_key IN ('appointment_confirmation','appointment_reminder')`);
    return ok(res, { confirmation: rows.find(row => row.event_key === 'appointment_confirmation') || null, reminder: rows.find(row => row.event_key === 'appointment_reminder') || null });
  } catch (error) { return next(error); }
}

function validateSetup(setup, template, needsHours) {
  if (!setup || !template || !setup.templateName || !setup.language || !setup.variableMapping || typeof setup.variableMapping !== 'object' || Array.isArray(setup.variableMapping)) return 'Choose an approved template and map its body variables.';
  if (needsHours && (!Array.isArray(setup.reminderHours) || setup.reminderHours.length < 1 || setup.reminderHours.length > 5 || setup.reminderHours.some(value => !Number.isInteger(value) || value < 1 || value > 720) || new Set(setup.reminderHours).size !== setup.reminderHours.length)) return 'Choose 1–5 reminder times between 1 and 720 hours.';
  const body = template.components.find(component => component.type === 'BODY')?.text || '';
  const tokens = [...new Set([...body.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map(match => match[1]))];
  const numbered = tokens.every(value => /^\d+$/.test(value));
  if (!tokens.length || (!numbered && tokens.some(value => /^\d+$/.test(value))) || (numbered && tokens.some((value,index) => Number(value) !== index + 1)) || Object.keys(setup.variableMapping).length !== tokens.length || tokens.some(token => !setup.variableMapping[token]) || Object.entries(setup.variableMapping).some(([key,value]) => !tokens.includes(key) || !APPOINTMENT_FIELDS.has(value))) return 'Map each numbered or named template variable to a valid appointment field.';
  return '';
}

async function saveConfig(req, res, next) {
  try {
    const body = req.body || {};
    const templates = await whatsapp.listTemplates(req.tenantId);
    const setups = [
      ['appointment_confirmation', body.confirmation, false],
      ['appointment_reminder', body.reminder, true],
    ];
    const prepared = [];
    for (const [eventKey, setup, needsHours] of setups) {
      const template = templates.find(item => item.name === setup?.templateName && item.language === setup?.language);
      const error = validateSetup(setup, template, needsHours);
      if (error) return res.status(400).json({ success: false, error: { code: 'INVALID_APPOINTMENT_WHATSAPP_CONFIG', message: `${eventKey === 'appointment_confirmation' ? 'Confirmation' : 'Reminder'}: ${error}` } });
      prepared.push({ eventKey, setup, needsHours });
    }
    for (const { eventKey, setup, needsHours } of prepared) {
      await req.tenantPool.query(`INSERT INTO healthcare_whatsapp_reminder_configs(event_key,template_name,template_language,variable_mapping,reminder_hours,is_active,updated_by,updated_at)
        VALUES($1,$2,$3,$4::jsonb,$5,true,$6,NOW())
        ON CONFLICT(event_key) DO UPDATE SET template_name=EXCLUDED.template_name,template_language=EXCLUDED.template_language,variable_mapping=EXCLUDED.variable_mapping,reminder_hours=EXCLUDED.reminder_hours,is_active=true,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
        [eventKey,setup.templateName,setup.language,JSON.stringify(setup.variableMapping),needsHours?setup.reminderHours:[24,2],req.auth?.userId||null]);
    }
    const { rows: appointments } = await req.tenantPool.query(`SELECT appointment_id,starts_at,status,appointment_whatsapp_opt_in FROM healthcare_appointments WHERE status='scheduled' AND appointment_whatsapp_opt_in=true`);
    for (const appointment of appointments) await appointmentWhatsapp.scheduleForAppointment(req.tenantPool, { appointmentId: appointment.appointment_id, startsAt: appointment.starts_at, status: appointment.status, consentConfirmed: appointment.appointment_whatsapp_opt_in });
    return ok(res, { saved: true, appointmentsRescheduled: appointments.length });
  } catch (error) { return next(error); }
}

module.exports = { getConfig, saveConfig };
