function navigationKey(module) {
  const config = module.configuration || {};
  return config.navigation_key || module.code;
}

function isModuleEnabled(module, modulesById) {
  if (!module?.tenant_enabled) return false;
  if (!module.parent_id) return true;
  const parent = modulesById.get(module.parent_id);
  return isModuleEnabled(parent, modulesById);
}

/** Keep module-backed navigation catalog rows behind the matching tenant entitlement. */
function filterModuleNavigationRows(rows, definitions) {
  const modules = definitions || [];
  const modulesByCode = new Map(modules.map((module) => [module.code, module]));
  const modulesById = new Map(modules.map((module) => [module.id, module]));
  const roots = modules.filter((module) => !module.parent_id);
  const rootByKey = new Map();
  for (const root of roots) {
    rootByKey.set(navigationKey(root), root);
    rootByKey.set(root.code, root);
  }

  return (rows || []).filter((row) => {
    if (Array.isArray(row.module_codes) && row.module_codes.length) {
      return row.module_codes.every((code) =>
        isModuleEnabled(modulesByCode.get(code), modulesById));
    }
    if (row.module_code) {
      const module = modulesByCode.get(row.module_code);
      return isModuleEnabled(module, modulesById);
    }
    const root = rootByKey.get(row.menu_key);
    if (!root) return true; // System navigation such as Dashboard and Users.
    if (!isModuleEnabled(root, modulesById)) return false;
    if (!row.submenu_key) return true;

    const children = modules.filter((module) => module.parent_id === root.id);
    const child = children.find((module) =>
      navigationKey(module) === row.submenu_key || module.code === row.submenu_key);
    if (child) return isModuleEnabled(child, modulesById);
    // Unmapped submenu rows are stale or incomplete catalog entries. Do not
    // expose them just because their parent module happens to be enabled.
    return false;
  });
}

module.exports = { filterModuleNavigationRows };
