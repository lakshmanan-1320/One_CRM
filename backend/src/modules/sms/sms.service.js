/**
 * src/modules/sms/sms.service.js
 *
 * SMS business logic for both audiences:
 *   - Super Admin setup: one SMS account per company + its approved templates.
 *     Saving always re-checks the account with the provider, so the Client
 *     Admin can only turn on a working setup.
 *   - Workspace: the Client Admin turns SMS on/off; users with SMS access
 *     (User Management: view = history, create = send) send template SMS to
 *     leads. Messages are queued (company `messages` + master `sms_outbox`)
 *     and handed to the provider by sms.worker.js.
 */

const ApiError = require('../../common/errors/ApiError');
const secretBox = require('../../common/utils/secretBox');
const smsRepository = require('./sms.repository');
const messageRepository = require('./smsMessage.repository');
const { getProvider, listProviders } = require('./providers');
const SmsProviderError = require('./providers/smsProviderError');
const {
  VARIABLE_SOURCES,
  defaultVariables,
  normalizeMobile,
  resolveVariables,
  renderTemplate,
  extractVariables,
  humanizeKey,
  guessSource,
} = require('./sms.utils');

const SMS_FEATURE = 'comm_sms';

const STATUS_MESSAGES = {
  not_set_up: 'SMS has not been set up for your company yet. Please contact your service provider.',
  draft: 'SMS setup is not complete yet. Please contact your service provider.',
  error: 'SMS setup needs attention from your service provider.',
  suspended: 'SMS has been paused by your service provider.',
  validated: 'SMS is ready but not turned on yet.',
};

// ── Shared: account, entitlement, errors (also used by sms.worker.js) ───────

function encryptCredentials(credentials) {
  try {
    return secretBox.encrypt(JSON.stringify(credentials));
  } catch (err) {
    throw new ApiError(503, 'SMS_ENCRYPTION_UNAVAILABLE', 'Secure storage is not set up on the server. Please contact support.');
  }
}

function decryptCredentials(encrypted) {
  const plain = secretBox.decrypt(encrypted);
  if (!plain) {
    throw new ApiError(503, 'SMS_CREDENTIALS_UNREADABLE', 'The saved SMS account details could not be read. Please enter them again.');
  }
  return JSON.parse(plain);
}

/** True when the tenant has SMS and (if the provider needs one) its provider entitlement. */
async function isEntitled(tenantId, providerKey = null) {
  const provider = providerKey ? getProvider(providerKey) : null;
  const codes = [SMS_FEATURE, ...(provider?.featureCode ? [provider.featureCode] : [])];
  const enabled = await smsRepository.findEnabledFeatureCodes(tenantId, codes);
  return codes.every((code) => enabled.has(code));
}

/** Active SMS provider from Module Assignment catalogue. */
async function getEntitledProvider(tenantId) {
  const code = await smsRepository.findEntitledProviderCode(tenantId);
  if (code === 'comm_sms_bulksms') return getProvider('bulksms');
  if (code === 'comm_sms_msg91') return getProvider('msg91');
  const hasSms = await smsRepository.findEnabledFeatureCodes(tenantId, [SMS_FEATURE]);
  if (hasSms.has(SMS_FEATURE)) {
    return getProvider('bulksms') || getProvider('msg91');
  }
  return null;
}

/** Self-healing sync between Module Assignment and tenant_sms_configs. */
async function ensureTenantConfig(tenantId) {
  const entitledProvider = await getEntitledProvider(tenantId);
  if (!entitledProvider) return { entitledProvider: null, config: null };

  let config = await smsRepository.findConfig(tenantId);
  if (!config) {
    config = await smsRepository.syncTenantConfigProvider(tenantId, entitledProvider.key, {
      status: 'draft',
      lastError: null,
    });
  } else if (config.provider_key !== entitledProvider.key) {
    config = await smsRepository.syncTenantConfigProvider(tenantId, entitledProvider.key, {
      status: 'draft',
      lastError: `SMS provider changed to ${entitledProvider.name}. Please configure API credentials.`,
    });
  }
  return { entitledProvider, config };
}

/** Config row + provider + decrypted credentials, or a 409 when not set up. */
async function loadAccount(tenantId) {
  const config = await smsRepository.findConfig(tenantId);
  if (!config) throw ApiError.conflict('SMS has not been set up for this company yet.', 'SMS_NOT_SET_UP');
  const provider = getProvider(config.provider_key);
  return { config, provider, credentials: decryptCredentials(config.credentials_encrypted) };
}

