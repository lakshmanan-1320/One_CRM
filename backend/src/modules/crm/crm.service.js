const masterDb = require('../../infrastructure/masterDb');
const { LEAD_STATUSES, isValidStatusTransition } = require('../../config/leads.lifecycle');
const crmRepository = require('./repositories');
const { audit } = require('../../common/services/audit.service');
const ApiError = require('../../common/errors/ApiError');

const ALLOWED_TRANSITIONS = {
  new: ['assigned', 'contacted', 'qualified', 'nurturing', 'lost', 'disqualified'],
  assigned: ['contacted', 'qualified', 'nurturing', 'converted', 'lost', 'disqualified'],
  contacted: ['qualified', 'nurturing', 'converted', 'lost', 'disqualified'],
  qualified: ['nurturing', 'converted', 'lost', 'disqualified'],
  nurturing: ['contacted', 'qualified', 'converted', 'lost', 'disqualified'],
  converted: [], // terminal
  lost: ['new', 'contacted', 'qualified'], // allowed reopening
  disqualified: ['new', 'contacted', 'qualified'] // allowed reopening
};

async function listEntities(auth, table, visibleClause, visibleParams = []) {
  const r = await crmRepository.listEntities(auth, table, visibleClause, visibleParams);
  return r.rows;
}

async function listLeads(auth, filters, visibleClause, visibleParams = []) {
  return crmRepository.listLeads(auth, filters, visibleClause, visibleParams);
}

async function getLeadById(auth, id, visibleClause, visibleParams = []) {
  const lead = await crmRepository.getLeadById(auth, id, visibleClause, visibleParams);
  if (!lead) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }
  return lead;
}

async function listLeadTypes(auth) {
  const result = await crmRepository.listLeadTypes(auth);
  return result.rows;
}

async function getLeadTimeline(auth, id, visibility) {
  const result = await crmRepository.getLeadTimeline(auth, id, visibility);
  if (!result) throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  return result;
}

async function listCallOptions(auth, contactVisibility, leadVisibility) {
  return crmRepository.listCallOptions(auth, contactVisibility, leadVisibility);
}


async function isFormCustomizationAllowed(tenantId) {
  if (!tenantId) return true;
  try {
    const res = await masterDb.query(
      'SELECT settings FROM tenants WHERE tenant_id = $1',
      [tenantId]
    );
    const settings = res.rows[0]?.settings || {};
    return settings.can_customize_lead_form !== false;
  } catch (err) {
    return true;
  }
}

async function validateCustomFields(auth, data, isUpdate = false) {
  const hasSchema = await crmRepository.checkLeadsSchema(auth.tenantPool);
  if (!hasSchema) return;

  let activeFields = [];
  try {
    const fieldsRes = await auth.tenantPool.query(
      "SELECT * FROM field_definitions WHERE entity_type = 'leads' AND active = true"
    );
    activeFields = fieldsRes.rows;
  } catch (err) {
    return;
  }

  const rawCustom = { ...(data.customFields || data.custom_fields || {}) };

  const hasEmailOrPhoneField = activeFields.some(f => f.field_key === 'email' || f.field_key === 'phone');
  if (hasEmailOrPhoneField && !isUpdate) {
    const hasEmail = (data.email && String(data.email).trim()) || (rawCustom.email && String(rawCustom.email).trim());
    const hasPhone = (data.phone && String(data.phone).trim()) || (rawCustom.phone && String(rawCustom.phone).trim());
    if (!hasEmail && !hasPhone) {
      throw ApiError.badRequest('Either email or phone number is required', 'EMAIL_OR_PHONE_REQUIRED');
    }
  }

  for (const field of activeFields) {
    let val;
    const camel = field.field_key.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
    if (field.is_fixed || field.is_system) {
      val = data[field.field_key] !== undefined
        ? data[field.field_key]
        : (data[camel] !== undefined ? data[camel] : (rawCustom[field.field_key] !== undefined ? rawCustom[field.field_key] : rawCustom[camel]));
    } else {
      val = rawCustom[field.field_key] !== undefined
        ? rawCustom[field.field_key]
        : (rawCustom[camel] !== undefined ? rawCustom[camel] : (data[field.field_key] !== undefined ? data[field.field_key] : data[camel]));
    }

    if (!val && field.field_key === 'business_type') {
      val = data.businessType || 'B2C';
      data.businessType = val;
    }

    if (field.required) {
      if (!isUpdate || val !== undefined) {
        if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
          throw ApiError.badRequest(`Field '${field.label || field.field_key}' is required`, 'REQUIRED_FIELD_MISSING');
        }
      }
    }

    if (val !== undefined && val !== null && val !== '') {
      switch (field.field_type) {
        case 'number': {
          const num = Number(val);
          if (isNaN(num)) {
            throw ApiError.badRequest(`Field '${field.label}' must be a valid number`, 'INVALID_FIELD_TYPE');
          }
          break;
        }
        case 'currency': {
          const num = Number(val);
          if (isNaN(num)) {
            throw ApiError.badRequest(`Field '${field.label}' must be a valid currency amount`, 'INVALID_FIELD_TYPE');
          }
          break;
        }
        case 'date': {
          const parsed = Date.parse(val);
          if (isNaN(parsed)) {
            throw ApiError.badRequest(`Field '${field.label}' must be a valid date`, 'INVALID_FIELD_TYPE');
          }
          break;
        }
        case 'boolean': {
          if (typeof val !== 'boolean' && val !== 'true' && val !== 'false' && val !== 1 && val !== 0) {
            throw ApiError.badRequest(`Field '${field.label}' must be a boolean`, 'INVALID_FIELD_TYPE');
          }
          break;
        }
        case 'url': {
          try {
            new URL(String(val).startsWith('http') ? val : `https://${val}`);
          } catch {
            throw ApiError.badRequest(`Field '${field.label}' must be a valid URL`, 'INVALID_FIELD_TYPE');
          }
          break;
        }
        case 'select': {
          const opts = Array.isArray(field.options) ? field.options : [];
          if (opts.length > 0) {
            const validValues = opts.map(o => (typeof o === 'object' && o !== null ? (o.value ?? o.label) : o));
            if (!validValues.includes(val)) {
              throw ApiError.badRequest(`Invalid option for '${field.label}'. Allowed: ${validValues.join(', ')}`, 'INVALID_OPTION');
            }
          }
          break;
        }
        case 'multi-select': {
          const arr = Array.isArray(val) ? val : [val];
          const opts = Array.isArray(field.options) ? field.options : [];
          if (opts.length > 0) {
            const validValues = opts.map(o => (typeof o === 'object' && o !== null ? (o.value ?? o.label) : o));
            for (const item of arr) {
              if (!validValues.includes(item)) {
                throw ApiError.badRequest(`Invalid option '${item}' for '${field.label}'. Allowed: ${validValues.join(', ')}`, 'INVALID_OPTION');
              }
            }
          }
          break;
        }
      }

      if (!field.is_system) {
        rawCustom[field.field_key] = val;
      }
    }
  }

  data.customFields = rawCustom;
}

