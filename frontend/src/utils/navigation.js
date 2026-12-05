/**
 * frontend/src/utils/navigation.js
 *
 * Helpers over the navigation tree the auth store holds (what the user is
 * allowed to open). Shared by the header search and the dashboard.
 */

/** Flattens the navigation tree into { label, group, path } entries. */
export function flattenNavigation(items = []) {
  const results = [];
  const seen = new Set();
  const add = (label, group, path) => {
    if (!label || !path || seen.has(path)) return;
    seen.add(path);
    results.push({ label, group, path });
  };
  items.forEach((item) => {
    const subItems = Array.isArray(item.subItems) ? item.subItems : [];
    if (!subItems.length) add(item.label, 'Pages', item.path);
    subItems.forEach((sub) => {
      if (typeof sub !== 'object') return;
      const children = Array.isArray(sub.subItems) ? sub.subItems : [];
      if (children.length) children.forEach((child) => add(child.label, `${item.label} · ${sub.label}`, child.path));
      else add(sub.label, item.label, sub.path);
    });
  });
  return results;
}

/** Up to two initials from a display name. */
export function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'U';
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join('');
}