/** Maps provider failures to messages a non-technical user can act on. */
function toApiError(err) {
  if (!(err instanceof SmsProviderError)) return err;
  switch (err.code) {
    case 'INVALID_CREDENTIALS':
      return ApiError.badRequest('The SMS account details were not accepted. Please check the auth key.', 'SMS_INVALID_CREDENTIALS');
    case 'TEMPLATE_NOT_FOUND':
      return ApiError.notFound('We could not find this template in the SMS account. Please check the template ID.', 'SMS_TEMPLATE_NOT_FOUND');
    case 'PROVIDER_TIMEOUT':
    case 'PROVIDER_UNREACHABLE':
    case 'PROVIDER_UNAVAILABLE':
      return new ApiError(503, 'SMS_SERVICE_UNAVAILABLE', 'The SMS service is not responding right now. Please try again in a few minutes.');
    default:
      return ApiError.badRequest(`The SMS service could not complete this: ${err.message}`, 'SMS_PROVIDER_REJECTED');
  }
}

/** Plain message for storing on a config/message row. */
function describeError(err) {
  return toApiError(err).message || 'Something went wrong.';
}

/** Runs the provider's credential check; resolves { ok:false } for provider rejections. */
async function checkCredentials(provider, credentials) {
  try {
    await provider.validateCredentials(credentials);
    return { ok: true, message: null };
  } catch (err) {
    if (!(err instanceof SmsProviderError)) throw err;
    return { ok: false, message: toApiError(err).message };
  }
}

function toConfigView(config) {
  if (!config) return null;
  const provider = getProvider(config.provider_key);
  let decryptedCreds = {};
  let hasValidCreds = false;
  try {
    if (config.credentials_encrypted) {
      decryptedCreds = decryptCredentials(config.credentials_encrypted) || {};
      hasValidCreds = provider.fields.every((f) => !f.required || Boolean(decryptedCreds[f.name]));
    }
  } catch (_) {
    decryptedCreds = {};
    hasValidCreds = false;
  }
  const publicCredentials = {};
  for (const field of (provider?.fields || [])) {
    if (field.type !== 'secret' && decryptedCreds[field.name]) {
      publicCredentials[field.name] = decryptedCreds[field.name];
    }
  }
  return {
    providerKey: config.provider_key,
    providerName: provider?.name || config.provider_key,
    publicCredentials,
    senderId: config.sender_id,
    dltEntityId: config.dlt_entity_id,
    defaultCountryCode: config.default_country_code,
    status: config.status === 'draft' || !hasValidCreds ? 'not_set_up' : config.status,
    hasCredentials: hasValidCreds,
    lastError: config.last_error,
    lastValidatedAt: config.last_validated_at,
    activatedAt: config.activated_at,
    updatedAt: config.updated_at,
  };
}

