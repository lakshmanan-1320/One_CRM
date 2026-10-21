export function isTokenValid(token = localStorage.getItem('crm_access_token')) {
  if (!token) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp && Date.now() >= payload.exp * 1000) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

export const slug = (s) => (s ? s.toLowerCase().replace(/[^a-z0-9]+/g, '-') : '');

export const pageTitle = (path, panelTitle = 'Workspace') => {
  if (path === '/' || path === '/dashboard') return 'Dashboard';
  if (path === '/platform/sla') return 'SLA Policies';
  if (path === '/platform/hierarchy/tree') return 'Hierarchy Tree';
  if (path === '/platform/hierarchy/matrix') return 'Hierarchy Matrix';
  if (path === '/platform/hierarchy/roles') return 'Role Hierarchy';
  const parts = path.split('/').filter(Boolean);
  if (parts.length >= 2 && parts[0] === 'module') {
    return parts[1].replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  }
  if (parts.length >= 1) {
    if (parts[parts.length - 1] === 'sla') return 'SLA Policies';
    return parts[parts.length - 1].replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  }
  return panelTitle;
};