async function getFormSettings(auth) {
  return crmRepository.getFormSettings(auth);
}

async function updateFormSettings(auth, data) {
  const canCustomize = await isFormCustomizationAllowed(auth.tenantId);
  if (!canCustomize) {
    throw ApiError.forbidden('Lead form customization is disabled for this tenant by platform administration', 'FORM_CUSTOMIZATION_DISABLED');
  }
  return crmRepository.updateFormSettings(auth, data);
}

async function getFormSchema(auth) {
  const fields = await crmRepository.getFormSchema(auth);
  const canCustomize = await isFormCustomizationAllowed(auth.tenantId);
  const settings = await crmRepository.getFormSettings(auth);
  return {
    active: settings.active !== false,
    fields,
    can_customize_lead_form: canCustomize
  };
}

async function getFormFields(auth) {
  const fields = await crmRepository.getFormFields(auth);
  const canCustomize = await isFormCustomizationAllowed(auth.tenantId);
  return {
    fields,
    can_customize_lead_form: canCustomize
  };
}

async function createFormField(auth, fieldData) {
  const canCustomize = await isFormCustomizationAllowed(auth.tenantId);
  if (!canCustomize) {
    throw ApiError.forbidden('Lead form customization is disabled for this tenant by platform administration', 'FORM_CUSTOMIZATION_DISABLED');
  }

  const ALLOWED_TYPES = ['text', 'number', 'currency', 'date', 'select', 'multi-select', 'boolean', 'url', 'textarea'];
  if (!ALLOWED_TYPES.includes(fieldData.field_type)) {
    throw ApiError.badRequest(`Invalid field_type '${fieldData.field_type}'. Allowed: ${ALLOWED_TYPES.join(', ')}`, 'INVALID_FIELD_TYPE');
  }

  const key = (fieldData.field_key || '').trim().toLowerCase();
  if (!key || !/^[a-z][a-z0-9_]{1,60}$/.test(key)) {
    throw ApiError.badRequest('field_key must be snake_case alphanumeric starting with a letter', 'INVALID_FIELD_KEY');
  }

  const RESERVED_KEYS = [
    'id', 'lead_id', 'name', 'email', 'phone', 'business_type', 'company_name',
    'job_title', 'source_id', 'source', 'status', 'owner_user_id', 'lead_type_id',
    'contact_id', 'account_id', 'capture_method', 'source_details', 'next_follow_up_at',
    'notes', 'lost_reason', 'disqualification_reason', 'created_by', 'custom_fields',
    'created_at', 'updated_at', 'captured_at'
  ];
  if (RESERVED_KEYS.includes(key)) {
    throw ApiError.badRequest(`Field key '${key}' is a reserved system field name`, 'RESERVED_FIELD_KEY');
  }

  const existing = await crmRepository.getFieldDefinitionByKey(auth, key);
  if (existing) {
    throw ApiError.badRequest(`Field '${key}' already exists`, 'DUPLICATE_FIELD_KEY');
  }

  if (['select', 'multi-select'].includes(fieldData.field_type)) {
    if (!Array.isArray(fieldData.options) || fieldData.options.length === 0) {
      throw ApiError.badRequest(`Options array is required for ${fieldData.field_type} fields`, 'OPTIONS_REQUIRED');
    }
  }

  return crmRepository.createFormField(auth, {
    ...fieldData,
    field_key: key
  });
}

