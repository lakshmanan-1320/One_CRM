const ApiError = require('../../common/errors/ApiError');
const tenantSettingsRepository = require('./tenantSettings.repository');
const { audit } = require('../../common/services/audit.service');

function getTenantPool(auth) {
  if (auth?.type !== 'tenant' || !auth.tenantPool) {
    throw ApiError.badRequest(
      'Tenant database connection is required',
      'TENANT_DATABASE_REQUIRED'
    );
  }

  return auth.tenantPool;
}

async function getAllSettings(auth) {
  const tenantPool = getTenantPool(auth);

  const result = await tenantSettingsRepository.findAllSettings(tenantPool);
  return result.rows;
}

async function getSettingByKey(auth, settingKey) {
  const tenantPool = getTenantPool(auth);

  const result = await tenantSettingsRepository.findSettingByKey(
    tenantPool,
    settingKey
  );

  if (!result.rowCount) {
    throw ApiError.notFound(
      'Tenant setting not found',
      'TENANT_SETTING_NOT_FOUND'
    );
  }

  return result.rows[0];
}

async function updateSetting(auth, settingKey, settingValue, isEncrypted = false) {
  const tenantPool = getTenantPool(auth);

  if (!settingKey || typeof settingKey !== 'string') {
    throw ApiError.badRequest(
      'A valid setting key is required',
      'INVALID_SETTING_KEY'
    );
  }

  if (settingValue === undefined) {
    throw ApiError.badRequest(
      'Setting value is required',
      'INVALID_SETTING_VALUE'
    );
  }

  const existing = await tenantSettingsRepository.findSettingByKey(
    tenantPool,
    settingKey
  );

  const result = await tenantSettingsRepository.upsertSetting(
    tenantPool,
    settingKey,
    settingValue,
    isEncrypted
  );

  await audit(
    { auth, tenantPool },
    existing.rowCount ? 'TENANT_SETTING_UPDATED' : 'TENANT_SETTING_CREATED',
    'SYSTEM_SETTINGS',
    'TENANT_SETTING',
    null,
    {
      setting_key: settingKey,
      is_encrypted: isEncrypted,
    }
  );

  return result.rows[0];
}

module.exports = {
  getAllSettings,
  getSettingByKey,
  updateSetting,
};