const tenantSettingsService = require('./tenantSettings.service');

async function getSettings(req, res, next) {
    console.log('[tenant settings diagnostic]', {
  authType: req.auth?.type,
  authHasTenantPool: Boolean(req.auth?.tenantPool),
  requestHasTenantPool: Boolean(req.tenantPool),
  tenantId: req.tenantId,
});
  try {
    const settings = await tenantSettingsService.getAllSettings(req.auth);

    res.status(200).json({
      success: true,
      data: settings,
    });
  } catch (err) {
    next(err);
  }
}

async function getSetting(req, res, next) {
  try {
    const setting = await tenantSettingsService.getSettingByKey(
      req.auth,
      req.params.key
    );

    res.status(200).json({
      success: true,
      data: setting,
    });
  } catch (err) {
    next(err);
  }
}

async function updateSetting(req, res, next) {
  try {
    const { setting_value, is_encrypted = false } = req.body;

    const setting = await tenantSettingsService.updateSetting(
      req.auth,
      req.params.key,
      setting_value,
      is_encrypted
    );

    res.status(200).json({
      success: true,
      data: setting,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSettings,
  getSetting,
  updateSetting,
};