async function updateFormField(auth, fieldId, fieldData) {
  const canCustomize = await isFormCustomizationAllowed(auth.tenantId);
  if (!canCustomize) {
    throw ApiError.forbidden('Lead form customization is disabled for this tenant by platform administration', 'FORM_CUSTOMIZATION_DISABLED');
  }

  const existing = await crmRepository.getFieldDefinitionById(auth, fieldId);
  if (!existing) {
    throw ApiError.notFound('Field definition not found', 'FIELD_NOT_FOUND');
  }

  if (existing.is_platform_locked) {
    throw ApiError.badRequest(`Cannot modify platform locked field '${existing.field_key}'`, 'FIELD_PLATFORM_LOCKED');
  }

  if (existing.is_fixed) {
    if (fieldData.field_type && fieldData.field_type !== existing.field_type) {
      throw ApiError.badRequest(`Cannot change field type of fixed field '${existing.field_key}'`, 'FIXED_FIELD_LOCKED');
    }
    if (fieldData.active === false) {
      throw ApiError.badRequest(`Cannot deactivate fixed field '${existing.field_key}'`, 'FIXED_FIELD_LOCKED');
    }
    if (existing.required === true && fieldData.required === false) {
      throw ApiError.badRequest(`Cannot make required fixed field '${existing.field_key}' optional`, 'FIXED_FIELD_LOCKED');
    }
  }

  return crmRepository.updateFormField(auth, fieldId, fieldData);
}

async function deleteFormField(auth, fieldId) {
  const canCustomize = await isFormCustomizationAllowed(auth.tenantId);
  if (!canCustomize) {
    throw ApiError.forbidden('Lead form customization is disabled for this tenant by platform administration', 'FORM_CUSTOMIZATION_DISABLED');
  }

  const existing = await crmRepository.getFieldDefinitionById(auth, fieldId);
  if (!existing) {
    throw ApiError.notFound('Field definition not found', 'FIELD_NOT_FOUND');
  }

  if (existing.is_platform_locked) {
    throw ApiError.badRequest(`Cannot delete platform locked field '${existing.field_key}'`, 'FIELD_PLATFORM_LOCKED');
  }

  if (existing.is_fixed) {
    throw ApiError.badRequest(`Cannot delete fixed field '${existing.field_key}'`, 'FIXED_FIELD_LOCKED');
  }
  if (existing.is_system) {
    throw ApiError.badRequest(`Cannot delete system field '${existing.field_key}'`, 'SYSTEM_FIELD_LOCKED');
  }

  return crmRepository.deleteFormField(auth, fieldId);
}

async function reorderFormFields(auth, orderItems) {
  const canCustomize = await isFormCustomizationAllowed(auth.tenantId);
  if (!canCustomize) {
    throw ApiError.forbidden('Lead form customization is disabled for this tenant by platform administration', 'FORM_CUSTOMIZATION_DISABLED');
  }
  return crmRepository.reorderFormFields(auth, orderItems);
}

async function createLead(auth, data) {
  if (data.captureMethod === 'lead_form' || data.isFormSubmission) {
    const formSettings = await crmRepository.getFormSettings(auth);
    if (formSettings && formSettings.active === false) {
      throw ApiError.badRequest('Lead form is currently deactivated', 'LEAD_FORM_INACTIVE');
    }
  }

  const hasSchema = await crmRepository.checkLeadsSchema(auth.tenantPool);
  if (hasSchema && data.businessType === 'B2B' && (!data.companyName || !data.companyName.trim())) {
    throw ApiError.badRequest('Company name is required for B2B leads', 'COMPANY_NAME_REQUIRED');
  }

  await validateCustomFields(auth, data, false);

  const r = await crmRepository.createLead(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'leads', 'lead', created.id);
  return created;
}

async function updateLead(auth, id, data, visibleClause = 'TRUE', visibleParams = []) {
  await validateCustomFields(auth, data, true);
  const existing = await crmRepository.getLeadById(auth, id, visibleClause, visibleParams);
  if (!existing) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }

  const hasSchema = await crmRepository.checkLeadsSchema(auth.tenantPool);

  // Lifecycle state transition validation
  if (data.status && data.status !== existing.status) {
    if (existing.status === 'converted') {
      throw ApiError.badRequest('Converted leads cannot change status.', 'LEAD_ALREADY_CONVERTED');
    }

    const allowed = ALLOWED_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(data.status)) {
      throw ApiError.badRequest(
        `Cannot transition lead status from '${existing.status}' to '${data.status}'.`,
        'INVALID_STATUS_TRANSITION'
      );
    }

    if (hasSchema) {
      if (data.status === 'lost' && (!data.lostReason || !data.lostReason.trim())) {
        throw ApiError.badRequest('A reason is required when marking a lead as Lost.', 'LOST_REASON_REQUIRED');
      }

      if (data.status === 'disqualified' && (!data.disqualificationReason || !data.disqualificationReason.trim())) {
        throw ApiError.badRequest('A reason is required when marking a lead as Disqualified.', 'DISQUALIFICATION_REASON_REQUIRED');
      }
    }
  }

  if (hasSchema && data.businessType === 'B2B' && data.companyName !== undefined && (!data.companyName || !data.companyName.trim())) {
    throw ApiError.badRequest('Company name is required for B2B leads', 'COMPANY_NAME_REQUIRED');
  }

  const r = await crmRepository.updateLead(auth, id, data, visibleClause, visibleParams);
  if (!r.rowCount) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }
  const updated = r.rows[0];
  await audit(auth, 'update', 'leads', 'lead', id);
  if (data.status && data.status !== existing.status) {
    await crmRepository.createActivity(auth, {
      entityType: 'lead',
      entityId: id,
      activityType: 'system_event',
      subject: 'Lead status changed',
      description: `Status changed from ${existing.status} to ${data.status}`,
      metadata: { fromStatus: existing.status, toStatus: data.status }
    });
  }
  return updated;
}

