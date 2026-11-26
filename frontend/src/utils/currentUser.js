export function getCurrentUserId(user) {
  return user?.user_id || user?.id || user?.platform_user_id || user?.platformUserId || '';
}

export function currentUserOption(user, users = []) {
  const id = getCurrentUserId(user);
  if (!id) return null;
  const existing = users.find((item) => [item.user_id, item.id, item.platform_user_id, item.platformUserId].some((candidate) => candidate && String(candidate) === String(id)));
  if (existing) return existing;
  const name = user?.user_name || user?.name || user?.platform_user_name || user?.platformUserName || user?.email || 'Current user';
  return {
    ...user,
    id,
    user_id: id,
    platform_user_id: id,
    name,
    user_name: name,
    platform_user_name: name,
    role_name: user?.role_name || user?.role || '',
    role_code: user?.role_code || user?.role || '',
    is_client_admin: Boolean(user?.is_client_admin),
    email: user?.email || '',
  };
}

export function currentUserOnly(users, user) {
  const option = currentUserOption(user, users || []);
  return option ? [option] : [];
}
