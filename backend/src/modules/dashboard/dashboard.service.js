const dashboardRepository = require('./dashboard.repository');

async function getDashboard(auth, recordScope = null) {
  if (auth.type === 'platform') {
    const widgets = await dashboardRepository.getPlatformDashboardMetrics();
    return {
      panel: 'super_admin',
      widgets
    };
  }

  const effectiveScope = auth.panel === 'client_admin' || auth.user?.is_client_admin ? 'all' : (recordScope || 'own');
  const widgets = await dashboardRepository.getTenantDashboardMetrics(auth, { scope: effectiveScope });
  let team = null;

  if (auth.panel === 'manager' || auth.panel === 'client_admin') {
    team = await dashboardRepository.getTeamMemberCount(auth, { scope: effectiveScope });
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