async function assignLead(auth, id, data, visibleClause = 'TRUE', visibleParams = []) {
  const existing = await crmRepository.getLeadById(auth, id, visibleClause, visibleParams);
  if (!existing) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }

  const isClientAdmin = Boolean(auth.user?.is_client_admin);
  const assignmentScope = auth.permissionScope || auth.permission?.scope || (auth.type === 'platform' || isClientAdmin ? 'all' : 'own');
  if (data.ownerUserId && auth.tenantPool && assignmentScope !== 'all') {
    const teamCheck = await auth.tenantPool.query(
      `SELECT 1 FROM tenant_visible_user_ids($1,$2) AS visible(user_id) WHERE visible.user_id=$3 LIMIT 1`,
      [auth.userId, assignmentScope, data.ownerUserId]
    );
    if (!teamCheck.rowCount) {
      throw ApiError.forbidden(
        'Managers can only assign leads to users within their own team hierarchy',
        'ASSIGNEE_OUTSIDE_HIERARCHY'
      );
    }
  }

  let result;
  result = await crmRepository.assignLeadManual(auth, id, auth.userId, data.reason);
  await audit(auth, 'assign', 'leads', 'lead', id, { method: data.assignmentMethod, target: data.ownerUserId });
  return result;
}

async function convertLead(auth, id, options = {}, visibleClause = 'TRUE', visibleParams = []) {
  const existing = await crmRepository.getLeadById(auth, id, visibleClause, visibleParams);
  if (!existing) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }

  const result = await crmRepository.convertLead(auth, id, options);
  await audit(auth, 'convert', 'leads', 'lead', id, { contactId: result.contact?.contact_id || result.contactId });
  return result;
}

async function getLeadMeta(auth) {
  return crmRepository.getLeadMeta(auth);
}

async function getLeadMetrics(auth, visibleClause, visibleParams = []) {
  return crmRepository.getLeadMetrics(auth, visibleClause, visibleParams);
}

async function getLeadSources(auth) {
  return crmRepository.getLeadSources(auth);
}

async function toggleLeadSource(auth, sourceId, active) {
  const result = await crmRepository.toggleLeadSource(auth, sourceId, active);
  await audit(auth, 'update', 'lead_sources', 'lead_source', sourceId, { active });
  return result;
}

async function getEligibleAssignees(auth) {
  return crmRepository.getEligibleAssignees(auth);
}

async function getAssignmentRules(auth) {
  return crmRepository.getAssignmentRules(auth);
}

async function updateAssignmentRule(auth, ruleId, data) {
  const result = await crmRepository.updateAssignmentRule(auth, ruleId, data);
  await audit(auth, 'update', 'lead_assignment_rules', 'rule', ruleId);
  return result;
}

async function checkDuplicates(auth, query) {
  return crmRepository.checkDuplicateLeads(auth, query);
}

async function previewCsvImport(auth, { headers = [], sampleRows = [], mapping = {} }) {
  let activeFields = [];
  try {
    const fieldsRes = await auth.tenantPool.query(
      "SELECT * FROM field_definitions WHERE entity_type = 'leads' AND active = true ORDER BY display_order ASC, field_id ASC"
    );
    activeFields = fieldsRes.rows;
  } catch (err) {
    activeFields = [];
  }

  const suggestedMapping = { ...mapping };
  const normalize = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  headers.forEach((header) => {
    if (suggestedMapping[header]) return;
    const norm = normalize(header);
    for (const f of activeFields) {
      if (normalize(f.field_key) === norm || normalize(f.label) === norm) {
        suggestedMapping[header] = f.field_key;
        return;
      }
    }
    if (norm.includes('email') || norm === 'mail') {
      suggestedMapping[header] = 'email';
    } else if (norm.includes('phone') || norm.includes('mobile') || norm === 'tel' || norm === 'cell') {
      suggestedMapping[header] = 'phone';
    } else if (norm.includes('company') || norm.includes('organization') || norm === 'org') {
      suggestedMapping[header] = 'company_name';
    } else if (norm.includes('name')) {
      suggestedMapping[header] = 'name';
    }
  });

  const previewRows = [];
  let duplicateCount = 0;
  let validCount = 0;
  let errorCount = 0;

  for (let i = 0; i < sampleRows.length; i++) {
    const raw = sampleRows[i];
    const transformed = { customFields: {} };

    for (const [col, targetKey] of Object.entries(suggestedMapping)) {
      if (!targetKey || raw[col] === undefined) continue;
      const val = raw[col];
      if (['name', 'email', 'phone', 'companyName', 'company_name', 'businessType', 'business_type', 'title', 'notes', 'source'].includes(targetKey)) {
        transformed[targetKey] = val;
      } else {
        transformed.customFields[targetKey] = val;
      }
    }

    const rowErrors = [];
    if (!transformed.name || !String(transformed.name).trim()) {
      rowErrors.push('Name is required');
    }
    const hasEmail = (transformed.email && String(transformed.email).trim()) || (transformed.customFields?.email && String(transformed.customFields.email).trim());
    const hasPhone = (transformed.phone && String(transformed.phone).trim()) || (transformed.customFields?.phone && String(transformed.customFields.phone).trim());
    if (!hasEmail && !hasPhone) {
      rowErrors.push('Either email or phone number is required');
    }

    let isDuplicate = false;
    if (hasEmail || hasPhone) {
      try {
        const dup = await crmRepository.checkDuplicateLeads(auth, { email: transformed.email, phone: transformed.phone });
        if (dup?.hasDuplicates) {
          isDuplicate = true;
          duplicateCount++;
        }
      } catch (e) {}
    }

    if (rowErrors.length > 0) {
      errorCount++;
    } else {
      validCount++;
    }

    previewRows.push({
      rowIndex: i + 1,
      raw,
      transformed,
      isDuplicate,
      errors: rowErrors
    });
  }

  return {
    fields: activeFields.map((f) => ({
      field_key: f.field_key,
      label: f.label,
      data_type: f.field_type || f.data_type,
      required: f.required,
      is_fixed: f.is_fixed
    })),
    suggestedMapping,
    previewRows,
    stats: {
      totalSamples: sampleRows.length,
      validCount,
      duplicateCount,
      errorCount
    }
  };
}

