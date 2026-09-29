const masterDb = require('../../infrastructure/masterDb');

async function findAllSettings() {
  const result = await masterDb.query(`
    SELECT
      id,
      setting_key,
      setting_value,
      is_encrypted,
      updated_at
    FROM platform_settings
    ORDER BY setting_key ASC
  `);

  return result;
}

async function findSettingByKey(settingKey) {
  const result = await masterDb.query(
    `
    SELECT
      id,
      setting_key,
      setting_value,
      is_encrypted,
      updated_at
    FROM platform_settings
    WHERE setting_key = $1
    `,
    [settingKey]
  );

  return result;
}

async function upsertSetting(settingKey, settingValue, isEncrypted = false) {
  const result = await masterDb.query(
    `
    INSERT INTO platform_settings (
      setting_key,
      setting_value,
      is_encrypted,
      updated_at
    )
    VALUES ($1, $2, $3, NOW())
    ON CONFLICT (setting_key)
    DO UPDATE SET
      setting_value = EXCLUDED.setting_value,
      is_encrypted = EXCLUDED.is_encrypted,
      updated_at = NOW()
    RETURNING
      id,
      setting_key,
      setting_value,
      is_encrypted,
      updated_at
    `,
    [
      settingKey,
      JSON.stringify(settingValue ?? {}),
      isEncrypted,
    ]
  );

  return result;
}

module.exports = {
  findAllSettings,
  findSettingByKey,
  upsertSetting,
};