const masterDb = require('../../infrastructure/masterDb');

async function findAllSettings(tenantPool) {
  return tenantPool.query(`
    SELECT id, setting_key, setting_value, is_encrypted, created_at, updated_at
    FROM tenant_settings
    ORDER BY setting_key ASC
  `);
}

async function findSettingByKey(tenantPool, settingKey) {
  return tenantPool.query(
    `SELECT id, setting_key, setting_value, is_encrypted, created_at, updated_at
     FROM tenant_settings
     WHERE setting_key = $1`,
    [settingKey]
  );
}

async function upsertSetting(
  tenantPool,
  settingKey,
  settingValue,
  isEncrypted = false
) {
  return tenantPool.query(
    `INSERT INTO tenant_settings (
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
     RETURNING id, setting_key, setting_value, is_encrypted, created_at, updated_at`,
    [settingKey, JSON.stringify(settingValue ?? {}), isEncrypted]
  );
}

module.exports = {
  findAllSettings,
  findSettingByKey,
  upsertSetting,
};