async function batchImportLeads(auth, input = [], explicitMapping = null) {
  let leadsList = [];
  let mapping = explicitMapping;
  let defaultSourceId = null;
  let assignmentMode = 'manual';

  if (Array.isArray(input)) {
    leadsList = input;
  } else if (input && Array.isArray(input.leads)) {
    leadsList = input.leads;
    mapping = input.mapping || mapping;
    defaultSourceId = input.leadSourceId || input.sourceId || null;
    assignmentMode = input.assignmentMode || 'manual';
  } else {
    throw ApiError.badRequest('An array of leads is required for import.', 'INVALID_IMPORT_PAYLOAD');
  }

  if (leadsList.length === 0) {
    throw ApiError.badRequest('An array of leads is required for import.', 'INVALID_IMPORT_PAYLOAD');
  }

  let imported = 0;
  let skipped = 0;
  const errors = [];

  for (let i = 0; i < leadsList.length; i++) {
    let item = leadsList[i];
    try {
      if (mapping && typeof mapping === 'object') {
        const transformed = { customFields: {} };
        for (const [col, targetKey] of Object.entries(mapping)) {
          if (!targetKey || item[col] === undefined) continue;
          const val = item[col];
          if (['name', 'email', 'phone', 'companyName', 'company_name', 'businessType', 'business_type', 'title', 'notes', 'source'].includes(targetKey)) {
            transformed[targetKey] = val;
          } else {
            transformed.customFields[targetKey] = val;
          }
        }
        item = { ...item, ...transformed };
      }

      if (!item.name || !item.name.trim()) {
        skipped++;
        errors.push({ row: i + 1, error: 'Name is required' });
        continue;
      }

      const hasEmail = (item.email && String(item.email).trim()) || (item.customFields?.email && String(item.customFields.email).trim()) || (item.custom_fields?.email && String(item.custom_fields.email).trim());
      const hasPhone = (item.phone && String(item.phone).trim()) || (item.customFields?.phone && String(item.customFields.phone).trim()) || (item.custom_fields?.phone && String(item.custom_fields.phone).trim());
      if (!hasEmail && !hasPhone) {
        skipped++;
        errors.push({ row: i + 1, error: 'Either email or phone number is required' });
        continue;
      }

      await validateCustomFields(auth, item, false);

      const dup = await crmRepository.checkDuplicateLeads(auth, { email: item.email, phone: item.phone });
      const sourceDetails = {
        importRow: i + 1,
        duplicateWarning: dup.hasDuplicates,
        duplicateMatches: dup.matches || []
      };

      let ownerId = item.ownerUserId || item.assignedTo || null;
      if (!ownerId && assignmentMode === 'round_robin') {
        try {
          const rr = await assignLeadRoundRobin(auth);
          if (rr?.assigned) {
            ownerId = rr.assignedTo;
          }
        } catch (e) {}
      }

      const sourceId = item.sourceId || item.leadSourceId || defaultSourceId || null;

      await crmRepository.createLead(auth, {
        ...item,
        ownerUserId: ownerId || auth.userId,
        sourceId: sourceId || item.sourceId,
        captureMethod: 'import',
        sourceDetails
      });
      imported++;
    } catch (err) {
      skipped++;
      errors.push({ row: i + 1, error: err.message });
    }
  }

  await audit(auth, 'import', 'leads', 'lead', null, { imported, skipped });
  return { imported, skipped, total: leadsList.length, errors };
}

