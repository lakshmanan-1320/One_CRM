const PLATFORM_ACTIONS = ['view', 'delete', 'create', 'edit'];

function buildPlatformAccessHierarchy(rows) {
  const menus = new Map();
  for (const row of rows) {
    if (!menus.has(row.menu_key)) {
      menus.set(row.menu_key, {
        key: row.menu_key,
        label: row.menu_label,
        path: row.menu_path,
        icon: row.icon,
        sortOrder: row.menu_sort_order,
        subItems: [],
      });
    }
    if (row.submenu_key) {
      menus.get(row.menu_key).subItems.push({
        key: row.submenu_key,
        label: row.submenu_label,
        path: row.submenu_path,
        sortOrder: row.submenu_sort_order,
        actions: [...PLATFORM_ACTIONS],
      });
    }
  }
  return [...menus.values()]
    .map((menu) => ({ ...menu, subItems: menu.subItems.sort((a, b) => a.sortOrder - b.sortOrder) }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

module.exports = { PLATFORM_ACTIONS, buildPlatformAccessHierarchy };
