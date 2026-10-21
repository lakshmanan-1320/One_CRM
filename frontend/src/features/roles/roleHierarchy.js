/**
 * frontend/src/features/roles/roleHierarchy.js
 *
 * Client-side mirror of the backend seniority rules (roleRules.js), used only
 * to guide the UI. The backend remains authoritative.
 */

export const SUPER_ADMIN_ROLE = 'super_admin';
export const UNRANKED_LEVEL = 0;

export function levelLabel(level) {
  return Number(level) > 0 ? `L${level}` : 'Unranked';
}

export function isSuperAdminUser(user, panel) {
  return panel === 'super_admin' || user?.role === SUPER_ADMIN_ROLE;
}

/** Super Admin is L1; other actors use their role's level (0 when unranked). */
export function actorLevel(user, panel) {
  if (isSuperAdminUser(user, panel)) return 1;
  return Number(user?.hierarchy_level) || UNRANKED_LEVEL;
}

export function isJuniorToActor(level, user, panel) {
  if (isSuperAdminUser(user, panel)) return true;
  const own = actorLevel(user, panel);
  return own > UNRANKED_LEVEL && Number(level) > own;
}

/** True when a manager at `managerLevel` is NOT strictly senior to `userLevel`. */
export function isReportingViolation(userLevel, managerLevel) {
  const u = Number(userLevel) || UNRANKED_LEVEL;
  const m = Number(managerLevel) || UNRANKED_LEVEL;
  return u === UNRANKED_LEVEL || m === UNRANKED_LEVEL || m >= u;
}

/** Roles a given actor may assign: active, ranked, and junior to the actor. */
export function assignableRoles(roles, user, panel) {
  return (roles || [])
    .filter((role) => role.is_active && Number(role.hierarchy_level) > UNRANKED_LEVEL)
    .filter((role) => isJuniorToActor(role.hierarchy_level, user, panel))
    .sort((a, b) => a.hierarchy_level - b.hierarchy_level || a.role_name.localeCompare(b.role_name));
}

/** Groups roles by level for <optgroup> rendering, most senior first. */
export function groupRolesByLevel(roles) {
  const groups = new Map();
  roles.forEach((role) => {
    const key = Number(role.hierarchy_level);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(role);
  });
  return [...groups.entries()].sort(([a], [b]) => a - b);
}

export function apiErrorMessage(error, fallback) {
  return error?.response?.data?.error?.message || error?.message || fallback;
}

export function apiErrorDetails(error) {
  return error?.response?.data?.error?.details || null;
}

/** Actions granted on the page at `path`; Super Admin has all of them. */
export function pageActions(navigation, path, user, panel) {
  if (isSuperAdminUser(user, panel)) return ['view', 'create', 'edit', 'delete'];
  for (const item of navigation || []) {
    const sub = (item.subItems || []).find((s) => typeof s === 'object' && s.path === path);
    if (sub) return sub.actions || ['view'];
  }
  return [];
}

/** Mirrors ProtectedRoute: platform users can open a page only if it is in their navigation. */
export function canAccessPath(navigation, path, user, panel) {
  if (isSuperAdminUser(user, panel)) return true;
  return (navigation || []).some((item) =>
    item.path === path ||
    (item.subItems || []).some((sub) => typeof sub === 'object' && sub.path === path)
  );
}