async function intakeLead(auth, data) {
  const hasEmail = data.email && String(data.email).trim();
  const hasPhone = data.phone && String(data.phone).trim();
  if (!hasEmail && !hasPhone) {
    throw ApiError.badRequest('Either email or phone number is required', 'EMAIL_OR_PHONE_REQUIRED');
  }
  if (!data.name || !data.name.trim()) {
    throw ApiError.badRequest('Lead name is required.', 'NAME_REQUIRED');
  }

  if (data.businessType === 'B2B' && (!data.companyName || !data.companyName.trim())) {
    throw ApiError.badRequest('Company name is required for B2B leads.', 'COMPANY_NAME_REQUIRED');
  }

  const dupCheck = await crmRepository.checkDuplicateLeads(auth, { email: data.email, phone: data.phone });

  const leadPayload = {
    ...data,
    captureMethod: data.captureMethod || 'digital_intake',
    sourceDetails: {
      ...(data.sourceDetails || {}),
      duplicateWarning: dupCheck.hasDuplicates,
      duplicateCount: dupCheck.matches.length
    }
  };

  const r = await crmRepository.createLead(auth, leadPayload);
  const lead = r.rows[0];

  if (data.autoAssign) {
    try {
      await crmRepository.assignLeadRoundRobin(auth, lead.id);
    } catch (err) {
      console.warn('[intakeLead] Auto-assignment skipped:', err.message);
    }
  }

  await audit(auth, 'intake', 'leads', 'lead', lead.id);
  return {
    lead,
    duplicateWarning: dupCheck.hasDuplicates,
    duplicateMatches: dupCheck.matches
  };
}

async function deleteLead(auth, id, visibleClause = 'TRUE', visibleParams = []) {
  const r = await crmRepository.deleteLead(auth, id, visibleClause, visibleParams);
  if (!r.rowCount) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }
  await audit(auth, 'delete', 'leads', 'lead', id);
  return { deleted: true, id };
}

async function createContact(auth, data) {
  const r = await crmRepository.createContact(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'contacts', 'contact', created.id);
  return created;
}

async function createAccount(auth, data) {
  const r = await crmRepository.createAccount(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'accounts', 'account', created.id);
  return created;
}

async function createDeal(auth, data) {
  const r = await crmRepository.createDeal(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'deals', 'deal', created.id);
  return created;
}

async function createTask(auth, data) {
  const r = await crmRepository.createTask(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'tasks', 'task', created.id);
  return created;
}

async function updateTask(auth, id, data, visibleClause, visibleParams = []) {
  const r = await crmRepository.updateTask(auth, id, data, visibleClause, visibleParams);
  if (!r.rowCount) throw ApiError.notFound('Task not found or outside your visibility scope', 'TASK_NOT_FOUND');
  await audit(auth, 'update', 'tasks', 'task', id);
  return r.rows[0];
}

async function deleteTask(auth, id, visibleClause, visibleParams = []) {
  const r = await crmRepository.deleteTask(auth, id, visibleClause, visibleParams);
  if (!r.rowCount) throw ApiError.notFound('Task not found or outside your visibility scope', 'TASK_NOT_FOUND');
  await audit(auth, 'delete', 'tasks', 'task', id);
  return { deleted: true, id };
}

async function setTaskActive(auth, id, isActive, visibleClause, visibleParams = []) {
  const result = await crmRepository.setTaskActive(auth, id, isActive, visibleClause, visibleParams);
  if (!result.rowCount) throw ApiError.notFound('Task not found or outside your visibility scope', 'TASK_NOT_FOUND');
  await audit(auth, 'update', 'tasks', 'task', id);
  return result.rows[0];
}

async function respondToTask(auth, id, data) {
  const result = await crmRepository.respondToTask(auth, id, data);
  if (!result.rowCount) throw ApiError.notFound('Task not found or not assigned to you', 'TASK_NOT_FOUND');
  await audit(auth, 'respond', 'tasks', 'task', id);
  return result.rows[0];
}

async function listTaskAssignees(auth, scope = 'own') {
  const result = await crmRepository.listTaskAssignees(auth, scope);
  return result.rows;
}

async function listTaskCategories(auth) {
  const result = await crmRepository.listTaskCategories(auth);
  return result.rows;
}

async function createTaskCategory(auth, data) {
  const result = await crmRepository.createTaskCategory(auth, data);
  const category = result.rows[0];
  await audit(auth, 'create', 'task_categories', 'task_category', category.id);
  return category;
}

async function updateTaskCategory(auth, id, data) {
  const result = await crmRepository.updateTaskCategory(auth, id, data);
  if (!result.rowCount) throw ApiError.notFound('Task category not found', 'TASK_CATEGORY_NOT_FOUND');
  await audit(auth, 'update', 'task_categories', 'task_category', id);
  return result.rows[0];
}

async function deleteTaskCategory(auth, id) {
  const result = await crmRepository.deleteTaskCategory(auth, id);
  if (!result.rowCount) throw ApiError.notFound('Task category not found', 'TASK_CATEGORY_NOT_FOUND');
  await audit(auth, 'delete', 'task_categories', 'task_category', id);
  return { deleted: true, id };
}

function validateCallRelations(data) {
  const hasContact = Boolean(data.contactId);
  const hasLead = Boolean(data.leadId);
  if (hasContact === hasLead) {
    throw ApiError.badRequest('Choose one Contact or Lead for this call', 'INVALID_CALL_PARTICIPANT');
  }
  if (Boolean(data.entityType) !== Boolean(data.entityId)) {
    throw ApiError.badRequest('Choose both a linked record type and record', 'INVALID_CALL_LINK');
  }
}

async function createCall(auth, data) {
  validateCallRelations(data);
  const result = await crmRepository.createCall(auth, data);
  const created = result.rows[0];
  await audit(auth, 'create', 'calls', 'call', created.id);
  return created;
}

