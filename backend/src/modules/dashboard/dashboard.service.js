const dashboardRepository = require('./dashboard.repository');

async function getDashboard(auth, recordScope = null) {
  if (auth.type === 'platform') {
    const [widgets, insights] = await Promise.all([
      dashboardRepository.getPlatformDashboardMetrics(),
      dashboardRepository.getPlatformDashboardInsights({ platformUserId: auth.platformUserId || null }),
    ]);
    return {
      panel: 'super_admin',
      widgets,
      ...insights,
    };
  }

  const effectiveScope = auth.panel === 'client_admin' || auth.user?.is_client_admin ? 'all' : (recordScope || 'own');
  const [widgets, insights] = await Promise.all([
    dashboardRepository.getTenantDashboardMetrics(auth, { scope: effectiveScope }),
    dashboardRepository.getTenantDashboardInsights(auth, { scope: effectiveScope }),
  ]);
  let team = null;

  if (auth.panel === 'manager' || auth.panel === 'client_admin') {
    team = await dashboardRepository.getTeamMemberCount(auth, { scope: effectiveScope });
  }

  return {
    panel: auth.panel,
    widgets,
    team,
    ...insights,
  };
}

module.exports = {
  getDashboard
};
