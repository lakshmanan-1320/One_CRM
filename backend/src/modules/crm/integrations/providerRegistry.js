/**
 * backend/src/modules/crm/integrations/providerRegistry.js
 *
 * Data-driven Provider Registry. Reads provider_definitions from Master DB.
 * Maps provider_code -> Adapter instance.
 * Enforces per-client master switch, per-provider states, and strict reason codes.
 */

const masterDb = require('../../../infrastructure/masterDb');
const ApiError = require('../../../common/errors/ApiError');
const BaseAdapter = require('./adapters/BaseAdapter');
const WebsiteFormAdapter = require('./adapters/WebsiteFormAdapter');
const WebhookAdapter = require('./adapters/WebhookAdapter');
const CsvImportAdapter = require('./adapters/CsvImportAdapter');
const GoogleSheetsAdapter = require('./adapters/GoogleSheetsAdapter');
const MetaLeadAdsAdapter = require('./adapters/MetaLeadAdsAdapter');
const GoogleAdsAdapter = require('./adapters/GoogleAdsAdapter');

const ADAPTER_CLASSES = {
  website_form: WebsiteFormAdapter,
  webhook: WebhookAdapter,
  csv_import: CsvImportAdapter,
  google_sheets: GoogleSheetsAdapter,
  meta_lead_ads: MetaLeadAdsAdapter,
  google_ads: GoogleAdsAdapter
};

let cachedDefinitions = null;
let lastCacheTime = 0;
const CACHE_TTL_MS = 60000;

async function loadDefinitions() {
  const now = Date.now();
  if (cachedDefinitions && now - lastCacheTime < CACHE_TTL_MS) {
    return cachedDefinitions;
  }

  const { rows } = await masterDb.query(
    'SELECT * FROM provider_definitions ORDER BY release ASC, provider_code ASC'
  );
  cachedDefinitions = rows;
  lastCacheTime = now;
  return rows;
}

async function getProviderDefinition(providerCode) {
  const defs = await loadDefinitions();
  const def = defs.find((d) => d.provider_code === providerCode) || null;
  if (def && def.release >= 2 && def.required_platform_env === undefined) {
    throw ApiError.internal(
      'Master database schema is missing Release 2 migrations (054 pending). Please run master database migrations.',
      'MASTER_SCHEMA_UPGRADE_REQUIRED'
    );
  }
  return def;
}

async function getAdapter(providerCode) {
  const definition = await getProviderDefinition(providerCode);
  if (!definition) return null;

  const AdapterClass = ADAPTER_CLASSES[providerCode] || BaseAdapter;
  return new AdapterClass(definition);
}

/**
 * Checks whether the client-wide Master Switch for Lead Integrations is enabled.
 * Priority:
 * 1. tenant_provider_overrides row for provider_code = '*'
 * 2. tenants.settings->>'lead_integrations_enabled'
 * 3. platform_settings default_tenant_integrations_policy
 * 4. Default: true
 */
async function isTenantIntegrationsMasterEnabled(tenantId) {
  if (!tenantId) return true;

  try {
    // 1. Check override table for master switch '*'
    const { rows: oRows } = await masterDb.query(
      "SELECT enabled FROM tenant_provider_overrides WHERE tenant_id = $1 AND provider_code = '*'",
      [tenantId]
    );
    if (oRows.length > 0) {
      return Boolean(oRows[0].enabled);
    }

    // 2. Check tenant settings JSON
    const { rows: tRows } = await masterDb.query(
      'SELECT settings FROM tenants WHERE tenant_id = $1',
      [tenantId]
    );
    if (tRows.length > 0 && tRows[0].settings) {
      const s = tRows[0].settings;
      if (s.lead_integrations_enabled === false || s.lead_integrations_enabled === 'false') {
        return false;
      }
    }

    // 3. Check platform default policy
    const { rows: pRows } = await masterDb.query(
      "SELECT setting_value FROM platform_settings WHERE setting_key = 'default_tenant_integrations_policy'"
    );
    if (pRows.length > 0 && pRows[0].setting_value) {
      const pol = pRows[0].setting_value;
      if (pol.master_switch === false) {
        return false;
      }
    }

    return true;
  } catch (err) {
    console.warn('[providerRegistry] Error checking master switch, defaulting to true:', err.message);
    return true;
  }
}

/**
 * Evaluates the effective state and reason for a specific provider and tenant.
 * Reasons:
 *   - 'MASTER_SWITCH_OFF'
 *   - 'ADAPTER_NOT_BUILT'
 *   - 'TENANT_SCHEMA_NOT_UPGRADED'
 *   - 'DISABLED_FOR_CLIENT'
 *   - 'PLATFORM_CREDENTIALS_MISSING'
 *   - 'DISABLED_PLATFORM_WIDE'
 *   - 'AVAILABLE'
 */
