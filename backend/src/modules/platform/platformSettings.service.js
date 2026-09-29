const ApiError = require('../../common/errors/ApiError');
const platformSettingsRepository = require('./platformSettings.repository');
const { audit } = require('../../common/services/audit.service');

async function getAllSettings() {
  const result = await platformSettingsRepository.findAllSettings();

  return result.rows;
}

async function getSettingByKey(settingKey) {
  const result = await platformSettingsRepository.findSettingByKey(settingKey);

  if (!result.rowCount) {
    throw ApiError.notFound(
      'Platform setting not found',
      'PLATFORM_SETTING_NOT_FOUND'
    );
  }

  return result.rows[0];
}

async function updateSetting(auth, settingKey, settingValue, isEncrypted = false) {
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

  const existing = await platformSettingsRepository.findSettingByKey(settingKey);

  const result = await platformSettingsRepository.upsertSetting(
    settingKey,
    settingValue,
    isEncrypted
  );

  await audit(
    { auth },
    existing.rowCount ? 'PLATFORM_SETTING_UPDATED' : 'PLATFORM_SETTING_CREATED',
    'SYSTEM_SETTINGS',
    'PLATFORM_SETTING',
    null,
    {
      setting_key: settingKey,
      is_encrypted: isEncrypted
    }
  );

  return result.rows[0];
}

module.exports = {
  getAllSettings,
  getSettingByKey,
  updateSetting,
};