async function updateCall(auth, id, data, visibleClause, visibleParams = []) {
  validateCallRelations(data);
  const result = await crmRepository.updateCall(auth, id, data, visibleClause, visibleParams);
  if (!result.rowCount) throw ApiError.notFound('Call not found or outside your visibility scope', 'CALL_NOT_FOUND');
  await audit(auth, 'update', 'calls', 'call', id);
  return result.rows[0];
}

async function setCallActive(auth, id, isActive, visibleClause, visibleParams = []) {
  const result = await crmRepository.setCallActive(auth, id, isActive, visibleClause, visibleParams);
  if (!result.rowCount) throw ApiError.notFound('Call not found or outside your visibility scope', 'CALL_NOT_FOUND');
  await audit(auth, 'update', 'calls', 'call', id);
  return result.rows[0];
}

async function deleteCall(auth, id, visibleClause, visibleParams = []) {
  const result = await crmRepository.deleteCall(auth, id, visibleClause, visibleParams);
  if (!result.rowCount) throw ApiError.notFound('Call not found or outside your visibility scope', 'CALL_NOT_FOUND');
  await audit(auth, 'delete', 'calls', 'call', id);
  return { deleted: true, id };
}

async function createActivity(auth, data) {
  const r = await crmRepository.createActivity(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'activities', 'activity', created.id);
  return created;
}

async function listFollowUps(auth, visibility) {
  const result = await crmRepository.listFollowUps(auth, visibility);
  return result.rows;
}

async function createFollowUp(auth, data) {
  const result = await crmRepository.createFollowUp(auth, data);
  const created = result.rows[0];
  await audit(auth, 'create', 'follow_ups', 'follow_up', created.id);
  return created;
}

async function updateFollowUp(auth, id, data, visibility) {
  const result = await crmRepository.updateFollowUp(auth, id, data, visibility);
  if (!result.rowCount) throw ApiError.notFound('Follow-up not found or outside your visibility scope', 'FOLLOW_UP_NOT_FOUND');
  await audit(auth, 'update', 'follow_ups', 'follow_up', id);
  return result.rows[0];
}

async function deleteFollowUp(auth, id, visibility) {
  const result = await crmRepository.deleteFollowUp(auth, id, visibility);
  if (!result.rowCount) throw ApiError.notFound('Follow-up not found or outside your visibility scope', 'FOLLOW_UP_NOT_FOUND');
  await audit(auth, 'delete', 'follow_ups', 'follow_up', id);
  return { deleted: true, id };
}

async function setFollowUpActive(auth, id, isActive, visibility) {
  const result = await crmRepository.setFollowUpActive(auth, id, isActive, visibility);
  if (!result.rowCount) throw ApiError.notFound('Follow-up not found or outside your visibility scope', 'FOLLOW_UP_NOT_FOUND');
  await audit(auth, 'update', 'follow_ups', 'follow_up', id);
  return result.rows[0];
}

async function listNotes(auth, visibility) {
  const result = await crmRepository.listNotes(auth, visibility);
  return result.rows;
}

async function listNoteOptions(auth, contactVisibility, leadVisibility) {
  // Use the same contact/lead source and visibility rules as the Calls picker.
  // Keep author lookup independent so an author-query issue cannot hide all records.
  const [callOptions, users] = await Promise.all([
    crmRepository.listCallOptions(auth, contactVisibility, leadVisibility),
    crmRepository.listNoteAuthors(auth).catch(() => ({ rows: [] })),
  ]);
  return {
    contacts: callOptions.contacts,
    leads: callOptions.leads,
    leadTypes: callOptions.leadTypes,
    users: users.rows,
  };
}

async function validateNoteRelations(auth, data, entityVisibility) {
  const entity = await crmRepository.noteEntityExists(auth, data.entityType, data.entityId, entityVisibility);
  if (!entity.rowCount) throw ApiError.badRequest('Choose an existing lead or contact', 'INVALID_NOTE_LINK');
  const author = await crmRepository.noteAuthorExists(auth, data.authorId);
  if (!author.rowCount) throw ApiError.badRequest('Choose an active non-admin author', 'INVALID_NOTE_AUTHOR');
}

async function createNote(auth, data, entityVisibility) {
  await validateNoteRelations(auth, data, entityVisibility);
  const result = await crmRepository.createNote(auth, data);
  const created = result.rows[0];
  await audit(auth, 'create', 'notes', 'note', created.id);
  return created;
}

async function updateNote(auth, id, data, visibility, entityVisibility) {
  await validateNoteRelations(auth, data, entityVisibility);
  const result = await crmRepository.updateNote(auth, id, data, visibility);
  if (!result.rowCount) throw ApiError.notFound('Note not found or outside your visibility scope', 'NOTE_NOT_FOUND');
  await audit(auth, 'update', 'notes', 'note', id);
  return result.rows[0];
}

async function setNoteActive(auth, id, isActive, visibility) {
  const result = await crmRepository.setNoteActive(auth, id, isActive, visibility);
  if (!result.rowCount) throw ApiError.notFound('Note not found or outside your visibility scope', 'NOTE_NOT_FOUND');
  await audit(auth, 'update', 'notes', 'note', id, { isActive });
  return result.rows[0];
}

async function getTeam(auth) {
  const r = await crmRepository.findTeam(auth);
  return r.rows;
}


