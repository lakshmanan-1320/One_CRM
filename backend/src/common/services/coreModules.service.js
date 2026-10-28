/**
 * src/common/services/coreModules.service.js
 *
 * Single source of truth for platform Core / BASE module codes.
 * Reads from Master DB module_definitions (is_core = true OR category_code = 'BASE').
 * Uses a 60-second in-memory cache to ensure high performance without per-item DB hits.
 */

const masterDb = require('../../infrastructure/masterDb');

let cachedCoreCodes = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 60 * 1000;

/**
 * Get Set of core module codes from module_definitions
 * (where is_core = true OR category_code = 'BASE') and active = true.
 */
async function getCoreModuleCodes({ bypassCache = false } = {}) {
  const now = Date.now();
  if (!bypassCache && cachedCoreCodes && now < cacheExpiry) {
    return cachedCoreCodes;
  }

  try {
    const res = await masterDb.query(`
      SELECT code
      FROM public.module_definitions
      WHERE (is_core = true OR category_code = 'BASE')
        AND active = true
    `);
    const codes = new Set(
      res.rows
        .filter((r) => r.is_core === true || r.category_code === 'BASE' || (r.is_core === undefined && r.category_code === undefined))
        .map((r) => r.code)
    );
    cachedCoreCodes = codes;
    cacheExpiry = now + CACHE_TTL_MS;
    return codes;
  } catch (err) {
    console.warn('[coreModules.service] Failed to fetch core modules from masterDb:', err.message);
    if (cachedCoreCodes) return cachedCoreCodes;
    return new Set();
  }
}

/**
 * Check if a given module code is core / BASE.
 */
async function isCoreModule(code) {
  if (!code) return false;
  const coreSet = await getCoreModuleCodes();
  return coreSet.has(code);
}

/**
 * Invalidate cache (used during tests or module catalog updates).
 */
function clearCoreModulesCache() {
  cachedCoreCodes = null;
  cacheExpiry = 0;
}

module.exports = {
  getCoreModuleCodes,
  isCoreModule,
  clearCoreModulesCache,
};
