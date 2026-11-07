/**
 * backend/src/modules/platform/platformIntegrations.service.js
 *
 * Platform Super Admin service for global & per-tenant provider administration.
 * Enforces:
 *   - No secrets or payload data exposed
 *   - Platform audit log writing for all state modifications (who, when, old, new, reason)
 *   - Per-client master switch and per-provider state evaluation
 */

const masterDb = require('../../infrastructure/masterDb');
const tenantConnectionManager = require('../../infrastructure/tenant/TenantConnectionManager');
const { audit } = require('../../common/services/audit.service');
const ApiError = require('../../common/errors/ApiError');
const providerRegistry = require('../crm/integrations/providerRegistry');

async function listProviders() {
  const { rows } = await masterDb.query(
    'SELECT * FROM provider_definitions ORDER BY release ASC, provider_code ASC'
  );
  return rows;
}

async function updateGlobalProviderStatus(auth, providerCode, defaultEnabled) {
  const { rows } = await masterDb.query(
    `UPDATE provider_definitions
     SET default_enabled = $2, updated_at = NOW()
     WHERE provider_code = $1
     RETURNING *`,
    [providerCode, Boolean(defaultEnabled)]
  );

  if (rows.length === 0) {
    throw ApiError.notFound(`Provider '${providerCode}' not found`, 'PROVIDER_NOT_FOUND');
  }

  await audit(auth, 'update_global_provider', 'platform_integrations', 'provider', providerCode, {
    defaultEnabled: Boolean(defaultEnabled)
  });

  providerRegistry.invalidateCache();
  return rows[0];
}

/**
 * Toggles the per-tenant Master Switch for Lead Integrations.
 */
async function updateTenantMasterSwitch(auth, tenantId, enabled, reason = 'Administrative update') {
  const { rows: tRows } = await masterDb.query(
    'SELECT tenant_id, tenant_slug, settings FROM tenants WHERE tenant_id = $1',
    [tenantId]
  );
  if (tRows.length === 0) {
    throw ApiError.notFound('Tenant not found', 'TENANT_NOT_FOUND');
  }

  const currentSettings = tRows[0].settings || {};
  const oldState = currentSettings.lead_integrations_enabled !== false;
  const newState = Boolean(enabled);

  // Update tenant settings JSON
  currentSettings.lead_integrations_enabled = newState;
  await masterDb.query(
    'UPDATE tenants SET settings = $1, updated_at = NOW() WHERE tenant_id = $2',
    [JSON.stringify(currentSettings), tenantId]
  );

  // Also maintain override table for fast query
  await masterDb.query(
    `INSERT INTO tenant_provider_overrides (tenant_id, provider_code, enabled, updated_at)
     VALUES ($1, '*', $2, NOW())
     ON CONFLICT (tenant_id, provider_code) DO UPDATE
     SET enabled = EXCLUDED.enabled, updated_at = NOW()`,
    [tenantId, newState]
  );

  const auditAuth = auth ? { ...auth, type: auth.type || 'platform' } : { type: 'platform' };
  await audit(auditAuth, 'update_tenant_master_switch', 'platform_integrations', 'tenant', tenantId, {
    oldState,
    newState,
    reason,
    timestamp: new Date().toISOString()
  });

  providerRegistry.invalidateCache();
  return { tenantId, lead_integrations_enabled: newState };
}

/**
 * Updates a tenant's provider override state: 'inherit', 'enabled', or 'disabled'.
 */
