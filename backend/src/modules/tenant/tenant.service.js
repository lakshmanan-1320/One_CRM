const tenantRepository = require('./tenant.repository');
const brandingService = require('./branding.service');
const { COMPANY_EDITABLE_FIELDS, MY_PROFILE_EDITABLE_FIELDS } = require('./tenant.validation');
const ApiError = require('../../common/errors/ApiError');
const { audit } = require('../../common/services/audit.service');

const isClientAdmin = (auth) => auth?.type === 'tenant' && auth.panel === 'client_admin';

function assertClientAdmin(auth) {
  if (!isClientAdmin(auth)) {
    throw ApiError.forbidden('Only the Client Admin can change company details.', 'PANEL_FORBIDDEN');
  }
}

/** Defence in depth: the service refuses non-editable fields even if a route forgets the guard. */
function assertOnlyFields(data, allowed, message) {
  const rejected = Object.keys(data || {}).filter((key) => !allowed.includes(key));
  if (rejected.length) {
    throw ApiError.forbidden(`${message} Not allowed: ${rejected.join(', ')}.`, 'FIELD_NOT_EDITABLE', { fields: rejected });
  }
}

/**
 * Company Profile as seen by the signed-in client user.
 * Client Admin: every field plus what they may edit.
 * Managers / employees: company identity, contact details and address only.
 */
async function getCompanyProfile(auth) {
  const res = await tenantRepository.findCompanyProfile(auth.tenantId);
  const t = res.rows[0];
  if (!t) throw ApiError.notFound('Company not found.', 'TENANT_NOT_FOUND');

  const profile = {
    tenant_id: t.tenant_id,
    company_name: t.company_name,
    industry: t.industry,
    logo_url: brandingService.logoUrl(t.tenant_id, t.logo_path, t.updated_at),
    company_email: t.company_email,
    company_phone: t.company_phone,
    website: t.website,
    address: t.address,
    city: t.city,
    state: t.state,
    postal_code: t.postal_code,
    country: t.country,
  };

  if (!isClientAdmin(auth)) {
    return { ...profile, can_edit: false, editable_fields: [] };
  }
  return {
    ...profile,
    company_code: t.company_code,
    domain: t.domain,
    timezone: t.timezone,
    currency: t.currency,
    tenant_status: t.tenant_status,
    can_edit: true,
    editable_fields: [...COMPANY_EDITABLE_FIELDS, 'logo'],
  };
}

async function updateCompanyProfile(auth, data) {
  assertClientAdmin(auth);
  assertOnlyFields(data, COMPANY_EDITABLE_FIELDS, 'These company details are managed by your provider.');

  const before = (await tenantRepository.findCompanyProfile(auth.tenantId)).rows[0];
  if (!before) throw ApiError.notFound('Company not found.', 'TENANT_NOT_FOUND');
  const changed = Object.keys(data).filter((key) => (data[key] ?? '') !== (before[key] ?? ''));

  if (changed.length) {
    await tenantRepository.updateCompanyProfile(auth.tenantId, data);
    await audit({ auth }, 'COMPANY_PROFILE_UPDATED', 'COMPANY_PROFILE', 'TENANT', auth.tenantId, {
      changed_fields: changed,
      before: Object.fromEntries(changed.map((k) => [k, before[k] ?? null])),
      after: Object.fromEntries(changed.map((k) => [k, data[k] ?? null])),
    });
  }
  return getCompanyProfile(auth);
}

async function uploadCompanyLogo(auth, upload) {
  assertClientAdmin(auth);
  const result = await brandingService.saveTenantLogo(auth.tenantId, upload);
  await audit({ auth }, 'COMPANY_LOGO_UPDATED', 'COMPANY_PROFILE', 'TENANT', auth.tenantId, { file_name: upload.file_name });
  return result;
}

async function removeCompanyLogo(auth) {
  assertClientAdmin(auth);
  const result = await brandingService.removeTenantLogo(auth.tenantId);
  await audit({ auth }, 'COMPANY_LOGO_REMOVED', 'COMPANY_PROFILE', 'TENANT', auth.tenantId, {});
  return result;
}

// ── My Profile ──────────────────────────────────────────────────────────────

async function getMyProfile(auth) {
  const res = await tenantRepository.findMyProfile(auth.tenantPool, auth.userId);
  const u = res.rows[0];
  if (!u) throw ApiError.notFound('User account not found.', 'USER_NOT_FOUND');
  return {
    user_id: u.user_id,
    user_name: u.user_name,
    email: u.email,
    mobile: u.mobile || '',
    role_name: u.role_name,
    role_code: u.role_code,
    is_client_admin: Boolean(u.is_client_admin),
    last_login_at: u.last_login_at,
    editable_fields: [...MY_PROFILE_EDITABLE_FIELDS],
  };
}

async function updateMyProfile(auth, data) {
  assertOnlyFields(data, MY_PROFILE_EDITABLE_FIELDS, 'Only your name and mobile number can be changed here.');
  const before = await getMyProfile(auth);
  const changed = Object.keys(data).filter((key) => (data[key] ?? '') !== (before[key] ?? ''));
  if (changed.length) {
    await tenantRepository.updateMyProfile(auth.tenantPool, auth.userId, data);
    await audit({ auth }, 'PROFILE_UPDATED', 'MY_PROFILE', 'USER', auth.userId, { changed_fields: changed });
  }
  return getMyProfile(auth);
}

async function getFeatures(auth) {
  const r = await tenantRepository.findTenantFeatures(auth, auth.tenantId);
  return r.rows;
}

module.exports = {
  getCompanyProfile,
  updateCompanyProfile,
  uploadCompanyLogo,
  removeCompanyLogo,
  getMyProfile,
  updateMyProfile,
  getFeatures,
};
