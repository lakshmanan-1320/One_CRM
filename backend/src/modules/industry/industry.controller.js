const industryService = require('./industry.service');
const { ok, created } = require('../../common/utils/http');
const { visibleOwnerSql, tenantModuleNavigationEnabled } = require('../../common/middlewares/permissions');
const { syncReferralsFromAppointment } = require('./healthcareReferrals/referrals.service');
const appointmentWhatsapp = require('./healthcareAppointmentWhatsapp');
const masterDb = require('../../infrastructure/masterDb');
const whatsappService = require('../platform/whatsapp/whatsapp.service');

async function getCourses(req, res, next) {
  try {
    const data = await industryService.getCourses(req.tenantPool, req.tenantId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createCourse(req, res, next) {
  try {
    const data = await industryService.createCourse(req.tenantPool, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function getApplications(req, res, next) {
  try {
    const data = await industryService.getApplications(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getCustomers(req, res, next) {
  try {
    const data = await industryService.getCustomers(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getKyc(req, res, next) {
  try {
    const data = await industryService.getKyc(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getLoans(req, res, next) {
  try {
    const data = await industryService.getLoans(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getVisits(req, res, next) {
  try {
    const data = await industryService.getVisits(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createVisit(req, res, next) {
  try {
    const data = await industryService.createVisit(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function getOrders(req, res, next) {
  try {
    const data = await industryService.getOrders(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getTargets(req, res, next) {
  try {
    const data = await industryService.getTargets(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listPatients(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT patient_id, patient_code, patient_name, date_of_birth, age, gender,
              mobile_number, alternate_number, email, blood_group, address, city, state,
              emergency_contact, registration_date, aadhaar_number, patient_type,
              linked_record_type, linked_record_id, linked_record_name, registration_source,
              patient_photo, is_active, created_at, updated_at
         FROM healthcare_patients ORDER BY created_at DESC`
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function getPatientTimeline(req, res, next) {
  try {
    const patientId = req.params.patientId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(patientId)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_PATIENT_ID', message: 'Patient ID is invalid.' } });
    }
    const patientResult = await req.tenantPool.query(
      `SELECT patient_id,patient_code,patient_name,date_of_birth,age,gender,mobile_number,
              alternate_number,email,blood_group,address,city,state,emergency_contact,
              registration_date,patient_type,patient_photo,is_active,created_at
         FROM healthcare_patients WHERE patient_id=$1`, [patientId]
    );
    if (!patientResult.rowCount) return res.status(404).json({ success: false, error: { code: 'PATIENT_NOT_FOUND', message: 'Patient not found.' } });

    let allowed = null;
    if (req.auth?.panel !== 'client_admin') {
      const permissions = await req.tenantPool.query(
        `WITH effective_navigation AS (
           SELECT menu_key,submenu_key,action_code FROM client_user_navigation_permissions
            WHERE user_id=$1 AND EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
           UNION ALL
           SELECT menu_key,submenu_key,action_code FROM role_navigation_permissions
            WHERE role_id=$2 AND NOT EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
         ) SELECT DISTINCT menu_key,submenu_key FROM effective_navigation
            WHERE action_code='view' AND menu_key IN ('healthcare_crm','communication','activities')`, [req.auth.userId, req.auth.roleId]
      );
      allowed = new Set(permissions.rows.map((row) => `${row.menu_key}.${row.submenu_key}`));
    }
    const can = (submenu, menu = 'healthcare_crm') => !allowed || allowed.has(`${menu}.${submenu}`);
    const timeline = [{
      eventId: `patient:${patientId}`, specialtyKey: 'healthcare', moduleCode: 'hc_patient_management',
      eventType: 'patient_registered', title: 'Patient registered', summary: 'Patient profile created',
      status: patientResult.rows[0].is_active ? 'active' : 'inactive',
      occurredAt: patientResult.rows[0].created_at, sourceType: 'healthcare_patient', sourceId: patientId,
    }];

    if (can('appointments')) {
      const appointments = await req.tenantPool.query(
        `SELECT a.appointment_id,a.appointment_code,a.starts_at,a.status,a.visit_type,a.appointment_type,a.priority,a.remarks,
                d.doctor_name,dep.department_name
           FROM healthcare_appointments a LEFT JOIN healthcare_doctors d ON d.doctor_id=a.doctor_id
           LEFT JOIN healthcare_departments dep ON dep.department_id=a.department_id
          WHERE a.patient_id=$1 ORDER BY a.starts_at DESC`, [patientId]
      );
      appointments.rows.forEach((row) => timeline.push({
        eventId: `appointment:${row.appointment_id}`, specialtyKey: 'healthcare', moduleCode: 'hc_appointment_management',
        menuKey: 'healthcare_crm', submenuKey: 'appointments',
        eventType: 'appointment', title: `Appointment${row.appointment_code ? ` · ${row.appointment_code}` : ''}`,
        summary: [row.doctor_name, row.department_name, row.visit_type === 'follow_up' ? 'Follow-up' : 'Consultation', row.remarks].filter(Boolean).join(' · '),
        status: row.status, occurredAt: row.starts_at, sourceType: 'healthcare_appointment', sourceId: row.appointment_id,
        metadata: { appointmentType: row.appointment_type, priority: row.priority },
      }));
    }

    if (can('feedback')) {
      const feedback = await req.tenantPool.query(
        `SELECT record_id,record_code,record_type,record_date,status,feedback_category,complaint_category,
                comments,complaint_description,rating,is_active
           FROM healthcare_patient_feedback_complaints WHERE patient_id=$1 ORDER BY record_date DESC,created_at DESC`, [patientId]
      );
      feedback.rows.forEach((row) => timeline.push({
        eventId: `feedback:${row.record_id}`, specialtyKey: 'healthcare', moduleCode: 'hc_feedback_complaints',
        menuKey: 'healthcare_crm', submenuKey: 'feedback',
        eventType: row.record_type, title: `${row.record_type === 'complaint' ? 'Complaint' : 'Feedback'}${row.record_code ? ` · ${row.record_code}` : ''}`,
        summary: [row.feedback_category || row.complaint_category, row.comments || row.complaint_description, row.rating ? `${row.rating}/5` : null].filter(Boolean).join(' · '),
        status: row.is_active ? row.status : 'inactive', occurredAt: row.record_date, sourceType: 'healthcare_feedback', sourceId: row.record_id,
      }));
    }

    if (can('call_logs','communication') || can('calls','activities')) {
      const callMenu=can('call_logs','communication')?'communication':'activities';
      const callSubmenu=callMenu==='communication'?'call_logs':'calls';
      const calls = await req.tenantPool.query(`SELECT call_id,direction,phone_number,call_status,outcome,duration_seconds,notes,
          COALESCE(started_at,created_at) AS occurred_at
        FROM calls WHERE patient_id=$1 ORDER BY COALESCE(started_at,created_at) DESC`,[patientId]);
      calls.rows.forEach((row)=>timeline.push({
        eventId:`call:${row.call_id}`,specialtyKey:'healthcare',moduleCode:'comm_calling',menuKey:callMenu,submenuKey:callSubmenu,
        eventType:'call',title:`${String(row.direction||'phone').replaceAll('_',' ')} call`,
        summary:[row.outcome,row.call_status,row.duration_seconds?`${row.duration_seconds}s`:null,row.notes].filter(Boolean).join(' · '),
        status:row.call_status||row.outcome||null,occurredAt:row.occurred_at,sourceType:'call',sourceId:row.call_id,
        metadata:{phoneNumber:row.phone_number,direction:row.direction},
      }));
    }

    if (can('sms','communication')) {
      const messages = await req.tenantPool.query(`SELECT message_id,channel,direction,recipient,sender,body,status,sent_at,status_updated_at
        FROM messages WHERE patient_id=$1 AND channel='sms' ORDER BY COALESCE(sent_at,status_updated_at) DESC NULLS LAST`,[patientId]);
      messages.rows.forEach((row)=>timeline.push({
        eventId:`message:${row.message_id}`,specialtyKey:'healthcare',moduleCode:`comm_${row.channel||'messaging'}`,menuKey:'communication',submenuKey:row.channel==='sms'?'sms':'sms',
        eventType:`${row.channel||'message'}_message`,title:`${String(row.direction||'').replaceAll('_',' ')} ${row.channel||'message'}`,
        summary:String(row.body||'').slice(0,240),status:row.status||null,occurredAt:row.sent_at||row.status_updated_at,
        sourceType:'message',sourceId:row.message_id,metadata:{recipient:row.recipient,sender:row.sender},
      }));
    }

    const tenantId = req.auth?.tenantId || req.tenantMeta?.tenant_id;
    if (tenantId && can('whatsapp','communication')) {
      await whatsappService.ensureSchema();
      const { rows: whatsappMessages } = await masterDb.query(`SELECT message_id,direction,message_type,body,status,timestamp,wa_id
        FROM public.whatsapp_messages WHERE tenant_id=$1 AND patient_id=$2 ORDER BY timestamp DESC`,[tenantId,patientId]);
      whatsappMessages.forEach((row)=>timeline.push({
        eventId:`whatsapp:${row.message_id}`,specialtyKey:'healthcare',moduleCode:'comm_whatsapp',menuKey:'communication',submenuKey:'whatsapp',
        eventType:'whatsapp_message',title:`${String(row.direction||'').replaceAll('_',' ')} WhatsApp message`,
        summary:String(row.body||row.message_type||'').slice(0,240),status:row.status||null,occurredAt:row.timestamp,
        sourceType:'whatsapp_message',sourceId:row.message_id,metadata:{messageType:row.message_type,phone:row.wa_id},
      }));
    }

    const generic = await req.tenantPool.query(
      `SELECT event_id,patient_id,specialty_key,module_code,menu_key,submenu_key,event_type,title,summary,status,occurred_at,source_type,source_id,metadata
         FROM healthcare_patient_timeline_events WHERE patient_id=$1 ORDER BY occurred_at DESC`, [patientId]
    );
    generic.rows.filter((row) => can(row.submenu_key)).forEach((row) => timeline.push({
      eventId: row.event_id, specialtyKey: row.specialty_key, moduleCode: row.module_code,
      eventType: row.event_type, title: row.title, summary: row.summary, status: row.status,
      occurredAt: row.occurred_at, sourceType: row.source_type, sourceId: row.source_id, metadata: row.metadata,
    }));

    const navigationTargets = [...new Map(timeline.filter((event) => event.submenuKey)
      .map((event) => [`${event.menuKey}.${event.submenuKey}`, { menuKey: event.menuKey, submenuKey: event.submenuKey }])).values()];
    const enabledTargets = await Promise.all(navigationTargets.map(async (target) => ({
      key: `${target.menuKey}.${target.submenuKey}`,
      enabled: await tenantModuleNavigationEnabled(tenantId, req.tenantPool, [target]),
    })));
    const enabledKeys = new Set(enabledTargets.filter((target) => target.enabled).map((target) => target.key));
    const visibleTimeline = timeline.filter((event) => !event.submenuKey || enabledKeys.has(`${event.menuKey}.${event.submenuKey}`));
    visibleTimeline.sort((a, b) => new Date(b.occurredAt || 0) - new Date(a.occurredAt || 0));
    return ok(res, { patient: patientResult.rows[0], timeline: visibleTimeline.map(({ menuKey, submenuKey, ...event }) => event) });
  } catch (err) { next(err); }
}

async function listPatientPeople(req, res, next) {
  try {
    const contactScope = visibleOwnerSql(req, 'contact.owner_user_id');
    const leadScope = visibleOwnerSql(req, 'lead.owner_user_id');
    const [contacts, leads] = await Promise.all([
      req.tenantPool.query(
        `SELECT contact.contact_id AS id, contact.name, contact.email,
                COALESCE(contact.phone,contact.mobile) AS phone, 'contact' AS type
           FROM contacts contact WHERE contact.status='active' AND (${contactScope.clause})
          ORDER BY contact.name LIMIT 500`, contactScope.params),
      req.tenantPool.query(
        `SELECT lead.lead_id AS id, lead.name, lead.email, lead.phone, 'lead' AS type
           FROM leads lead WHERE (${leadScope.clause}) ORDER BY lead.name LIMIT 500`, leadScope.params),
    ]);
    return ok(res, [...contacts.rows, ...leads.rows]);
  } catch (err) { next(err); }
}

async function resolvePatientPerson(pool, type, id) {
  if (!['contact', 'lead'].includes(type) || !id) return null;
  const table = type === 'contact' ? 'contacts' : 'leads';
  const key = type === 'contact' ? 'contact_id' : 'lead_id';
  const result = await pool.query(
    `SELECT name FROM ${table} WHERE ${key}=$1${type === 'contact' ? " AND status='active'" : ''}`,
    [id]
  );
  return result.rows[0] || null;
}

async function createPatient(req, res, next) {
  try {
    const d = req.body || {};
    if (!String(d.patientName || '').trim() || !Number.isInteger(Number(d.age)) || Number(d.age) < 0 || Number(d.age) > 120 || !['Male','Female','Other'].includes(d.gender) || !String(d.mobileNumber || '').trim()) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Enter patient name, valid age, gender, and mobile number.' } });
    }
    const source = d.registrationSource || d.linkedRecordType || 'walk_in';
    if (!['walk_in','lead','contact'].includes(source)) return res.status(400).json({ success: false, error: { code: 'INVALID_REGISTRATION_SOURCE', message: 'Choose Walk-in, Lead, or Contact as the registration source.' } });
    const linkedRecord = source === 'walk_in' ? null : await resolvePatientPerson(req.tenantPool, source, d.linkedRecordId);
    if (source !== 'walk_in' && !linkedRecord) return res.status(400).json({ success: false, error: { code: 'INVALID_PATIENT_LINK', message: 'Select an active contact or an existing lead for this registration source.' } });
    const patientName = String(linkedRecord?.name || d.patientName).trim();
    const result = await req.tenantPool.query(
      `INSERT INTO healthcare_patients
        (patient_name,date_of_birth,age,gender,mobile_number,alternate_number,email,blood_group,
         address,city,state,emergency_contact,registration_date,aadhaar_number,patient_type,patient_photo,
         linked_record_type,linked_record_id,linked_record_name,registration_source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,COALESCE($13::date,CURRENT_DATE),$14,$15,$16,$17,$18,$19,$20)
       RETURNING patient_id, patient_code, patient_name, date_of_birth, age, gender, mobile_number,
         alternate_number,email,blood_group,address,city,state,emergency_contact,registration_date,
         aadhaar_number,patient_type,patient_photo,linked_record_type,linked_record_id,linked_record_name,registration_source,is_active,created_at,updated_at`,
      [patientName, d.dateOfBirth || null, Number(d.age), d.gender, String(d.mobileNumber).trim(), d.alternateNumber || null,
       d.email || null, d.bloodGroup || null, d.address || null, d.city || null, d.state || null,
       d.emergencyContact || null, d.registrationDate || null, d.aadhaarNumber || null,
       d.patientType || 'New', d.patientPhoto || null, source === 'walk_in' ? null : source, source === 'walk_in' ? null : d.linkedRecordId, linkedRecord?.name || null, source]
    );
    return created(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function updatePatient(req, res, next) {
  try {
    const d = req.body || {};
    const source = d.registrationSource || d.linkedRecordType || 'walk_in';
    if (!['walk_in','lead','contact'].includes(source)) return res.status(400).json({ success: false, error: { code: 'INVALID_REGISTRATION_SOURCE', message: 'Choose Walk-in, Lead, or Contact as the registration source.' } });
    const linkedRecord = source === 'walk_in' ? null : await resolvePatientPerson(req.tenantPool, source, d.linkedRecordId);
    if (source !== 'walk_in' && !linkedRecord) return res.status(400).json({ success: false, error: { code: 'INVALID_PATIENT_LINK', message: 'Select an active contact or an existing lead for this registration source.' } });
    const patientName = String(linkedRecord?.name || d.patientName || '').trim();
    if (!patientName) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Enter the patient name.' } });
    const result = await req.tenantPool.query(
      `UPDATE healthcare_patients SET patient_name=$2,date_of_birth=$3,age=$4,gender=$5,
         mobile_number=$6,alternate_number=$7,email=$8,blood_group=$9,address=$10,city=$11,
         state=$12,emergency_contact=$13,registration_date=$14,aadhaar_number=$15,
         patient_type=$16,patient_photo=$17,linked_record_type=$18,linked_record_id=$19,
         linked_record_name=$20,registration_source=$21,updated_at=NOW()
       WHERE patient_id=$1
       RETURNING patient_id,patient_code,patient_name,date_of_birth,age,gender,mobile_number,
         alternate_number,email,blood_group,address,city,state,emergency_contact,registration_date,
         aadhaar_number,patient_type,patient_photo,linked_record_type,linked_record_id,linked_record_name,registration_source,is_active,created_at,updated_at`,
      [req.params.patientId, patientName, d.dateOfBirth || null, Number(d.age),
       d.gender, String(d.mobileNumber || '').trim(), d.alternateNumber || null, d.email || null,
       d.bloodGroup || null, d.address || null, d.city || null, d.state || null,
       d.emergencyContact || null, d.registrationDate, d.aadhaarNumber || null,
       d.patientType || 'New', d.patientPhoto || null, source === 'walk_in' ? null : source, source === 'walk_in' ? null : d.linkedRecordId, linkedRecord?.name || null, source]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'PATIENT_NOT_FOUND', message: 'Patient not found.' } });
    return ok(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function setPatientStatus(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `UPDATE healthcare_patients SET is_active=$2,updated_at=NOW() WHERE patient_id=$1
       RETURNING patient_id,is_active`, [req.params.patientId, Boolean(req.body?.isActive)]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'PATIENT_NOT_FOUND', message: 'Patient not found.' } });
    return ok(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function listDepartments(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT department.department_id, department.department_code, department.department_name,
              department.department_category_id, category.category_code,
              department.department_head_doctor_id,
              COALESCE(doctor.doctor_name,department.department_head) AS department_head,
              doctor.doctor_code AS department_head_code, department.description,
              department.contact_number, department.email, department.status,
              department.created_at, department.updated_at
         FROM healthcare_departments department
         LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id=department.department_head_doctor_id
         LEFT JOIN healthcare_department_categories category ON category.category_id=department.department_category_id
        WHERE department.department_category_id IS NOT NULL
        ORDER BY department.created_at DESC`
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function listDepartmentCategoryOptions(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT category.category_id,category.category_code,category.category_name,
              COALESCE(department.description,category.description) AS description,
              category.is_active,department.department_id AS assigned_department_id
         FROM healthcare_department_categories category
         LEFT JOIN healthcare_departments department ON department.department_category_id=category.category_id
        WHERE category.is_active=true ORDER BY category.category_name`
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function listDepartmentDoctors(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT doctor_id,doctor_code,doctor_name,specialty,status
         FROM healthcare_doctors ORDER BY doctor_name`
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function createDepartment(req, res, next) {
  try {
    const d = req.body || {};
    const category = await req.tenantPool.query(
      `SELECT category_id,category_name,description FROM healthcare_department_categories WHERE category_id=$1 AND is_active=true`,
      [d.departmentCategoryId]
    );
    if (!category.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_DEPARTMENT_CATEGORY', message: 'Choose a department category from the list.' } });
    const result = await req.tenantPool.query(
      `INSERT INTO healthcare_departments
         (department_category_id,department_name,department_head_doctor_id,department_head,description,contact_number,email,status)
       VALUES ($1,$2,$3,(SELECT doctor_name FROM healthcare_doctors WHERE doctor_id=$3),$4,$5,$6,$7)
       ON CONFLICT (department_category_id) WHERE department_category_id IS NOT NULL
       DO UPDATE SET department_name=EXCLUDED.department_name,
         department_head_doctor_id=EXCLUDED.department_head_doctor_id,department_head=EXCLUDED.department_head,
         description=EXCLUDED.description,contact_number=EXCLUDED.contact_number,email=EXCLUDED.email,
         status=EXCLUDED.status,updated_at=NOW()
       RETURNING department_id,department_code,department_name,department_category_id,department_head_doctor_id,department_head,description,
                 contact_number,email,status,created_at,updated_at`,
      [category.rows[0].category_id,category.rows[0].category_name,d.departmentHeadDoctorId || null,
       String(d.description || '').trim() || category.rows[0].description,
       d.contactNumber || null, d.email || null, d.status === 'inactive' ? 'inactive' : 'active']
    );
    return created(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function updateDepartment(req, res, next) {
  try {
    const d = req.body || {};
    const category = await req.tenantPool.query(
      `SELECT category_id,category_name,description FROM healthcare_department_categories WHERE category_id=$1 AND is_active=true`,
      [d.departmentCategoryId]
    );
    if (!category.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_DEPARTMENT_CATEGORY', message: 'Choose a department category from the list.' } });
    const result = await req.tenantPool.query(
      `UPDATE healthcare_departments SET department_category_id=$2,department_name=$3,department_head_doctor_id=$4,
         department_head=(SELECT doctor_name FROM healthcare_doctors WHERE doctor_id=$4),description=$5,
         contact_number=$6,email=$7,status=$8,updated_at=NOW()
       WHERE department_id=$1
       RETURNING department_id,department_code,department_name,department_category_id,department_head_doctor_id,department_head,description,
                 contact_number,email,status,created_at,updated_at`,
      [req.params.departmentId, category.rows[0].category_id,category.rows[0].category_name,d.departmentHeadDoctorId || null,
       String(d.description || '').trim() || category.rows[0].description, d.contactNumber || null, d.email || null,
       d.status === 'inactive' ? 'inactive' : 'active']
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found.' } });
    return ok(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function listDoctors(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT doctor.*,COALESCE(assigned.departments,'[]'::json) AS departments
         FROM healthcare_doctors doctor
         LEFT JOIN LATERAL (
           SELECT json_agg(json_build_object('department_id',department.department_id,'department_name',department.department_name,'department_code',department.department_code,'is_primary',assignment.is_primary) ORDER BY department.department_name) AS departments
             FROM healthcare_doctor_departments assignment
             JOIN healthcare_departments department ON department.department_id=assignment.department_id
            WHERE assignment.doctor_id=doctor.doctor_id
         ) assigned ON TRUE
        ORDER BY doctor.created_at DESC`
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function listDoctorAccountOptions(req, res, next) {
  try {
    const doctor = await req.tenantPool.query(
      'SELECT doctor_id FROM healthcare_doctors WHERE doctor_id=$1',
      [req.params.doctorId]
    );
    if (!doctor.rowCount) return res.status(404).json({ success: false, error: { code: 'DOCTOR_NOT_FOUND', message: 'Doctor not found.' } });
    const result = await req.tenantPool.query(
      `SELECT account.user_id AS id,account.user_name AS name,account.email,account.mobile,
              account.user_status AS status,role.role_name AS role_name
         FROM users account
         JOIN roles role ON role.role_id=account.role_id
         LEFT JOIN healthcare_doctors linked ON linked.user_id=account.user_id
         WHERE account.user_status IN ('active','invited')
          AND (linked.doctor_id IS NULL OR linked.doctor_id=$1)
        ORDER BY account.user_name`,
      [req.params.doctorId]
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function linkDoctorUserAccount(req, res, next) {
  try {
    const userId = req.body?.userId || null;
    if (userId) {
      const account = await req.tenantPool.query(
        `SELECT account.user_id FROM users account
         WHERE account.user_id=$1 AND account.user_status IN ('active','invited')`,
        [userId]
      );
      if (!account.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_USER_ACCOUNT', message: 'Choose an active or invited user account.' } });
    }
    const result = await req.tenantPool.query(
      `UPDATE healthcare_doctors SET user_id=$2,updated_at=NOW()
        WHERE doctor_id=$1
        RETURNING doctor_id,user_id`,
      [req.params.doctorId,userId]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'DOCTOR_NOT_FOUND', message: 'Doctor not found.' } });
    return ok(res, result.rows[0]);
  } catch (err) {
    if (err.code === '23505' && err.constraint === 'idx_healthcare_doctors_user_id') {
      return res.status(409).json({ success: false, error: { code: 'USER_ALREADY_LINKED', message: 'This account is already linked to another doctor.' } });
    }
    next(err);
  }
}

async function listDoctorDepartmentOptions(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT department_id,department_code,department_name,status FROM healthcare_departments ORDER BY department_name`
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function createDoctor(req, res, next) {
  try {
    const d = req.body || {};
    if (!String(d.doctorName || '').trim()) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Doctor name is required.' } });
    const client = await req.tenantPool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO healthcare_doctors
          (doctor_name,specialty,phone,email,status,gender,date_of_birth,profile_photo,qualification,
           certifications,experience_years,registration_number,consultation_fee,employment_type,joining_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15)
         RETURNING *`,
        [String(d.doctorName).trim(),d.specialty || null,d.phone || null,d.email || null,
         d.status === 'inactive' ? 'inactive' : 'active',d.gender || null,d.dateOfBirth || null,
         d.profilePhoto || null,d.qualification || null,JSON.stringify(Array.isArray(d.certifications) ? d.certifications : []),
         d.experienceYears === '' || d.experienceYears == null ? null : Number(d.experienceYears),
         d.registrationNumber || null,d.consultationFee === '' || d.consultationFee == null ? null : Number(d.consultationFee),
         d.employmentType || null,d.joiningDate || null]
      );
      await syncDoctorDepartments(client, result.rows[0].doctor_id, d.departmentIds);
      await client.query('COMMIT');
      return created(res, result.rows[0]);
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  } catch (err) { next(err); }
}

async function updateDoctor(req, res, next) {
  try {
    const d = req.body || {};
    if (!String(d.doctorName || '').trim()) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Doctor name is required.' } });
    const client = await req.tenantPool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE healthcare_doctors SET doctor_name=$2,specialty=$3,phone=$4,email=$5,status=$6,
           gender=$7,date_of_birth=$8,profile_photo=$9,qualification=$10,certifications=$11::jsonb,
           experience_years=$12,registration_number=$13,consultation_fee=$14,employment_type=$15,
           joining_date=$16,updated_at=NOW() WHERE doctor_id=$1 RETURNING *`,
        [req.params.doctorId,String(d.doctorName).trim(),d.specialty || null,d.phone || null,d.email || null,
         d.status === 'inactive' ? 'inactive' : 'active',d.gender || null,d.dateOfBirth || null,d.profilePhoto || null,
         d.qualification || null,JSON.stringify(Array.isArray(d.certifications) ? d.certifications : []),
         d.experienceYears === '' || d.experienceYears == null ? null : Number(d.experienceYears),
         d.registrationNumber || null,d.consultationFee === '' || d.consultationFee == null ? null : Number(d.consultationFee),
         d.employmentType || null,d.joiningDate || null]
      );
      if (!result.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ success: false, error: { code: 'DOCTOR_NOT_FOUND', message: 'Doctor not found.' } }); }
      await syncDoctorDepartments(client, req.params.doctorId, d.departmentIds);
      await client.query('COMMIT');
      return ok(res, result.rows[0]);
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  } catch (err) { next(err); }
}

async function syncDoctorDepartments(client, doctorId, departmentIds) {
  const ids = [...new Set((Array.isArray(departmentIds) ? departmentIds : []).filter(Boolean))];
  await client.query('DELETE FROM healthcare_doctor_departments WHERE doctor_id=$1', [doctorId]);
  if (!ids.length) return;
  const valid = await client.query(`SELECT department_id FROM healthcare_departments WHERE department_id=ANY($1::uuid[])`, [ids]);
  if (valid.rowCount !== ids.length) throw Object.assign(new Error('Choose valid departments.'), { status: 400, code: 'INVALID_DOCTOR_DEPARTMENT' });
  for (const [index, departmentId] of ids.entries()) {
    await client.query(`INSERT INTO healthcare_doctor_departments(doctor_id,department_id,is_primary) VALUES($1,$2,$3)`, [doctorId,departmentId,index === 0]);
  }
}

async function setDoctorStatus(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `UPDATE healthcare_doctors SET status=$2,updated_at=NOW() WHERE doctor_id=$1 RETURNING doctor_id,status`,
      [req.params.doctorId,req.body?.status === 'inactive' ? 'inactive' : 'active']
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'DOCTOR_NOT_FOUND', message: 'Doctor not found.' } });
    return ok(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function getDoctorProfile(req, res, next) {
  try {
    const doctorId = req.params.doctorId;
    const [doctor, roster, appointments, performance] = await Promise.all([
      req.tenantPool.query(
        `SELECT d.*,account.user_name AS linked_user_name,account.email AS linked_user_email,
                account.mobile AS linked_user_mobile,account.user_status AS linked_user_status,
                role.role_name AS linked_user_role,
                COALESCE((SELECT json_agg(json_build_object('department_id',dep.department_id,'department_name',dep.department_name,'is_primary',dd.is_primary) ORDER BY dep.department_name) FROM healthcare_doctor_departments dd JOIN healthcare_departments dep ON dep.department_id=dd.department_id WHERE dd.doctor_id=d.doctor_id),'[]'::json) AS departments
           FROM healthcare_doctors d
           LEFT JOIN users account ON account.user_id=d.user_id
           LEFT JOIN roles role ON role.role_id=account.role_id
          WHERE d.doctor_id=$1`, [doctorId]),
      req.tenantPool.query(`SELECT * FROM healthcare_doctor_roster WHERE doctor_id=$1 ORDER BY day_of_week`, [doctorId]),
      req.tenantPool.query(
        `SELECT a.appointment_id,a.appointment_code,a.patient_id,a.starts_at,a.status,a.visit_type,
                a.appointment_type,a.priority,a.remarks,a.consultation_fee,
                p.patient_name,p.patient_code,dep.department_name
           FROM healthcare_appointments a LEFT JOIN healthcare_patients p ON p.patient_id=a.patient_id
           LEFT JOIN healthcare_departments dep ON dep.department_id=a.department_id
          WHERE a.doctor_id=$1 ORDER BY a.starts_at DESC LIMIT 50`, [doctorId]),
      req.tenantPool.query(
        `SELECT COUNT(*)::int AS total_consultations,
          COUNT(*) FILTER(WHERE status='completed')::int AS completed_appointments,
          COUNT(*) FILTER(WHERE status='cancelled')::int AS cancelled_appointments,
          COUNT(*) FILTER(WHERE status='no_show')::int AS no_show_appointments,
          COUNT(*) FILTER(WHERE visit_type='new')::int AS new_patients,
          COUNT(*) FILTER(WHERE visit_type='follow_up')::int AS follow_up_patients,
          COALESCE(SUM(consultation_fee) FILTER(WHERE status='completed'),0)::numeric(12,2) AS revenue
         FROM healthcare_appointments WHERE doctor_id=$1`, [doctorId]),
    ]);
    if (!doctor.rowCount) return res.status(404).json({ success: false, error: { code: 'DOCTOR_NOT_FOUND', message: 'Doctor not found.' } });
    return ok(res, { doctor: doctor.rows[0], roster: roster.rows, appointments: appointments.rows, performance: performance.rows[0] });
  } catch (err) { next(err); }
}

async function getDoctorAppointmentAnalytics(req, res, next) {
  try {
    const { doctorId } = req.params;
    const { patientId = null, from = null, to = null } = req.query;
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!uuidPattern.test(doctorId) || (patientId && !uuidPattern.test(patientId))
      || (from && !datePattern.test(from)) || (to && !datePattern.test(to))) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_ANALYTICS_FILTER', message: 'Doctor, patient, or date filter is invalid.' } });
    }
    if (from && to && from > to) return res.status(400).json({ success: false, error: { code: 'INVALID_DATE_RANGE', message: 'From date must be before or equal to the to date.' } });
    const [summary, daily, appointments] = await Promise.all([
      req.tenantPool.query(
        `SELECT COUNT(*)::int AS total_appointments,
                COUNT(*) FILTER(WHERE a.status='completed')::int AS completed_appointments,
                COUNT(*) FILTER(WHERE a.visit_type='follow_up')::int AS follow_up_appointments,
                COUNT(*) FILTER(WHERE a.status='no_show')::int AS no_show_appointments,
                COUNT(DISTINCT a.patient_id)::int AS unique_patients,
                COALESCE(SUM(a.consultation_fee) FILTER(WHERE a.status='completed'),0)::numeric(12,2) AS revenue
           FROM healthcare_appointments a
          WHERE a.doctor_id=$1 AND ($2::uuid IS NULL OR a.patient_id=$2)
            AND ($3::date IS NULL OR a.starts_at >= $3::date)
            AND ($4::date IS NULL OR a.starts_at < ($4::date + INTERVAL '1 day'))`,
        [doctorId, patientId, from, to]
      ),
      req.tenantPool.query(
        `SELECT a.starts_at::date AS appointment_date,COUNT(*)::int AS visits,
                COUNT(*) FILTER(WHERE a.status='completed')::int AS completed,
                COUNT(*) FILTER(WHERE a.visit_type='follow_up')::int AS follow_ups,
                COUNT(*) FILTER(WHERE a.status='no_show')::int AS no_shows,
                COALESCE(SUM(a.consultation_fee) FILTER(WHERE a.status='completed'),0)::numeric(12,2) AS revenue
           FROM healthcare_appointments a
          WHERE a.doctor_id=$1 AND ($2::uuid IS NULL OR a.patient_id=$2)
            AND ($3::date IS NULL OR a.starts_at >= $3::date)
            AND ($4::date IS NULL OR a.starts_at < ($4::date + INTERVAL '1 day'))
          GROUP BY a.starts_at::date ORDER BY appointment_date DESC`,
        [doctorId, patientId, from, to]
      ),
      req.tenantPool.query(
        `SELECT a.appointment_id,a.appointment_code,a.patient_id,a.starts_at,a.status,a.visit_type,
                a.appointment_type,a.priority,a.remarks,a.consultation_fee,
                p.patient_name,p.patient_code,dep.department_name
           FROM healthcare_appointments a LEFT JOIN healthcare_patients p ON p.patient_id=a.patient_id
           LEFT JOIN healthcare_departments dep ON dep.department_id=a.department_id
          WHERE a.doctor_id=$1 AND ($2::uuid IS NULL OR a.patient_id=$2)
            AND ($3::date IS NULL OR a.starts_at >= $3::date)
            AND ($4::date IS NULL OR a.starts_at < ($4::date + INTERVAL '1 day'))
          ORDER BY a.starts_at DESC LIMIT 500`,
        [doctorId, patientId, from, to]
      ),
    ]);
    return ok(res, { summary: summary.rows[0], daily: daily.rows, appointments: appointments.rows, hasMore: Number(summary.rows[0].total_appointments) > appointments.rowCount });
  } catch (err) { next(err); }
}

async function getDoctorAppointmentOptions(req, res, next) {
  try {
    const [patients, departments] = await Promise.all([
      req.tenantPool.query(`SELECT patient_id,patient_code,patient_name,mobile_number FROM healthcare_patients WHERE is_active=true ORDER BY patient_name LIMIT 1000`),
      req.tenantPool.query(`SELECT department_id,department_name FROM healthcare_departments WHERE status='active' ORDER BY department_name`),
    ]);
    return ok(res, { patients: patients.rows, departments: departments.rows });
  } catch (err) { next(err); }
}

async function createHealthcareAppointment(req, res, next) {
  try {
    const d = req.body || {};
    if (!d.doctorId || !d.startsAt) return res.status(400).json({ success: false, error: { code: 'INVALID_APPOINTMENT', message: 'Doctor and appointment date/time are required.' } });
    const validStatuses = ['scheduled','completed','cancelled','no_show','reschedule_required'];
    const result = await req.tenantPool.query(
      `INSERT INTO healthcare_appointments(patient_id,doctor_id,department_id,starts_at,ends_at,status,visit_type,consultation_fee)
       SELECT $1,$2,$3,$4,$5,$6,$7,COALESCE($8,doctor.consultation_fee,0)
         FROM healthcare_doctors doctor WHERE doctor.doctor_id=$2
       RETURNING *`,
      [d.patientId || null,d.doctorId,d.departmentId || null,d.startsAt,d.endsAt || null,
       validStatuses.includes(d.status) ? d.status : 'scheduled',d.visitType === 'follow_up' ? 'follow_up' : 'new',
       d.consultationFee === '' || d.consultationFee == null ? null : Number(d.consultationFee)]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'DOCTOR_NOT_FOUND', message: 'Doctor not found.' } });
    await syncReferralsFromAppointment(req.auth, result.rows[0].appointment_id);
    return created(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function listHealthcareAppointments(req, res, next) {
  try {
    const result = await req.tenantPool.query(`SELECT a.appointment_id,a.appointment_code,a.patient_id,p.patient_code,p.patient_name,p.mobile_number,a.doctor_id,d.doctor_name,d.doctor_code,a.department_id,dep.department_name,a.starts_at,a.ends_at,a.status,a.appointment_type,a.priority,a.remarks,a.appointment_whatsapp_opt_in,
        COALESCE((SELECT json_agg(json_build_object('type',n.notification_type,'status',n.status,'lastError',n.last_error) ORDER BY n.scheduled_at)
          FROM healthcare_appointment_whatsapp_notifications n WHERE n.appointment_id=a.appointment_id),'[]'::json) AS whatsapp_notifications,a.created_at
      FROM healthcare_appointments a LEFT JOIN healthcare_patients p ON p.patient_id=a.patient_id
      JOIN healthcare_doctors d ON d.doctor_id=a.doctor_id LEFT JOIN healthcare_departments dep ON dep.department_id=a.department_id
      ORDER BY a.starts_at DESC LIMIT 2000`);
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function getHealthcareAppointmentOptions(req, res, next) {
  try {
    const [patients, departments, doctors] = await Promise.all([
      req.tenantPool.query(`SELECT patient_id,patient_code,patient_name,mobile_number FROM healthcare_patients WHERE is_active=true ORDER BY patient_name LIMIT 2000`),
      req.tenantPool.query(`SELECT department_id,department_name FROM healthcare_departments WHERE status='active' ORDER BY department_name`),
      req.tenantPool.query(`SELECT d.doctor_id,d.doctor_code,d.doctor_name,d.consultation_fee,COALESCE(json_agg(json_build_object('department_id',dd.department_id)) FILTER (WHERE dd.department_id IS NOT NULL),'[]'::json) AS departments FROM healthcare_doctors d LEFT JOIN healthcare_doctor_departments dd ON dd.doctor_id=d.doctor_id WHERE d.status='active' GROUP BY d.doctor_id ORDER BY d.doctor_name`),
    ]);
    return ok(res, { patients: patients.rows, departments: departments.rows, doctors: doctors.rows });
  } catch (err) { next(err); }
}

async function getHealthcareAppointmentSlots(req, res, next) {
  try {
    const { doctorId, date } = req.query;
    if (!doctorId || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return res.status(400).json({ success: false, error: { code: 'INVALID_SLOT_QUERY', message: 'Doctor and appointment date are required.' } });
    const [roster, availability, leave, booked] = await Promise.all([
      req.tenantPool.query(`SELECT * FROM healthcare_doctor_roster WHERE doctor_id=$1 AND day_of_week=EXTRACT(DOW FROM $2::date)::int AND is_working_day=true`, [doctorId,date]),
      req.tenantPool.query(`SELECT availability_type,starts_at,ends_at,capacity FROM healthcare_doctor_availability WHERE doctor_id=$1 AND starts_at < ($2::date + interval '1 day') AND ends_at > $2::date`, [doctorId,date]),
      req.tenantPool.query(`SELECT 1 FROM healthcare_doctor_leaves WHERE doctor_id=$1 AND approval_status='approved' AND from_date <= $2::date AND to_date >= $2::date LIMIT 1`, [doctorId,date]),
      req.tenantPool.query(`SELECT starts_at,ends_at FROM healthcare_appointments WHERE doctor_id=$1 AND starts_at::date=$2::date AND status NOT IN ('cancelled','no_show')`, [doctorId,date]),
    ]);
    if (leave.rowCount || !roster.rowCount) return ok(res, []);
    const schedule = roster.rows[0];
    const duration = Number(schedule.slot_duration || 30), slots = [];
    const toMinutes = (value) => { const [h,m] = String(value).slice(0,5).split(':').map(Number); return h*60+m; };
    const start = toMinutes(schedule.start_time), end = toMinutes(schedule.end_time);
    const intervals = availability.rows.map((row) => ({ type: row.availability_type, start: new Date(row.starts_at).getTime(), end: new Date(row.ends_at).getTime() }));
    const bookingRanges = booked.rows.map((row) => ({ start: new Date(row.starts_at).getTime(), end: row.ends_at ? new Date(row.ends_at).getTime() : new Date(row.starts_at).getTime()+duration*60000 }));
    for (let minute=start; minute+duration<=end; minute+=duration) {
      const time = `${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
      const slotStart = new Date(`${date}T${time}:00`).getTime(), slotEnd = slotStart+duration*60000;
      if (bookingRanges.some((range) => slotStart < range.end && slotEnd > range.start)) continue;
      const covering = intervals.filter((range) => slotStart < range.end && slotEnd > range.start);
      if (covering.some((range) => range.type === 'unavailable')) continue;
      if (covering.length && !covering.some((range) => range.type === 'temporary' || range.type === 'emergency')) continue;
      const endMinute = minute + duration;
      slots.push({ time, startsAt: `${date}T${time}:00`, endsAt: `${date}T${String(Math.floor(endMinute/60)).padStart(2,'0')}:${String(endMinute%60).padStart(2,'0')}:00`, emergencyOnly: covering.length > 0 && covering.every((range) => range.type === 'emergency') });
    }
    return ok(res, slots);
  } catch (err) { next(err); }
}

async function bookHealthcareAppointment(req, res, next) {
  try {
    const d = req.body || {};
    if (!d.patientId || !d.departmentId || !d.doctorId || !d.startsAt) return res.status(400).json({ success: false, error: { code: 'INVALID_APPOINTMENT', message: 'Patient, department, doctor, date and time are required.' } });
    const date = String(d.startsAt).slice(0,10);
    const [doctor, department] = await Promise.all([
      req.tenantPool.query(`SELECT doctor_id,consultation_fee FROM healthcare_doctors WHERE doctor_id=$1 AND status='active' AND EXISTS(SELECT 1 FROM healthcare_doctor_departments WHERE doctor_id=$1 AND department_id=$2)`, [d.doctorId,d.departmentId]),
      req.tenantPool.query(`SELECT department_id FROM healthcare_departments WHERE department_id=$1 AND status='active'`, [d.departmentId]),
    ]);
    if (!doctor.rowCount || !department.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_DOCTOR_DEPARTMENT', message: 'Choose a doctor assigned to the selected department.' } });
    const options = await req.tenantPool.query(`SELECT roster.slot_duration FROM healthcare_doctor_roster roster WHERE roster.doctor_id=$1 AND roster.day_of_week=EXTRACT(DOW FROM $2::date)::int AND roster.is_working_day=true`, [d.doctorId,date]);
    if (!options.rowCount) return res.status(400).json({ success: false, error: { code: 'NO_ROSTER', message: 'The doctor has no working roster on this date.' } });
    const duration = Number(options.rows[0].slot_duration || 30);
    const [hh,mm] = String(d.startsAt).slice(11,16).split(':').map(Number);
    const minute = hh*60+mm;
    const validSlot = await req.tenantPool.query(`SELECT 1 FROM healthcare_doctor_roster r WHERE r.doctor_id=$1 AND r.day_of_week=EXTRACT(DOW FROM $2::date)::int AND r.is_working_day AND $3::time >= r.start_time AND ($3::time + (r.slot_duration || ' minutes')::interval) <= r.end_time AND mod(($4 - extract(epoch FROM r.start_time::interval)::int/60)::int,r.slot_duration)=0 AND NOT EXISTS(SELECT 1 FROM healthcare_doctor_availability av WHERE av.doctor_id=$1 AND av.availability_type='unavailable' AND av.starts_at < $2::date + $3::time + (r.slot_duration || ' minutes')::interval AND av.ends_at > $2::date + $3::time) AND NOT EXISTS(SELECT 1 FROM healthcare_doctor_leaves l WHERE l.doctor_id=$1 AND l.approval_status='approved' AND l.from_date <= $2::date AND l.to_date >= $2::date) AND NOT EXISTS(SELECT 1 FROM healthcare_appointments a WHERE a.doctor_id=$1 AND a.status NOT IN ('cancelled','no_show') AND a.appointment_id IS DISTINCT FROM $5::uuid AND a.starts_at < $2::date + $3::time + (r.slot_duration || ' minutes')::interval AND COALESCE(a.ends_at,a.starts_at+(r.slot_duration || ' minutes')::interval) > $2::date + $3::time)`, [d.doctorId,date,`${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`,minute,req.params.appointmentId || null]);
    if (!validSlot.rowCount) return res.status(409).json({ success: false, error: { code: 'SLOT_UNAVAILABLE', message: 'That time slot is no longer available. Refresh the slots and choose another time.' } });
    const types = ['new_patient','returning_patient','regular_patient','emergency_patient','vip_patient'];
    const priorities = ['normal','emergency'];
    const status = ['scheduled','completed','cancelled','no_show','reschedule_required'].includes(d.status) ? d.status : 'scheduled';
    const endMinute = minute + duration;
    const endsAt = `${date}T${String(Math.floor(endMinute/60)).padStart(2,'0')}:${String(endMinute%60).padStart(2,'0')}:00`;
    const whatsappConsent = d.whatsappConsentConfirmed === true;
    if (whatsappConsent) {
      const config = await req.tenantPool.query(`SELECT COUNT(*)::int AS configured FROM healthcare_whatsapp_reminder_configs WHERE event_key IN ('appointment_confirmation','appointment_reminder') AND is_active=true`);
      if (config.rows[0]?.configured !== 2) return res.status(400).json({ success:false,error:{code:'APPOINTMENT_WHATSAPP_NOT_CONFIGURED',message:'Set up approved confirmation and reminder templates in Appointments → WhatsApp reminder settings before choosing WhatsApp consent.'} });
    }
    const values = [d.patientId,d.doctorId,d.departmentId,d.startsAt,endsAt,status,d.appointmentType==='returning_patient'?'follow_up':'new',d.consultationFee ? Number(d.consultationFee) : null,doctor.rows[0].consultation_fee,types.includes(d.appointmentType)?d.appointmentType:'new_patient',priorities.includes(d.priority)?d.priority:'normal',d.remarks||null,whatsappConsent,req.auth?.userId || null];
    if (req.params.appointmentId) {
      const previousResult = await req.tenantPool.query(`SELECT patient_id,doctor_id,department_id,starts_at,appointment_whatsapp_opt_in FROM healthcare_appointments WHERE appointment_id=$1`, [req.params.appointmentId]);
      const result = await req.tenantPool.query(`UPDATE healthcare_appointments SET patient_id=$2,doctor_id=$3,department_id=$4,starts_at=$5,ends_at=$6,status=$7,visit_type=$8,consultation_fee=COALESCE($9::numeric,$10::numeric,0),appointment_type=$11,priority=$12,remarks=$13,appointment_whatsapp_opt_in=$14,appointment_whatsapp_opt_in_at=CASE WHEN $14 THEN NOW() ELSE NULL END,appointment_whatsapp_opt_in_by=CASE WHEN $14 THEN $15::uuid ELSE NULL END,updated_at=NOW() WHERE appointment_id=$1 RETURNING *`, [req.params.appointmentId,...values]);
      if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'APPOINTMENT_NOT_FOUND', message: 'Appointment not found.' } });
      await syncReferralsFromAppointment(req.auth, result.rows[0].appointment_id);
      return ok(res,result.rows[0]);
    }
    const result = await req.tenantPool.query(`INSERT INTO healthcare_appointments(patient_id,doctor_id,department_id,starts_at,ends_at,status,visit_type,consultation_fee,appointment_type,priority,remarks) VALUES($1,$2,$3,$4,$5,$6,$7,COALESCE($8::numeric,$9::numeric,0),$10,$11,$12) RETURNING *`, [d.patientId,d.doctorId,d.departmentId,d.startsAt,endsAt,status,d.appointmentType==='returning_patient'?'follow_up':'new',d.consultationFee ? Number(d.consultationFee) : null,doctor.rows[0].consultation_fee,types.includes(d.appointmentType)?d.appointmentType:'new_patient',priorities.includes(d.priority)?d.priority:'normal',d.remarks||null]);
    await syncReferralsFromAppointment(req.auth, result.rows[0].appointment_id);
    return created(res,result.rows[0]);
      const previous = previousResult.rows[0];
      const changed = !previous || previous.patient_id !== d.patientId || previous.doctor_id !== d.doctorId || previous.department_id !== d.departmentId || new Date(previous.starts_at).getTime() !== new Date(d.startsAt).getTime() || previous.appointment_whatsapp_opt_in !== whatsappConsent;
      if (changed || status !== 'scheduled') {
        try {
          if (whatsappConsent && status === 'scheduled') await appointmentWhatsapp.scheduleForAppointment(req.tenantPool, { appointmentId: result.rows[0].appointment_id, startsAt: result.rows[0].starts_at, status, consentConfirmed: true, refreshConfirmation: true });
          else await appointmentWhatsapp.cancelForAppointment(req.tenantPool, result.rows[0].appointment_id);
        } catch (notificationError) { console.error('[HealthcareAppointmentWhatsApp] could not update queued notifications:', notificationError.message); }
      }
      return ok(res,result.rows[0]);
    }
    const result = await req.tenantPool.query(`INSERT INTO healthcare_appointments(patient_id,doctor_id,department_id,starts_at,ends_at,status,visit_type,consultation_fee,appointment_type,priority,remarks,appointment_whatsapp_opt_in,appointment_whatsapp_opt_in_at,appointment_whatsapp_opt_in_by) VALUES($1,$2,$3,$4,$5,$6,$7,COALESCE($8::numeric,$9::numeric,0),$10,$11,$12,$13,CASE WHEN $13 THEN NOW() ELSE NULL END,CASE WHEN $13 THEN $14::uuid ELSE NULL END) RETURNING *`, [d.patientId,d.doctorId,d.departmentId,d.startsAt,endsAt,status,d.appointmentType==='returning_patient'?'follow_up':'new',d.consultationFee ? Number(d.consultationFee) : null,doctor.rows[0].consultation_fee,types.includes(d.appointmentType)?d.appointmentType:'new_patient',priorities.includes(d.priority)?d.priority:'normal',d.remarks||null,whatsappConsent,req.auth?.userId || null]);
    let whatsappNotificationsQueued = 0, whatsappQueueError = null;
    if (whatsappConsent && status === 'scheduled') {
      try { whatsappNotificationsQueued = await appointmentWhatsapp.scheduleForAppointment(req.tenantPool, { appointmentId: result.rows[0].appointment_id, startsAt: result.rows[0].starts_at, status, consentConfirmed: true }); }
      catch (notificationError) { whatsappQueueError = notificationError.message; console.error('[HealthcareAppointmentWhatsApp] could not queue notifications:', notificationError.message); }
    }
    return created(res,{ ...result.rows[0], whatsappNotificationsQueued, whatsappQueueError });
  } catch (err) { next(err); }
}

async function deleteHealthcareAppointment(req, res, next) {
  try {
    const result = await req.tenantPool.query(`DELETE FROM healthcare_appointments WHERE appointment_id=$1 RETURNING appointment_id`, [req.params.appointmentId]);
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'APPOINTMENT_NOT_FOUND', message: 'Appointment not found.' } });
    return ok(res, { appointmentId: result.rows[0].appointment_id });
  } catch (err) { next(err); }
}

async function getHealthcareFeedbackOptions(req, res, next) {
  try {
    const [patients, departments, users, doctors] = await Promise.all([
      req.tenantPool.query(`SELECT patient_id,patient_code,patient_name,mobile_number FROM healthcare_patients ORDER BY patient_name`),
      req.tenantPool.query(`SELECT department_id,department_name FROM healthcare_departments ORDER BY department_name`),
      req.tenantPool.query(`SELECT u.user_id,u.user_name,r.role_name FROM users u LEFT JOIN roles r ON r.role_id=u.role_id WHERE u.user_status='active' ORDER BY u.user_name`),
      req.tenantPool.query(`SELECT doctor_id,doctor_name FROM healthcare_doctors WHERE status='active' ORDER BY doctor_name`),
    ]);
    return ok(res, { patients: patients.rows, departments: departments.rows, users: users.rows, doctors: doctors.rows });
  } catch (err) { next(err); }
}

async function listHealthcareFeedbackComplaints(req, res, next) {
  try {
    const result = await req.tenantPool.query(`SELECT r.*,p.patient_code,p.patient_name,p.mobile_number,a.appointment_code,dep.department_name,d.doctor_name,u.user_name AS assigned_to_name
      FROM healthcare_patient_feedback_complaints r
      JOIN healthcare_patients p ON p.patient_id=r.patient_id
      LEFT JOIN healthcare_appointments a ON a.appointment_id=r.appointment_id
      LEFT JOIN healthcare_departments dep ON dep.department_id=r.department_id
      LEFT JOIN healthcare_doctors d ON d.doctor_id=r.doctor_id
      LEFT JOIN users u ON u.user_id=r.assigned_to
      ORDER BY r.record_date DESC,r.created_at DESC LIMIT 3000`);
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function saveHealthcareFeedbackComplaint(req, res, next) {
  try {
    const d = req.body || {}, type = d.recordType;
    if (!['feedback','complaint'].includes(type) || !d.patientId) return res.status(400).json({ success: false, error: { code: 'INVALID_FEEDBACK_RECORD', message: 'Choose a record type and a registered patient.' } });
    const patient = await req.tenantPool.query(`SELECT patient_id FROM healthcare_patients WHERE patient_id=$1`, [d.patientId]);
    if (!patient.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_PATIENT', message: 'Choose a registered patient.' } });
    let appointmentId = null, departmentId = d.departmentId || null, doctorId = d.doctorId || null;
    if (d.appointmentId) {
      const appointment = await req.tenantPool.query(`SELECT appointment_id,department_id,doctor_id FROM healthcare_appointments WHERE appointment_id=$1 AND patient_id=$2`, [d.appointmentId,d.patientId]);
      if (!appointment.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_APPOINTMENT', message: 'Choose an appointment belonging to the selected patient.' } });
      appointmentId = appointment.rows[0].appointment_id;
      departmentId = appointment.rows[0].department_id || departmentId;
      doctorId = appointment.rows[0].doctor_id;
    }
    if (doctorId) {
      const doctor = await req.tenantPool.query(`SELECT 1 FROM healthcare_doctors d WHERE d.doctor_id=$1 AND d.status='active' AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM healthcare_doctor_departments dd WHERE dd.doctor_id=d.doctor_id AND dd.department_id=$2))`, [doctorId,departmentId]);
      if (!doctor.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_DOCTOR', message: 'Choose an active doctor assigned to the selected department.' } });
    }
    const feedbackCategories = ['Doctor consultation','Nursing services','Hospital cleanliness','Reception service','Waiting time','Pharmacy services','Laboratory services','Billing experience','Food and facilities','Overall hospital experience','Other'];
    const complaintCategories = ['Doctor-related complaints','Staff behaviour','Nursing complaints','Billing disputes','Appointment issues','Long waiting time','Cleanliness issues','Pharmacy complaints','Insurance-related complaints','Facility and infrastructure issues','Other'];
    const statuses = type === 'feedback' ? ['new','reviewed'] : ['new','in_progress','resolved','closed'];
    const category = type === 'feedback' ? d.feedbackCategory : d.complaintCategory;
    const validCategories = type === 'feedback' ? feedbackCategories : complaintCategories;
    if (!validCategories.includes(category)) return res.status(400).json({ success: false, error: { code: 'INVALID_CATEGORY', message: 'Choose a valid category.' } });
    if (type === 'feedback' && (!Number.isInteger(Number(d.rating)) || Number(d.rating)<1 || Number(d.rating)>5)) return res.status(400).json({ success: false, error: { code: 'INVALID_RATING', message: 'Rating must be between 1 and 5.' } });
    if (type === 'complaint' && !String(d.complaintDescription || '').trim()) return res.status(400).json({ success: false, error: { code: 'INVALID_COMPLAINT', message: 'Complaint description is required.' } });
    const status = statuses.includes(d.status) ? d.status : type === 'feedback' && d.status === 'closed' ? 'reviewed' : 'new';
    const values = [type,d.patientId,appointmentId,departmentId,doctorId,d.recordDate || new Date().toISOString().slice(0,10),type==='feedback'?Number(d.rating):null,type==='feedback'?d.feedbackType:null,type==='feedback'?category:null,type==='feedback'&&d.consultationSatisfied?Number(d.consultationSatisfied):null,type==='feedback'?(d.waitingAcceptable ?? null):null,type==='feedback'?(d.staffHelpful ?? null):null,type==='feedback'?(d.hospitalClean ?? null):null,type==='feedback'?(d.recommendHospital ?? null):null,type==='feedback'?d.comments||null:null,type==='complaint'?category:null,type==='complaint'?String(d.complaintDescription||'').trim():null,type==='complaint'&&['low','medium','high','critical'].includes(d.priority)?d.priority:null,type==='complaint'?d.assignedTo||null:null,type==='complaint'?d.dueDate||null:null,status,type==='complaint'?d.resolutionNotes||null:null];
    if (req.params.recordId) {
      const result = await req.tenantPool.query(`UPDATE healthcare_patient_feedback_complaints SET record_type=$2,patient_id=$3,appointment_id=$4,department_id=$5,doctor_id=$6,record_date=$7,rating=$8,feedback_type=$9,feedback_category=$10,consultation_satisfied=$11,waiting_acceptable=$12,staff_helpful=$13,hospital_clean=$14,recommend_hospital=$15,comments=$16,complaint_category=$17,complaint_description=$18,priority=$19,assigned_to=$20,due_date=$21,status=$22,resolution_notes=$23,updated_at=NOW() WHERE record_id=$1 RETURNING *`, [req.params.recordId,...values]);
      if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'RECORD_NOT_FOUND', message: 'Feedback or complaint record not found.' } });
      return ok(res,result.rows[0]);
    }
    const result = await req.tenantPool.query(`INSERT INTO healthcare_patient_feedback_complaints(record_type,patient_id,appointment_id,department_id,doctor_id,record_date,rating,feedback_type,feedback_category,consultation_satisfied,waiting_acceptable,staff_helpful,hospital_clean,recommend_hospital,comments,complaint_category,complaint_description,priority,assigned_to,due_date,status,resolution_notes) VALUES(${values.map((_,i)=>`$${i+1}`).join(',')}) RETURNING *`,values);
    return created(res,result.rows[0]);
  } catch (err) { next(err); }
}

async function setHealthcareFeedbackComplaintActive(req, res, next) {
  try {
    const result = await req.tenantPool.query(`UPDATE healthcare_patient_feedback_complaints SET is_active=$2,updated_at=NOW() WHERE record_id=$1 RETURNING record_id,is_active`, [req.params.recordId,Boolean(req.body?.isActive)]);
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'RECORD_NOT_FOUND', message: 'Feedback or complaint record not found.' } });
    return ok(res,result.rows[0]);
  } catch (err) { next(err); }
}

async function deleteHealthcareFeedbackComplaint(req, res, next) {
  try {
    const result = await req.tenantPool.query(`DELETE FROM healthcare_patient_feedback_complaints WHERE record_id=$1 RETURNING record_id`, [req.params.recordId]);
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'RECORD_NOT_FOUND', message: 'Feedback or complaint record not found.' } });
    return ok(res,{ recordId: result.rows[0].record_id });
  } catch (err) { next(err); }
}

async function getDoctorRoster(req, res, next) {
  try {
    const result = await req.tenantPool.query(`SELECT * FROM healthcare_doctor_roster WHERE doctor_id=$1 ORDER BY day_of_week`, [req.params.doctorId]);
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function saveDoctorRoster(req, res, next) {
  const client = await req.tenantPool.connect();
  try {
    const rows = Array.isArray(req.body?.roster) ? req.body.roster : [];
    if (rows.some((item) => !Number.isInteger(Number(item.dayOfWeek)) || Number(item.dayOfWeek) < 0 || Number(item.dayOfWeek) > 6)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_ROSTER', message: 'Choose a valid day for every roster row.' } });
    }
    await client.query('BEGIN');
    await client.query('DELETE FROM healthcare_doctor_roster WHERE doctor_id=$1', [req.params.doctorId]);
    for (const item of rows) {
      await client.query(
        `INSERT INTO healthcare_doctor_roster(doctor_id,day_of_week,start_time,end_time,slot_duration,daily_capacity,is_working_day,emergency_available)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [req.params.doctorId,Number(item.dayOfWeek),item.isWorkingDay === false ? null : item.startTime,
         item.isWorkingDay === false ? null : item.endTime,Number(item.slotDuration || 30),item.dailyCapacity || null,
         item.isWorkingDay !== false,Boolean(item.emergencyAvailable)]
      );
    }
    await client.query('COMMIT');
    const saved = await req.tenantPool.query(`SELECT * FROM healthcare_doctor_roster WHERE doctor_id=$1 ORDER BY day_of_week`, [req.params.doctorId]);
    return ok(res, saved.rows);
  } catch (err) { await client.query('ROLLBACK').catch(() => {}); next(err); }
  finally { client.release(); }
}

async function listDoctorAvailability(req, res, next) {
  try {
    const params = [];
    let where = '';
    if (req.query.doctorId) { params.push(req.query.doctorId); where = `WHERE availability.doctor_id=$${params.length}`; }
    const result = await req.tenantPool.query(
      `SELECT availability.*,doctor.doctor_name,doctor.doctor_code FROM healthcare_doctor_availability availability
       JOIN healthcare_doctors doctor ON doctor.doctor_id=availability.doctor_id ${where}
       ORDER BY availability.starts_at DESC LIMIT 500`, params);
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function createDoctorAvailability(req, res, next) {
  try {
    const d = req.body || {};
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (!d.doctorId || !datePattern.test(d.startDate || '') || !datePattern.test(d.endDate || '') ||
        !timePattern.test(d.startTime || '') || !timePattern.test(d.endTime || '') ||
        d.endDate < d.startDate || d.endTime <= d.startTime ||
        !['unavailable','temporary','emergency'].includes(d.availabilityType)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_AVAILABILITY', message: 'Choose a doctor, valid date range, daily time range, and change type.' } });
    }
    const firstDate = new Date(`${d.startDate}T00:00:00.000Z`);
    const lastDate = new Date(`${d.endDate}T00:00:00.000Z`);
    if (!Number.isFinite(firstDate.getTime()) || !Number.isFinite(lastDate.getTime()) ||
        firstDate.toISOString().slice(0, 10) !== d.startDate || lastDate.toISOString().slice(0, 10) !== d.endDate) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_AVAILABILITY_DATE', message: 'Choose valid start and end dates.' } });
    }
    const dayCount = Math.floor((lastDate.getTime() - firstDate.getTime()) / 86400000) + 1;
    if (!Number.isFinite(dayCount) || dayCount < 1 || dayCount > 90) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_AVAILABILITY_RANGE', message: 'Choose a date range of 90 days or less.' } });
    }

    const client = await req.tenantPool.connect();
    const rows = [];
    try {
      await client.query('BEGIN');
      for (let offset = 0; offset < dayCount; offset += 1) {
        const date = new Date(firstDate.getTime() + offset * 86400000).toISOString().slice(0, 10);
        const result = await client.query(
          `INSERT INTO healthcare_doctor_availability(doctor_id,starts_at,ends_at,availability_type,reason,capacity)
           VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
          [d.doctorId, `${date}T${d.startTime}:00`, `${date}T${d.endTime}:00`, d.availabilityType, d.reason || null, d.capacity || null]
        );
        rows.push(result.rows[0]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
    return created(res, rows);
  } catch (err) { next(err); }
}

async function deleteDoctorAvailability(req, res, next) {
  try {
    const result = await req.tenantPool.query(`DELETE FROM healthcare_doctor_availability WHERE availability_id=$1 RETURNING availability_id`, [req.params.availabilityId]);
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'AVAILABILITY_NOT_FOUND', message: 'Availability entry not found.' } });
    return ok(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function listDoctorLeaves(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT leave.leave_id,leave.doctor_id,doctor.doctor_name,doctor.doctor_code,leave.leave_type,
         leave.from_date,leave.to_date,leave.reason,leave.approval_status,leave.substitute_doctor_id,
         substitute.doctor_name AS substitute_doctor_name,leave.affected_appointments,leave.created_at
       FROM healthcare_doctor_leaves leave JOIN healthcare_doctors doctor ON doctor.doctor_id=leave.doctor_id
       LEFT JOIN healthcare_doctors substitute ON substitute.doctor_id=leave.substitute_doctor_id
       ORDER BY leave.created_at DESC LIMIT 500`);
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function createDoctorLeave(req, res, next) {
  try {
    const d = req.body || {};
    if (!d.doctorId || !d.leaveType || !d.fromDate || !d.toDate || !String(d.reason || '').trim()) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_LEAVE', message: 'Doctor, leave type, date range, and reason are required.' } });
    }
    const result = await req.tenantPool.query(
      `INSERT INTO healthcare_doctor_leaves(doctor_id,leave_type,from_date,to_date,reason,substitute_doctor_id,created_by)
       VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [d.doctorId,d.leaveType,d.fromDate,d.toDate,String(d.reason).trim(),d.substituteDoctorId || null,req.auth?.userId || null]);
    return created(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function reviewDoctorLeave(req, res, next) {
  const client = await req.tenantPool.connect();
  try {
    const { status, substituteDoctorId } = req.body || {};
    if (!['approved','rejected'].includes(status)) return res.status(400).json({ success: false, error: { code: 'INVALID_LEAVE_STATUS', message: 'Choose approved or rejected.' } });
    await client.query('BEGIN');
    const leave = await client.query(`SELECT * FROM healthcare_doctor_leaves WHERE leave_id=$1 AND approval_status='pending' FOR UPDATE`, [req.params.leaveId]);
    if (!leave.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ success: false, error: { code: 'LEAVE_NOT_PENDING', message: 'Pending leave request not found.' } }); }
    let affected = 0;
    if (status === 'approved') {
      const appts = await client.query(
        `SELECT appointment_id FROM healthcare_appointments WHERE doctor_id=$1 AND status='scheduled'
          AND starts_at::date BETWEEN $2 AND $3 FOR UPDATE`,
        [leave.rows[0].doctor_id,leave.rows[0].from_date,leave.rows[0].to_date]);
      affected = appts.rowCount;
      if (substituteDoctorId) {
        await client.query(`UPDATE healthcare_appointments SET doctor_id=$2,updated_at=NOW() WHERE appointment_id=ANY($1::uuid[])`, [appts.rows.map((row) => row.appointment_id),substituteDoctorId]);
      } else {
        await client.query(`UPDATE healthcare_appointments SET status='reschedule_required',updated_at=NOW() WHERE appointment_id=ANY($1::uuid[])`, [appts.rows.map((row) => row.appointment_id)]);
      }
    }
    const result = await client.query(
      `UPDATE healthcare_doctor_leaves SET approval_status=$2,substitute_doctor_id=COALESCE($3,substitute_doctor_id),
         affected_appointments=$4,reviewed_by=$5,reviewed_at=NOW() WHERE leave_id=$1 RETURNING *`,
      [req.params.leaveId,status,substituteDoctorId || null,affected,req.auth?.userId || null]);
    await client.query('COMMIT');
    return ok(res, result.rows[0]);
  } catch (err) { await client.query('ROLLBACK').catch(() => {}); next(err); }
  finally { client.release(); }
}

async function getDoctorPerformance(req, res, next) {
  try {
    const doctorId = req.query.doctorId || null;
    const from = req.query.from || '1900-01-01';
    const to = req.query.to || '2999-12-31';
    const summary = await req.tenantPool.query(
      `SELECT COUNT(*)::int AS total_consultations,
         COUNT(*) FILTER(WHERE status='completed')::int AS completed_appointments,
         COUNT(*) FILTER(WHERE status='cancelled')::int AS cancelled_appointments,
         COUNT(*) FILTER(WHERE status='no_show')::int AS no_show_appointments,
         COUNT(*) FILTER(WHERE visit_type='new')::int AS new_patients,
         COUNT(*) FILTER(WHERE visit_type='follow_up')::int AS follow_up_patients,
         COALESCE(SUM(consultation_fee) FILTER(WHERE status='completed'),0)::numeric(12,2) AS revenue
       FROM healthcare_appointments WHERE ($1::uuid IS NULL OR doctor_id=$1)
         AND starts_at::date BETWEEN $2::date AND $3::date`, [doctorId,from,to]);
    const byDepartment = await req.tenantPool.query(
      `SELECT COALESCE(dep.department_name,'Unassigned') AS department_name,COUNT(*)::int AS consultations,
         COUNT(*) FILTER(WHERE a.status='completed')::int AS completed,
         COALESCE(SUM(a.consultation_fee) FILTER(WHERE a.status='completed'),0)::numeric(12,2) AS revenue
       FROM healthcare_appointments a LEFT JOIN healthcare_departments dep ON dep.department_id=a.department_id
       WHERE ($1::uuid IS NULL OR a.doctor_id=$1) AND a.starts_at::date BETWEEN $2::date AND $3::date
       GROUP BY dep.department_name ORDER BY consultations DESC`, [doctorId,from,to]);
    return ok(res, { summary: summary.rows[0], departments: byDepartment.rows });
  } catch (err) { next(err); }
}

async function getDoctorReport(req, res, next) {
  try {
    const { type = 'directory', from = '1900-01-01', to = '2999-12-31' } = req.query;
    const reports = {
      directory: `SELECT doctor_code AS "Doctor ID",doctor_name AS "Doctor",specialty AS "Specialization",qualification AS "Qualification",experience_years AS "Experience",email AS "Email",phone AS "Mobile",status AS "Status" FROM healthcare_doctors ORDER BY doctor_name`,
      specialty: `SELECT COALESCE(specialty,'Unspecified') AS "Specialization",COUNT(*)::int AS "Doctor Count" FROM healthcare_doctors GROUP BY specialty ORDER BY "Doctor Count" DESC`,
      status: `SELECT status AS "Status",COUNT(*)::int AS "Doctor Count" FROM healthcare_doctors GROUP BY status ORDER BY status`,
      availability: `SELECT d.doctor_code AS "Doctor ID",d.doctor_name AS "Doctor",r.day_of_week AS "Day",r.start_time AS "Start",r.end_time AS "End",r.slot_duration AS "Slot Minutes",r.daily_capacity AS "Daily Capacity",r.emergency_available AS "Emergency" FROM healthcare_doctor_roster r JOIN healthcare_doctors d ON d.doctor_id=r.doctor_id WHERE r.is_working_day ORDER BY d.doctor_name,r.day_of_week`,
      leave: `SELECT d.doctor_code AS "Doctor ID",d.doctor_name AS "Doctor",l.leave_type AS "Leave Type",l.from_date AS "From",l.to_date AS "To",l.approval_status AS "Approval",l.affected_appointments AS "Affected Appointments" FROM healthcare_doctor_leaves l JOIN healthcare_doctors d ON d.doctor_id=l.doctor_id ORDER BY l.from_date DESC`,
      appointments: `SELECT d.doctor_code AS "Doctor ID",d.doctor_name AS "Doctor",COUNT(*)::int AS "Appointments",COUNT(*) FILTER(WHERE a.status='completed')::int AS "Completed",COUNT(*) FILTER(WHERE a.status='cancelled')::int AS "Cancelled",COUNT(*) FILTER(WHERE a.status='no_show')::int AS "No Shows" FROM healthcare_appointments a JOIN healthcare_doctors d ON d.doctor_id=a.doctor_id WHERE a.starts_at::date BETWEEN $1::date AND $2::date GROUP BY d.doctor_code,d.doctor_name ORDER BY d.doctor_name`,
      performance: `SELECT d.doctor_code AS "Doctor ID",d.doctor_name AS "Doctor",COUNT(*)::int AS "Consultations",COUNT(*) FILTER(WHERE a.status='completed')::int AS "Completed",COUNT(*) FILTER(WHERE a.visit_type='new')::int AS "New Patients",COUNT(*) FILTER(WHERE a.visit_type='follow_up')::int AS "Follow-ups",COALESCE(SUM(a.consultation_fee) FILTER(WHERE a.status='completed'),0)::numeric(12,2) AS "Revenue" FROM healthcare_appointments a JOIN healthcare_doctors d ON d.doctor_id=a.doctor_id WHERE a.starts_at::date BETWEEN $1::date AND $2::date GROUP BY d.doctor_code,d.doctor_name ORDER BY "Consultations" DESC`,
    };
    if (!reports[type]) return res.status(400).json({ success: false, error: { code: 'INVALID_REPORT', message: 'Choose a valid doctor report.' } });
    const params = ['appointments','performance'].includes(type) ? [from,to] : [];
    const result = await req.tenantPool.query(reports[type],params);
    return ok(res, { type, rows: result.rows });
  } catch (err) { next(err); }
}

async function updateHealthcareAppointmentStatus(req, res, next) {
  try {
    const allowed = ['scheduled', 'completed', 'cancelled', 'no_show', 'reschedule_required'];
    const status = req.body?.status;
    if (!allowed.includes(status)) return res.status(400).json({ success: false, error: { code: 'INVALID_APPOINTMENT_STATUS', message: 'Choose a valid appointment outcome.' } });
    const result = await req.tenantPool.query(
      `UPDATE healthcare_appointments SET status=$2,updated_at=NOW() WHERE appointment_id=$1 RETURNING appointment_id,status,updated_at,starts_at,appointment_whatsapp_opt_in,appointment_whatsapp_opt_in_at,appointment_whatsapp_opt_in_by`,
      [req.params.appointmentId, status]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'APPOINTMENT_NOT_FOUND', message: 'Appointment not found.' } });
    await syncReferralsFromAppointment(req.auth, result.rows[0].appointment_id);
    if (status === 'scheduled' && result.rows[0].appointment_whatsapp_opt_in) {
      try { await appointmentWhatsapp.scheduleForAppointment(req.tenantPool, { appointmentId: result.rows[0].appointment_id, startsAt: result.rows[0].starts_at, status, consentConfirmed: true }); }
      catch (notificationError) { console.error('[HealthcareAppointmentWhatsApp] could not reschedule notifications:', notificationError.message); }
    } else {
      await appointmentWhatsapp.cancelForAppointment(req.tenantPool, result.rows[0].appointment_id);
    }
    return ok(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function setDepartmentStatus(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `UPDATE healthcare_departments SET status=$2,updated_at=NOW() WHERE department_id=$1
       RETURNING department_id,status`,
      [req.params.departmentId, req.body?.status === 'inactive' ? 'inactive' : 'active']
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found.' } });
    return ok(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function listHealthcareDepartmentCategories(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT category.category_id,category.category_code,category.category_name,
              category.description,category.is_active,
              department.department_id AS assigned_department_id
         FROM healthcare_department_categories category
         LEFT JOIN healthcare_departments department
           ON department.department_category_id=category.category_id
        WHERE category.is_active=true
        ORDER BY category.category_name`
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function listHealthcareMasterDepartments(req, res, next) {
  try {
    const result = await req.tenantPool.query(
      `SELECT department.department_id,department.department_code,department.department_name,
              department.department_category_id,department.department_head_doctor_id,
              COALESCE(doctor.doctor_name,department.department_head) AS department_head,
              department.description,department.contact_number,department.email,department.status,
              category.category_code,category.category_name,category.description AS category_description
         FROM healthcare_departments department
         LEFT JOIN healthcare_doctors doctor ON doctor.doctor_id=department.department_head_doctor_id
         LEFT JOIN healthcare_department_categories category ON category.category_id=department.department_category_id
        WHERE department.department_category_id IS NOT NULL
        ORDER BY department.department_name`
    );
    return ok(res, result.rows);
  } catch (err) { next(err); }
}

async function addHealthcareMasterDepartment(req, res, next) {
  try {
    const d = req.body || {};
    const category = await req.tenantPool.query(
      `SELECT category_id,category_name,description FROM healthcare_department_categories
        WHERE category_id=$1 AND is_active=true`, [d.categoryId]
    );
    if (!category.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_DEPARTMENT_CATEGORY', message: 'Choose an available department category.' } });
    const result = await req.tenantPool.query(
      `INSERT INTO healthcare_departments
         (department_category_id,department_name,description)
       VALUES ($1,$2,$3)
       RETURNING department_id,department_code,department_name,department_category_id,
         department_head_doctor_id,department_head,description,contact_number,email,status,created_at,updated_at`,
      [category.rows[0].category_id,category.rows[0].category_name,String(d.description || '').trim() || category.rows[0].description]
    );
    return created(res, result.rows[0]);
  } catch (err) { next(err); }
}

async function updateHealthcareMasterDepartment(req, res, next) {
  try {
    const d = req.body || {};
    const category = await req.tenantPool.query(
      `SELECT category_id,category_name,description FROM healthcare_department_categories
        WHERE category_id=$1 AND is_active=true`, [d.categoryId]
    );
    if (!category.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_DEPARTMENT_CATEGORY', message: 'Choose an available department category.' } });
    const result = await req.tenantPool.query(
      `UPDATE healthcare_departments SET department_category_id=$2,department_name=$3,
         description=$4,updated_at=NOW()
       WHERE department_id=$1
       RETURNING department_id,department_code,department_name,department_category_id,
         department_head_doctor_id,department_head,description,contact_number,email,status,created_at,updated_at`,
      [req.params.departmentId,category.rows[0].category_id,category.rows[0].category_name,
       String(d.description || '').trim() || category.rows[0].description]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found.' } });
    return ok(res, result.rows[0]);
  } catch (err) { next(err); }
}

module.exports = {
  getCourses,
  createCourse,
  getApplications,
  getCustomers,
  getKyc,
  getLoans,
  getVisits,
  createVisit,
  getOrders,
  getTargets,
  listPatients,
  getPatientTimeline,
  listPatientPeople,
  createPatient,
  updatePatient,
  setPatientStatus,
  listDepartments,
  listDepartmentCategoryOptions,
  listDepartmentDoctors,
  createDepartment,
  updateDepartment,
  setDepartmentStatus,
  listHealthcareDepartmentCategories,
  listHealthcareMasterDepartments,
  addHealthcareMasterDepartment,
  updateHealthcareMasterDepartment,
  listDoctors,
  listDoctorAccountOptions,
  linkDoctorUserAccount,
  listDoctorDepartmentOptions,
  createDoctor,
  updateDoctor,
  setDoctorStatus,
  getDoctorProfile,
  getDoctorAppointmentAnalytics,
  getDoctorAppointmentOptions,
  createHealthcareAppointment,
  listHealthcareAppointments,
  getHealthcareAppointmentOptions,
  getHealthcareAppointmentSlots,
  bookHealthcareAppointment,
  deleteHealthcareAppointment,
  updateHealthcareAppointmentStatus,
  getHealthcareFeedbackOptions,
  listHealthcareFeedbackComplaints,
  saveHealthcareFeedbackComplaint,
  setHealthcareFeedbackComplaintActive,
  deleteHealthcareFeedbackComplaint,
  getDoctorRoster,
  saveDoctorRoster,
  listDoctorAvailability,
  createDoctorAvailability,
  deleteDoctorAvailability,
  listDoctorLeaves,
  createDoctorLeave,
  reviewDoctorLeave,
  getDoctorPerformance,
  getDoctorReport
};