async function updateTenantProviderOverride(auth, tenantId, providerCode, stateOrEnabled, reason = 'Administrative update') {
  if (providerCode === '*') {
    return updateTenantMasterSwitch(auth, tenantId, stateOrEnabled, reason);
  }

  const { rows: prov } = await masterDb.query(
    'SELECT provider_code FROM provider_definitions WHERE provider_code = $1',
    [providerCode]
  );
  if (prov.length === 0) {
    throw ApiError.notFound(`Provider '${providerCode}' not found`, 'PROVIDER_NOT_FOUND');
  }

  // Fetch previous state for audit log
  const { rows: prevRows } = await masterDb.query(
    'SELECT enabled FROM tenant_provider_overrides WHERE tenant_id = $1 AND provider_code = $2',
    [tenantId, providerCode]
  );
  const oldState = prevRows.length > 0 ? (prevRows[0].enabled ? 'enabled' : 'disabled') : 'inherit';

  let newState = 'inherit';
  if (stateOrEnabled === 'inherit' || stateOrEnabled === null) {
    await masterDb.query(
      'DELETE FROM tenant_provider_overrides WHERE tenant_id = $1 AND provider_code = $2',
      [tenantId, providerCode]
    );
    newState = 'inherit';
  } else {
    const isEnabled = stateOrEnabled === 'enabled' || stateOrEnabled === true;
    await masterDb.query(
      `INSERT INTO tenant_provider_overrides (tenant_id, provider_code, enabled, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (tenant_id, provider_code) DO UPDATE
       SET enabled = EXCLUDED.enabled, updated_at = NOW()`,
      [tenantId, providerCode, isEnabled]
    );
    newState = isEnabled ? 'enabled' : 'disabled';
  }

  const auditAuth = auth ? { ...auth, type: auth.type || 'platform' } : { type: 'platform' };
  await audit(auditAuth, 'update_tenant_provider_override', 'platform_integrations', 'tenant', tenantId, {
    providerCode,
    oldState,
    newState,
    reason,
    timestamp: new Date().toISOString()
  });

  providerRegistry.invalidateCache();
  return { tenantId, providerCode, state: newState };
}

/**
 * Bulk action to update multiple tenants with an override state or master switch.
 */
async function bulkOverrideTenantProviders(auth, payload = {}) {
  const tenant_ids = payload.tenant_ids || payload.tenantIds;
  const provider_code = payload.provider_code || payload.providerCode;
  const state = payload.state !== undefined ? payload.state : payload.overrideState;
  const reason = payload.reason || 'Bulk platform update';

  if (!Array.isArray(tenant_ids) || tenant_ids.length === 0) {
    throw ApiError.badRequest('tenant_ids must be a non-empty array', 'TENANT_IDS_REQUIRED');
  }
  if (!provider_code) {
    throw ApiError.badRequest('provider_code is required', 'PROVIDER_CODE_REQUIRED');
  }
  if (state !== undefined && !['inherit', 'enabled', 'disabled', true, false].includes(state)) {
    throw ApiError.badRequest('Invalid override state', 'INVALID_STATE');
  }

  const results = [];
  for (const tid of tenant_ids) {
    const res = await updateTenantProviderOverride(auth, tid, provider_code, state, reason);
    results.push(res);
  }

  return { updatedCount: results.length, items: results };
}

/**
 * Get the platform default policy for tenant integrations.
 */
async function getIntegrationsPolicy() {
  const { rows } = await masterDb.query(
    "SELECT setting_value, updated_at FROM platform_settings WHERE setting_key = 'default_tenant_integrations_policy'"
  );
  if (rows.length === 0 || !rows[0].setting_value) {
    return {
      master_switch: true,
      default_provider_overrides: {}
    };
  }
  return rows[0].setting_value;
}

/**
 * Update the platform default policy for tenant integrations.
 */
