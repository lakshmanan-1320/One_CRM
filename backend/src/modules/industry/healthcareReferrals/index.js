const router = require('./referrals.routes');
const referralsService = require('./referrals.service');
const { startReferralAlertsCron, stopReferralAlertsCron, processReferralAlerts } = require('./referralAlerts.cron');

module.exports = {
  router,
  referralsService,
  startReferralAlertsCron,
  stopReferralAlertsCron,
  processReferralAlerts,
};