function toTemplateView(row) {
  return {
    templateId: row.template_id,
    providerTemplateId: row.provider_template_id,
    dltTemplateId: row.dlt_template_id,
    name: row.name,
    body: row.body,
    variables: row.variables || [],
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}

// ── Super Admin setup ────────────────────────────────────────────────────────

async function requireTenant(tenantId) {
  const tenant = await smsRepository.findTenant(tenantId);
  if (!tenant) throw ApiError.notFound('Company not found.', 'TENANT_NOT_FOUND');
  return tenant;
}

function nextStatus(previous, ok) {
  if (!ok) return 'error';
  if (previous === 'suspended') return previous;
  return 'active';
}

/**
 * Builds the credential object from the provider's declared fields. Blank
 * fields keep the saved value (same provider only); required ones must exist.
 */
function mergeCredentials(provider, submitted = {}, existing) {
  const saved = existing && existing.provider_key === provider.key
    ? decryptCredentials(existing.credentials_encrypted)
    : {};
  const credentials = {};
  for (const field of provider.fields) {
    const value = String(submitted[field.name] ?? '').trim() || saved[field.name] || '';
    if (field.required && !value) throw ApiError.badRequest(`Please enter the ${field.label.toLowerCase()}.`, 'SMS_CREDENTIAL_REQUIRED');
    if (value) credentials[field.name] = value;
  }
  return credentials;
}

async function getOptions() {
  return { providers: listProviders(), variableSources: VARIABLE_SOURCES };
}

async function listTenants() {
  const rows = await smsRepository.listTenants();
  return rows.map((row) => ({
    tenantId: row.tenant_id,
    tenantName: row.tenant_name,
    companyCode: row.company_code,
    tenantStatus: row.tenant_status,
    smsEnabled: row.sms_enabled,
    status: !row.sms_enabled ? 'not_enabled' : row.status || 'not_set_up',
    providerKey: row.provider_key,
    senderId: row.sender_id,
    templateCount: row.template_count,
    lastError: row.last_error,
    updatedAt: row.updated_at,
  }));
}

async function getTenantSetup(tenantId) {
  const tenant = await requireTenant(tenantId);
  const { entitledProvider, config } = await ensureTenantConfig(tenantId);
  const templates = await smsRepository.listTemplates(tenantId);
  return {
    tenant: { tenantId: tenant.tenant_id, tenantName: tenant.tenant_name, companyCode: tenant.company_code },
    smsEnabled: Boolean(entitledProvider),
    entitledProviderKey: entitledProvider?.key || null,
    entitledProviderName: entitledProvider?.name || null,
    config: toConfigView(config),
    templates: templates.map(toTemplateView),
    variableSources: VARIABLE_SOURCES,
  };
}

async function saveConfig(tenantId, input, platformUserId) {
  await requireTenant(tenantId);
  const provider = getProvider(input.providerKey);
  if (!(await isEntitled(tenantId, provider.key))) {
    throw ApiError.forbidden('SMS is not turned on for this company. Enable it in Module Assignment first.', 'SMS_NOT_ENABLED');
  }

  const existing = await smsRepository.findConfig(tenantId);
  const credentials = mergeCredentials(provider, input.credentials, existing);
  const check = await checkCredentials(provider, credentials);
  const saved = await smsRepository.upsertConfig(tenantId, {
    providerKey: provider.key,
    credentialsEncrypted: encryptCredentials(credentials),
    senderId: input.senderId,
    dltEntityId: input.dltEntityId,
    defaultCountryCode: input.defaultCountryCode,
    status: nextStatus(existing?.status, check.ok),
    lastValidatedAt: check.ok ? new Date() : existing?.last_validated_at,
    lastError: check.message,
    updatedBy: platformUserId,
  });
  return { config: toConfigView(saved), check };
}

async function recheckConfig(tenantId) {
  const { config, provider, credentials } = await loadAccount(tenantId);
  const check = await checkCredentials(provider, credentials);
  const saved = await smsRepository.updateConfigStatus(tenantId, {
    status: nextStatus(config.status, check.ok),
    lastError: check.message,
    validatedNow: check.ok,
  });
  return { config: toConfigView(saved), check };
}

async function setPaused(tenantId, paused) {
  const config = await smsRepository.findConfig(tenantId);
  if (!config) throw ApiError.conflict('SMS has not been set up for this company yet.', 'SMS_NOT_SET_UP');
  let status;
  if (paused) {
    status = 'suspended';
  } else if (config.status !== 'suspended') {
    return toConfigView(config);
  } else {
    status = config.activated_at ? 'active' : 'validated';
  }
  const saved = await smsRepository.updateConfigStatus(tenantId, { status, lastError: config.last_error });
  return toConfigView(saved);
}

async function removeConfig(tenantId) {
  await smsRepository.removeConfig(tenantId);
  return { removed: true };
}

async function addTemplate(tenantId, input) {
  const { config, provider, credentials } = await loadAccount(tenantId);
  let providerTemplateId = input.providerTemplateId?.trim() || null;
  let fetched = null;

  // Auto-register directly on provider (MSG91 addTemplate API) if no templateId provided
  if (!providerTemplateId) {
    if (!input.body || !input.body.trim()) {
      throw ApiError.badRequest('Please enter the message text for this template.', 'SMS_BODY_REQUIRED');
    }
    if (typeof provider.createTemplate === 'function') {
      try {
        fetched = await provider.createTemplate(credentials, {
          name: input.name,
          body: input.body,
          senderId: input.senderId || config.sender_id,
          dltTemplateId: input.dltTemplateId,
        });
        providerTemplateId = fetched.providerTemplateId;
      } catch (err) {
        throw toApiError(err);
      }
    } else {
      providerTemplateId = `tpl_${Date.now().toString(36)}`;
    }
  }

  const duplicate = await smsRepository.findTemplateByProviderId(tenantId, providerTemplateId);
  if (duplicate) throw ApiError.conflict('This template has already been added.', 'SMS_TEMPLATE_EXISTS');

  if (!input.body && !fetched) {
    try {
      fetched = await provider.getTemplate(credentials, providerTemplateId);
    } catch (err) {
      throw toApiError(err);
    }
  }

  const finalBody = input.body || fetched?.body || '';
  const finalVariables = input.body
    ? defaultVariables(extractVariables(input.body))
    : defaultVariables(fetched?.variables || []);

  const created = await smsRepository.createTemplate(tenantId, {
    providerTemplateId,
    dltTemplateId: input.dltTemplateId || fetched?.dltTemplateId || null,
    name: input.name || fetched?.name || `Template ${providerTemplateId}`,
    body: finalBody,
    variables: finalVariables,
  });
  return toTemplateView(created);
}

async function updateTemplate(tenantId, templateId, changes) {
  const current = await smsRepository.findTemplate(tenantId, templateId);
  if (!current) throw ApiError.notFound('Template not found.', 'SMS_TEMPLATE_NOT_FOUND');

  if (changes.body && changes.body !== current.body) {
    const keys = extractVariables(changes.body);
    const existingMap = new Map((changes.variables || current.variables || []).map((v) => [v.key, v]));
    changes.variables = keys.map((key) => existingMap.get(key) || { key, label: humanizeKey(key), mapTo: guessSource(key) });
  } else if (changes.variables) {
    const known = new Set((current.variables || []).map((v) => v.key));
    if (changes.variables.some((v) => !known.has(v.key))) {
      throw ApiError.badRequest('Only the values used in this template can be changed.', 'SMS_TEMPLATE_VARIABLES_INVALID');
    }
  }
  const updated = await smsRepository.updateTemplate(tenantId, templateId, changes);
  return toTemplateView(updated);
}

async function removeTemplate(tenantId, templateId) {
  const removed = await smsRepository.removeTemplate(tenantId, templateId);
  if (!removed) throw ApiError.notFound('Template not found.', 'SMS_TEMPLATE_NOT_FOUND');
  return { removed: true };
}

// ── Workspace ────────────────────────────────────────────────────────────────

/**
 * The user's SMS access from User Management (view = history, create = send).
 * The Client Admin always has full access.
 */
async function getUserAccess(pool, auth) {
  if (auth.panel === 'client_admin') return { view: true, send: true };
  const actions = await messageRepository.findUserSmsActions(pool, auth.userId);
  return { view: actions.has('view') || actions.has('create'), send: actions.has('create') };
}

/**
 * Company SMS status; with `user` ({ pool, auth }) it also includes that
 * user's access, and `canSend` requires both SMS on and send access.
 */
async function getStatus(tenantId, user = null) {
  const entitledProvider = await getEntitledProvider(tenantId);
  if (!entitledProvider) {
    return { enabled: false, status: 'not_enabled', canSend: false, access: { view: false, send: false }, message: 'SMS is not included for your company.' };
  }
  const [config, templates, access] = await Promise.all([
    smsRepository.findConfig(tenantId),
    smsRepository.listTemplates(tenantId, { activeOnly: true }),
    user ? getUserAccess(user.pool, user.auth) : { view: true, send: true },
  ]);

  if (!config || config.provider_key !== entitledProvider.key || !config.last_validated_at || config.status === 'draft') {
    return {
      enabled: true,
      status: 'not_set_up',
      providerKey: entitledProvider.key,
      providerName: entitledProvider.name,
      senderId: config?.sender_id || null,
      templateCount: templates.length,
      access,
      canSend: false,
      canActivate: false,
      message: `SMS provider ${entitledProvider.name} has not been configured yet. Please contact your service provider.`,
    };
  }

  const status = config.status || 'not_set_up';
  const message = status !== 'active'
    ? STATUS_MESSAGES[status] || null
    : !access.send ? 'You do not have access to send SMS. Please ask your admin.' : null;

  return {
    enabled: true,
    status,
    providerKey: config.provider_key,
    providerName: getProvider(config.provider_key)?.name,
    senderId: config.sender_id || null,
    templateCount: templates.length,
    access,
    canSend: status === 'active' && access.send,
    canActivate: status === 'validated',
    message,
  };
}

/** Card for Settings → Integrations; null when the SMS module is not enabled. */
async function getIntegrationCard(tenantId) {
  const status = await getStatus(tenantId);
  if (!status.enabled) return null;
  return {
    code: SMS_FEATURE,
    key: 'sms',
    name: 'SMS',
    kind: 'managed',
    enabled: true,
    supported: true,
    configured: ['validated', 'active'].includes(status.status),
    connected: status.status === 'active',
    ...status,
  };
}

async function requireStatus(tenantId, allowed) {
  const entitledProvider = await getEntitledProvider(tenantId);
  if (!entitledProvider) {
    throw ApiError.forbidden('SMS is not included for your company. Please contact your service provider.', 'SMS_NOT_ENABLED');
  }
  const config = await smsRepository.findConfig(tenantId);
  if (!config || config.provider_key !== entitledProvider.key || !config.last_validated_at || config.status === 'draft') {
    throw ApiError.conflict(`SMS provider ${entitledProvider.name} is not set up yet. Please contact your service provider.`, 'SMS_NOT_SET_UP');
  }
  const status = config.status || 'not_set_up';
  if (!allowed.includes(status)) {
    throw ApiError.conflict(STATUS_MESSAGES[status] || 'SMS is not available right now.', 'SMS_NOT_AVAILABLE');
  }
  return config;
}

async function activate(tenantId, userId) {
  await requireStatus(tenantId, ['validated', 'active']);
  const { provider, credentials } = await loadAccount(tenantId);
  const check = await checkCredentials(provider, credentials);
  if (!check.ok) {
    await smsRepository.updateConfigStatus(tenantId, { status: 'error', lastError: check.message });
    throw ApiError.conflict('SMS could not be turned on because the account check failed. Please contact your service provider.', 'SMS_CHECK_FAILED');
  }
  await smsRepository.updateConfigStatus(tenantId, { status: 'active', validatedNow: true, activatedBy: userId });
  return getStatus(tenantId);
}

async function deactivate(tenantId) {
  await requireStatus(tenantId, ['active', 'validated']);
  await smsRepository.updateConfigStatus(tenantId, { status: 'validated' });
  return getStatus(tenantId);
}

async function senderContext(tenantId, pool, userId) {
  const [tenant, userName] = await Promise.all([
    smsRepository.findTenant(tenantId),
    messageRepository.findUserName(pool, userId),
  ]);
  return { companyName: tenant?.tenant_name, userName };
}

/** Active templates; with a lead, each comes with pre-filled values and a preview. */
async function listSendableTemplates(tenantId, pool, userId, leadId) {
  await requireStatus(tenantId, ['active', 'validated']);
  const templates = await smsRepository.listTemplates(tenantId, { activeOnly: true });
  const context = await senderContext(tenantId, pool, userId);
  if (leadId) context.lead = await messageRepository.findLead(pool, leadId);

  return templates.map((template) => {
    const values = resolveVariables(template.variables, context);
    return {
      templateId: template.template_id,
      name: template.name,
      body: template.body,
      variables: template.variables || [],
      values,
      preview: renderTemplate(template.body, values),
    };
  });
}

/**
 * Validates and queues one SMS.
 * @param {{ leadId?: string, mobile?: string, templateId: string, variables?: object }} input
 */
async function queueMessage(tenantId, pool, userId, input, allowedStatuses) {
  const config = await requireStatus(tenantId, allowedStatuses);

  const template = await smsRepository.findTemplate(tenantId, input.templateId);
  if (!template || !template.is_active) throw ApiError.badRequest('Please choose a message template.', 'SMS_TEMPLATE_REQUIRED');

  const lead = input.leadId ? await messageRepository.findLead(pool, input.leadId) : null;
  if (input.leadId && !lead) throw ApiError.notFound('Lead not found.', 'LEAD_NOT_FOUND');

  const mobile = normalizeMobile(input.mobile || lead?.phone, config.default_country_code);
  if (!mobile) {
    throw ApiError.badRequest(lead && !input.mobile
      ? 'This lead does not have a valid mobile number.'
      : 'Please enter a valid mobile number.', 'SMS_INVALID_MOBILE');
  }

  const context = { ...(await senderContext(tenantId, pool, userId)), lead };
  const values = { ...resolveVariables(template.variables, context) };
  for (const [key, value] of Object.entries(input.variables || {})) {
    if (key in values) values[key] = String(value ?? '').trim();
  }
  const missing = (template.variables || []).filter((v) => !values[v.key]).map((v) => v.label || v.key);
  if (missing.length) throw ApiError.badRequest(`Please fill in: ${missing.join(', ')}.`, 'SMS_VALUES_REQUIRED');

  const message = await messageRepository.insertQueued(pool, {
    userId,
    leadId: lead?.lead_id,
    sender: config.sender_id,
    recipient: mobile,
    body: renderTemplate(template.body, values),
    providerKey: config.provider_key,
    templateId: template.template_id,
    metadata: { templateName: template.name, variables: values, test: !lead },
  });
  // Two databases, no shared transaction: if queueing fails, close the message as failed.
  try {
    await smsRepository.insertOutbox({
      tenantId,
      messageId: message.message_id,
      payload: {
        providerTemplateId: template.provider_template_id,
        mobile,
        variables: values,
        body: message.body,
        sender: config.sender_id,
        userId,
      },
    });
  } catch (err) {
    await messageRepository.markFailed(pool, message.message_id, 'The message could not be queued.');
    throw err;
  }
  // Required lazily: sms.worker.js depends on this service.
  require('./sms.worker').kick();
  return message;
}

function send(tenantId, pool, userId, input) {
  return queueMessage(tenantId, pool, userId, input, ['active']);
}

/**
 * Bulk SMS dispatch to multiple leads using a chosen template.
 * @param {string} tenantId
 * @param {object} pool
 * @param {string} userId
 * @param {{ leadIds: string[], templateId: string, customVariables?: object }} input
 */
async function sendBulk(tenantId, pool, userId, { leadIds, templateId, customVariables }) {
  const config = await requireStatus(tenantId, ['active', 'validated']);
  const template = await smsRepository.findTemplate(tenantId, templateId);
  if (!template || !template.is_active) {
    throw ApiError.badRequest('Please choose an active message template.', 'SMS_TEMPLATE_REQUIRED');
  }

  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    throw ApiError.badRequest('Please select at least one lead.', 'SMS_LEADS_REQUIRED');
  }

  const leads = await messageRepository.findLeadsByIds(pool, leadIds);
  const leadsMap = new Map(leads.map((l) => [l.lead_id, l]));

  const baseContext = await senderContext(tenantId, pool, userId);
  const results = {
    total: leadIds.length,
    queued: 0,
    failed: 0,
    skipped: 0,
    messages: [],
    errors: [],
  };

  for (const leadId of leadIds) {
    const lead = leadsMap.get(leadId);
    if (!lead) {
      results.failed++;
      results.errors.push({ leadId, error: 'Lead not found.' });
      continue;
    }

    const mobile = normalizeMobile(lead.phone, config.default_country_code);
    if (!mobile) {
      results.skipped++;
      results.errors.push({ leadId, name: lead.name, error: 'Lead has no valid phone number.' });
      continue;
    }

    const context = { ...baseContext, lead };
    const values = { ...resolveVariables(template.variables, context), ...(customVariables || {}) };

    try {
      const message = await messageRepository.insertQueued(pool, {
        userId,
        leadId: lead.lead_id,
        sender: config.sender_id,
        recipient: mobile,
        body: renderTemplate(template.body, values),
        providerKey: config.provider_key,
        templateId: template.template_id,
        metadata: { templateName: template.name, variables: values, isBulk: true },
      });

      await smsRepository.insertOutbox({
        tenantId,
        messageId: message.message_id,
        payload: {
          providerTemplateId: template.provider_template_id,
          mobile,
          variables: values,
          body: message.body,
          sender: config.sender_id,
          userId,
        },
      });

      results.queued++;
      results.messages.push({
        messageId: message.message_id,
        leadId: lead.lead_id,
        leadName: lead.name,
        mobile,
      });
    } catch (err) {
      results.failed++;
      results.errors.push({ leadId, name: lead.name, error: err.message });
    }
  }

  if (results.queued > 0) {
    require('./sms.worker').kick();
  }

  return results;
}

/** Client Admin test message; also allowed before SMS is turned on. */
function sendTest(tenantId, pool, userId, input) {
  return queueMessage(tenantId, pool, userId, { ...input, leadId: undefined }, ['active', 'validated']);
}

async function listMessages(pool, query, visibility = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
  const { messages, total } = await messageRepository.list(pool, {
    leadId: query.leadId,
    status: query.status,
    search: query.search?.trim(),
    page,
    limit,
    ...visibility,
  });
  return { messages, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

module.exports = {
  // shared
  SMS_FEATURE,
  isEntitled,
  loadAccount,
  describeError,
  // Super Admin setup
  getOptions,
  listTenants,
  getTenantSetup,
  saveConfig,
  recheckConfig,
  setPaused,
  removeConfig,
  addTemplate,
  updateTemplate,
  removeTemplate,
  // workspace
  getEntitledProvider,
  ensureTenantConfig,
  getStatus,
  getIntegrationCard,
  activate,
  deactivate,
  listSendableTemplates,
  send,
  sendBulk,
  sendTest,
  listMessages,
};