async function updateIntegrationsPolicy(auth, policy, reason = 'Policy update') {
  const validPolicy = {
    master_switch: policy.master_switch !== false,
    default_provider_overrides: typeof policy.default_provider_overrides === 'object' && policy.default_provider_overrides !== null
      ? policy.default_provider_overrides
      : {}
  };

  const { rows } = await masterDb.query(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_at)
     VALUES ('default_tenant_integrations_policy', $1, NOW())
     ON CONFLICT (setting_key) DO UPDATE
     SET setting_value = EXCLUDED.setting_value, updated_at = NOW()
     RETURNING *`,
    [JSON.stringify(validPolicy)]
  );

  const auditAuth = auth ? { ...auth, type: auth.type || 'platform' } : { type: 'platform' };
  await audit(auditAuth, 'update_integrations_policy', 'platform_settings', 'policy', 'default_tenant_integrations_policy', {
    policy: validPolicy,
    reason
  });

  return rows[0].setting_value;
}

/**
 * Super Admin matrix of all tenants x all providers.
 */
async function getTenantIntegrationsMatrix() {
  const [tenantsRes, providers, overridesRes] = await Promise.all([
    masterDb.query(`
      SELECT t.tenant_id, t.tenant_slug, t.tenant_name, t.industry_type, t.tenant_status, t.settings,
             td.database_name, td.database_host, td.database_port, td.database_secret_reference, td.database_status
      FROM tenants t
      LEFT JOIN tenant_databases td ON td.tenant_id = t.tenant_id
      ORDER BY t.tenant_name ASC
    `),
    providerRegistry.loadDefinitions(),
    masterDb.query('SELECT tenant_id, provider_code, enabled FROM tenant_provider_overrides')
  ]);

  const overridesMap = new Map();
  for (const r of overridesRes.rows) {
    overridesMap.set(`${r.tenant_id}:${r.provider_code}`, r.enabled);
  }

  const matrix = [];
  for (const t of tenantsRes.rows) {
    const masterOverride = overridesMap.get(`${t.tenant_id}:*`);
    const settingsMaster = t.settings ? t.settings.lead_integrations_enabled : undefined;
    const masterSwitch = masterOverride !== undefined ? Boolean(masterOverride) : (settingsMaster !== false);

    const providerStates = providers.map((p) => {
      const overrideVal = overridesMap.get(`${t.tenant_id}:${p.provider_code}`);
      const tenantOverride = overrideVal !== undefined ? Boolean(overrideVal) : null;
      const evaluation = providerRegistry.evaluateProviderState(p, {
        masterEnabled: masterSwitch,
        tenantOverride,
        isSchemaUpgraded: true
      });

      return {
        provider_code: p.provider_code,
        name: p.name,
        category: p.category,
        override_state: evaluation.override_state,
        effective_state: evaluation.effective_state,
        reason: evaluation.reason,
        available: evaluation.available
      };
    });

    matrix.push({
      tenant_id: t.tenant_id,
      tenant_slug: t.tenant_slug,
      tenant_name: t.tenant_name,
      industry_type: t.industry_type,
      tenant_status: t.tenant_status,
      master_switch: masterSwitch,
      providers: providerStates
    });
  }

  return matrix;
}

async function getTenantIntegrationHealth(auth, tenantId) {
  const { rows: tRows } = await masterDb.query(
    `SELECT t.tenant_id, t.tenant_slug, td.database_name, td.database_host, td.database_port, td.database_secret_reference, td.database_status
     FROM tenants t
     JOIN tenant_databases td ON td.tenant_id = t.tenant_id
     WHERE t.tenant_id = $1`,
    [tenantId]
  );

  if (tRows.length === 0) {
    throw ApiError.notFound('Tenant not found', 'TENANT_NOT_FOUND');
  }

  try {
    const tenantPool = await tenantConnectionManager.getTenantPool(tRows[0]);
    const { rows: stats } = await tenantPool.query(`
      SELECT
        provider_code,
        COUNT(*) AS total_integrations,
        COUNT(*) FILTER (WHERE status = 'active') AS active_count,
        COUNT(*) FILTER (WHERE status = 'configured_untested') AS untested_count,
        COUNT(*) FILTER (WHERE status = 'error') AS error_count,
        MAX(last_event_at) AS latest_event_at,
        MAX(last_error) AS latest_error
      FROM integrations
      GROUP BY provider_code
    `);

    return {
      tenantId,
      tenantSlug: tRows[0].tenant_slug,
      health: stats
    };
  } catch (err) {
    return {
      tenantId,
      tenantSlug: tRows[0].tenant_slug,
      health: [],
      warning: 'Tenant database unmigrated or unreachable: ' + err.message
    };
  }
}

async function getTenantProviderOverrides(tenantId) {
  const { rows } = await masterDb.query(
    'SELECT * FROM tenant_provider_overrides WHERE tenant_id = $1',
    [tenantId]
  );
  return rows;
}

module.exports = {
  listProviders,
  updateGlobalProviderStatus,
  updateTenantMasterSwitch,
  updateTenantProviderOverride,
  bulkOverrideTenantProviders,
  getIntegrationsPolicy,
  updateIntegrationsPolicy,
  getTenantIntegrationsMatrix,
  getTenantProviderOverrides,
  getTenantIntegrationHealth
};