// ─── LEAD MANAGEMENT FEATURES (L2 - L6) ────────────────────────────────────

async function getLeadCounts(auth, visibleClause, visibleParams) {
  return crmRepository.getLeadCounts(auth, visibleClause, visibleParams);
}

async function getTeamLeadsProgress(auth, visibleClause, visibleParams) {
  return crmRepository.getTeamLeadsProgress(auth, visibleClause, visibleParams);
}

async function getMyFollowUps(auth, filter) {
  return crmRepository.getMyFollowUps(auth, filter);
}

async function createLeadFollowUp(auth, leadId, data, visibleClause, visibleParams) {
  // Verify lead exists and is within scope
  await getLeadById(auth, leadId, visibleClause, visibleParams);
  const followUp = await crmRepository.createLeadFollowUp(auth, leadId, data);
  await audit(auth, 'create', 'follow_ups', 'follow_up', followUp.follow_up_id, { leadId });
  return followUp;
}

async function updateFollowUpStatus(auth, followUpId, status) {
  const followUp = await crmRepository.updateFollowUpStatus(auth, followUpId, status);
  await audit(auth, 'update', 'follow_ups', 'follow_up', followUpId, { status });
  return followUp;
}

async function snoozeFollowUp(auth, followUpId, scheduledAt, reason) {
  const followUp = await crmRepository.snoozeFollowUp(auth, followUpId, scheduledAt, reason);
  await audit(auth, 'snooze', 'follow_ups', 'follow_up', followUpId, { scheduledAt, reason });
  return followUp;
}

async function createLeadNote(auth, leadId, body, visibleClause, visibleParams) {
  await getLeadById(auth, leadId, visibleClause, visibleParams);
  const note = await crmRepository.createLeadNote(auth, leadId, body);
  await audit(auth, 'create', 'notes', 'note', note.id, { leadId });
  return note;
}

async function createLeadCall(auth, leadId, data, visibleClause, visibleParams) {
  await getLeadById(auth, leadId, visibleClause, visibleParams);
  const call = await crmRepository.createLeadCall(auth, leadId, data);
  await audit(auth, 'create', 'calls', 'call', call.id, { leadId });
  return call;
}

async function bulkAssignLeads(auth, leadIds, newOwnerId, reason, visibleClause, visibleParams) {
  const result = await crmRepository.bulkAssignLeads(auth, leadIds, auth.userId, reason, visibleClause, visibleParams);
  for (const id of result.assignedLeadIds || []) {
    await audit(auth, 'assign', 'leads', 'lead', id, { newOwnerId, reason, bulk: true });
  }
  return result;
}

async function exportLeadsCsv(auth, filters, visibleClause, visibleParams) {
  const limit = parseInt(filters.limit || 5000, 10);
  const csv = await crmRepository.exportLeadsCsv(auth, filters, visibleClause, visibleParams, limit);
  await audit(auth, 'export', 'leads', 'lead', null, { filters });
  return csv;
}

async function getRecycleBinLeads(auth, query = {}) {
  return crmRepository.getRecycleBinLeads(auth, query);
}

async function restoreLead(auth, leadId) {
  const restored = await crmRepository.restoreLead(auth, leadId);
  await audit(auth, 'restore', 'leads', 'lead', leadId, { name: restored.name });
  return restored;
}

async function permanentlyDeleteLead(auth, leadId) {
  const deleted = await crmRepository.permanentlyDeleteLead(auth, leadId);
  await audit(auth, 'permanent_delete', 'leads', 'lead', leadId, {});
  return deleted;
}

module.exports = {
  getLeadCounts,
  getTeamLeadsProgress,
  getMyFollowUps,
  createLeadFollowUp,
  updateFollowUpStatus,
  snoozeFollowUp,
  createLeadNote,
  createLeadCall,
  bulkAssignLeads,
  exportLeadsCsv,
  getRecycleBinLeads,
  restoreLead,
  permanentlyDeleteLead,
  getFormSchema,
  getFormFields,
  getFormSettings,
  updateFormSettings,
  createFormField,
  updateFormField,
  deleteFormField,
  reorderFormFields,

  checkLeadsSchema: (pool) => crmRepository.checkLeadsSchema(pool),
  listEntities,
  listLeads,
  getLeadById,
  listLeadTypes,
  getLeadTimeline,
  listCallOptions,
  createLead,
  updateLead,
  deleteLead,
  assignLead,
  convertLead,
  getLeadMeta,
  getLeadMetrics,
  getLeadSources,
  toggleLeadSource,
  getEligibleAssignees,
  getAssignmentRules,
  updateAssignmentRule,
  checkDuplicates,
  validateCustomFields,
  batchImportLeads,
  previewCsvImport,
  intakeLead,
  createContact,
  createAccount,
  createDeal,
  createTask,
  updateTask,
  deleteTask,
  setTaskActive,
  respondToTask,
  listTaskAssignees,
  listTaskCategories,
  createTaskCategory,
  updateTaskCategory,
  deleteTaskCategory,
  createCall,
  updateCall,
  setCallActive,
  deleteCall,
  createActivity,
  listFollowUps,
  createFollowUp,
  updateFollowUp,
  deleteFollowUp,
  setFollowUpActive,
  listNotes,
  listNoteOptions,
  createNote,
  updateNote,
  setNoteActive,
  getTeam
};
