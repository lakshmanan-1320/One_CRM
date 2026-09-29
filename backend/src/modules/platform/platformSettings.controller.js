const platformSettingsService = require('./platformSettings.service');

async function getSettings(req, res, next) {
  try {
    const settings = await platformSettingsService.getAllSettings();

    res.json({
      success: true,
      data: settings,
    });
  } catch (err) {
    next(err);
  }
}

async function getSetting(req, res, next) {
  try {
    const { key } = req.params;

    const setting = await platformSettingsService.getSettingByKey(key);

    res.json({
      success: true,
      data: setting,
    });
  } catch (err) {
    next(err);
  }
}

async function updateSetting(req, res, next) {
  try {
    const { key } = req.params;
    const { setting_value, is_encrypted = false } = req.body;

    const setting = await platformSettingsService.updateSetting(
      req.auth,
      key,
      setting_value,
      is_encrypted
    );

    res.json({
      success: true,
      data: setting,
    });
  } catch (err) {
    next(err);
  }
}

async function updateGeneralSettings(req, res, next) {
  try {
    const settings = req.body;

    const updatedSettings = [];

    for (const [key, value] of Object.entries(settings)) {
      const setting = await platformSettingsService.updateSetting(
        req.auth,
        key,
        value,
        false
      );

      updatedSettings.push(setting);
    }

    res.json({
      success: true,
      data: updatedSettings,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSettings,
  getSetting,
  updateSetting,
  updateGeneralSettings,
};