function evaluateProviderState(def, { masterEnabled = true, tenantOverride = null, isSchemaUpgraded = true, appliedMigrations = null } = {}) {
  const isAdapterBuilt = Boolean(ADAPTER_CLASSES[def.provider_code]);

  if (!masterEnabled) {
    return {
      override_state: tenantOverride === null ? 'inherit' : (tenantOverride ? 'enabled' : 'disabled'),
      effective_state: 'disabled',
      reason: 'MASTER_SWITCH_OFF',
      available: false
    };
  }

  if (!isAdapterBuilt) {
    return {
      override_state: tenantOverride === null ? 'inherit' : (tenantOverride ? 'enabled' : 'disabled'),
      effective_state: 'disabled',
      reason: 'ADAPTER_NOT_BUILT',
      available: false
    };
  }

  let schemaOk = isSchemaUpgraded;
  if (appliedMigrations && def?.provider_code) {
    const requiredMigration = def.min_tenant_migration;
    if (!requiredMigration) {
      throw ApiError.internal(
        `Provider catalog is missing min_tenant_migration for ${def.provider_code}. Please run master migration 060.`
      );
    }
    if (requiredMigration) {
      schemaOk = appliedMigrations.has ? appliedMigrations.has(requiredMigration) : Array.isArray(appliedMigrations) ? appliedMigrations.includes(requiredMigration) : true;
    }
  }

  if (!schemaOk) {
    return {
      override_state: tenantOverride === null ? 'inherit' : (tenantOverride ? 'enabled' : 'disabled'),
      effective_state: 'disabled',
      reason: 'TENANT_SCHEMA_NOT_UPGRADED',
      available: false
    };
  }

  if (tenantOverride === false) {
    return {
      override_state: 'disabled',
      effective_state: 'disabled',
      reason: 'DISABLED_FOR_CLIENT',
      available: false
    };
  }

  const requiredEnv = Array.isArray(def.required_platform_env) ? def.required_platform_env : [];
  const platformConfigured = requiredEnv.every((envVar) => Boolean(process.env[envVar]));
  if (!platformConfigured) {
    return {
      override_state: tenantOverride === null ? 'inherit' : 'enabled',
      effective_state: 'disabled',
      reason: 'PLATFORM_CREDENTIALS_MISSING',
      available: false
    };
  }

  if (tenantOverride === true) {
    return {
      override_state: 'enabled',
      effective_state: 'enabled',
      reason: 'AVAILABLE',
      available: true
    };
  }

  // Inherit platform default
  if (!def.default_enabled) {
    return {
      override_state: 'inherit',
      effective_state: 'disabled',
      reason: 'DISABLED_PLATFORM_WIDE',
      available: false
    };
  }

  return {
    override_state: 'inherit',
    effective_state: 'enabled',
    reason: 'AVAILABLE',
    available: true
  };
}

/**
 * Lists all providers with their effective enabled state for the given tenant.
 */
async function listProviders(tenantId, options = {}) {
  const definitions = await loadDefinitions();
  const masterEnabled = await isTenantIntegrationsMasterEnabled(tenantId);

  let overrides = new Map();
  if (tenantId) {
    const { rows } = await masterDb.query(
      'SELECT provider_code, enabled FROM tenant_provider_overrides WHERE tenant_id = $1',
      [tenantId]
    );
    for (const r of rows) {
      overrides.set(r.provider_code, r.enabled);
    }
  }

  const isSchemaUpgraded = options.isSchemaUpgraded !== false;

  return definitions.map((def) => {
    const hasOverride = overrides.has(def.provider_code);
    const tenantOverride = hasOverride ? overrides.get(def.provider_code) : null;
    const evalResult = evaluateProviderState(def, {
      masterEnabled,
      tenantOverride,
      isSchemaUpgraded
    });

    return {
      provider_code: def.provider_code,
      name: def.name,
      category: def.category,
      capabilities: def.capabilities,
      auth_type: def.auth_type,
      default_enabled: Boolean(def.default_enabled),
      release: def.release,
      enabled: evalResult.effective_state === 'enabled',
      override_state: evalResult.override_state,
      effective_state: evalResult.effective_state,
      reason: evalResult.reason,
      has_tenant_override: hasOverride,
      is_release_1: def.release === 1,
      required_platform_env: Array.isArray(def.required_platform_env) ? def.required_platform_env : [],
      platform_configured: evalResult.reason !== 'PLATFORM_CREDENTIALS_MISSING',
      availability_status: evalResult.available ? 'available' : evalResult.reason.toLowerCase(),
      setup_doc_slug: def.setup_doc_slug || null,
      ui_metadata: def.ui_metadata || {},
      allowed_hosts: def.allowed_hosts || []
    };
  });
}

/**
 * Check whether a specific provider is currently enabled for a tenant.
 */
async function isProviderEnabled(providerCode, tenantId) {
  const masterEnabled = await isTenantIntegrationsMasterEnabled(tenantId);
  if (!masterEnabled) return false;

  const def = await getProviderDefinition(providerCode);
  if (!def) return false;

  let tenantOverride = null;
  if (tenantId) {
    const { rows } = await masterDb.query(
      'SELECT enabled FROM tenant_provider_overrides WHERE tenant_id = $1 AND provider_code = $2',
      [tenantId, providerCode]
    );
    if (rows.length > 0) {
      tenantOverride = Boolean(rows[0].enabled);
    }
  }

  const evalResult = evaluateProviderState(def, {
    masterEnabled,
    tenantOverride,
    isSchemaUpgraded: true
  });

  return evalResult.effective_state === 'enabled';
}

function invalidateCache() {
  cachedDefinitions = null;
  lastCacheTime = 0;
}

module.exports = {
  loadDefinitions,
  getProviderDefinition,
  getAdapter,
  listProviders,
  isProviderEnabled,
  isTenantIntegrationsMasterEnabled,
  evaluateProviderState,
  invalidateCache,
};
