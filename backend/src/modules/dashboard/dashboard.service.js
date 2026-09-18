const dashboardRepository = require('./dashboard.repository');

async function getDashboard(auth) {
  if (auth.type === 'platform') {
    const widgets = await dashboardRepository.getPlatformDashboardMetrics();
    return {
      panel: 'super_admin',
      widgets
    };
  }

  const widgets = await dashboardRepository.getTenantDashboardMetrics(auth);
  let team = null;

  if (auth.panel === 'manager' || auth.panel === 'client_admin') {
    team = await dashboardRepository.getTeamMemberCount(auth);
  }

  return {
    panel: auth.panel,
    widgets,
    team
  };
}

module.exports = {
  getDashboard
};
