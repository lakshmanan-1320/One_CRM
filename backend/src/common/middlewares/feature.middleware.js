/**
 * src/common/middlewares/feature.middleware.js
 *
 * Middleware to enforce tenant feature entitlements on tenant API routes.
 * Verifies that the tenant has the specified module/feature enabled in Master DB `tenant_features`.
 * Platform Super Admins bypass tenant feature restrictions.
 */

const masterDb = require('../../infrastructure/masterDb');

function requireFeature(featureCode, { exact = false } = {}) {
  return async (req, res, next) => {
    // Platform users (Super Admin) bypass tenant feature restrictions
    if (req.auth?.type === 'platform') {
      return next();
    }

    const tenantId = req.auth?.tenantId || req.tenantMeta?.tenant_id;
    if (!tenantId) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'TENANT_CONTEXT_REQUIRED',
          message: 'Tenant context is required to access this feature',
        },
      });
    }

    try {
      // Support industry aliases (e.g. 'education', 'banking')
      if (featureCode === 'education' || featureCode === 'banking') {
        const indCheck = await masterDb.query(
          `
          SELECT t.industry_type, COUNT(tf.id) AS feature_count
          FROM public.tenants t
          LEFT JOIN public.tenant_features tf
            ON tf.tenant_id = t.tenant_id
           AND tf.enabled = true
          LEFT JOIN public.module_definitions md
            ON (md.id = tf.module_id OR md.code = tf.feature_code)
           AND md.configuration->'industries' ? $2
          WHERE t.tenant_id = $1::uuid
          GROUP BY t.industry_type;
          `,
          [tenantId, featureCode]
        );

        if (indCheck.rowCount && (
          String(indCheck.rows[0].industry_type || '').toLowerCase() === featureCode ||
          Number(indCheck.rows[0].feature_count) > 0
        )) {
          return next();
        }
      }

      const query = `

        SELECT
          md.code,
          md.category_code,
          md.is_core,
          md.active,
          md.parent_id,
          parent.code AS parent_code,
          COALESCE(tf.enabled, false) AS enabled
        FROM public.module_definitions md
        LEFT JOIN public.module_definitions parent ON parent.id = md.parent_id
        LEFT JOIN public.tenant_features tf
          ON (tf.module_id = md.id OR tf.feature_code = md.code)
         AND tf.tenant_id = $1::uuid
        WHERE md.code = $2
        LIMIT 1;
      `;

      const result = await masterDb.query(query, [tenantId, featureCode]);

      if (!result.rowCount) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'MODULE_DISABLED',
            message: `Feature '${featureCode}' is not recognized in catalogue`,
          },
        });
      }

      const row = result.rows[0];

      // Child modules used as independent menu entitlements must be enabled
      // explicitly. The legacy parent fallback below remains for older routes.
      if (exact && !row.enabled) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'MODULE_DISABLED',
            message: `Feature '${featureCode}' is not enabled for this workspace`,
          },
        });
      }

      // Handle LEGACY records: Allow grandfathered access ONLY if tenant already has enabled = true
      if (row.category_code === 'LEGACY') {
        if (row.enabled) {
          return next();
        }
        return res.status(403).json({
          success: false,
          error: {
            code: 'MODULE_DISABLED',
            message: `Feature '${featureCode}' is a legacy grandfathered capability and is not enabled for this workspace`,
          },
        });
      }

      if (!row.active) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'MODULE_DISABLED',
            message: `Feature '${featureCode}' is inactive in platform catalogue`,
          },
        });
      }

      const isCore = Boolean(row.is_core);
      if (!isCore && !row.enabled) {
        // If child feature requested, check if parent container is enabled
        if (row.parent_code) {
          const parentCheck = await masterDb.query(
            `
            SELECT tf.enabled
            FROM public.tenant_features tf
            JOIN public.module_definitions md ON md.id = tf.module_id OR md.code = tf.feature_code
            WHERE tf.tenant_id = $1::uuid AND md.code = $2 AND tf.enabled = true
            LIMIT 1;
            `,
            [tenantId, row.parent_code]
          );

          if (!parentCheck.rowCount) {
            return res.status(403).json({
              success: false,
              error: {
                code: 'MODULE_DISABLED',
                message: `Feature '${featureCode}' is not enabled for this workspace`,
              },
            });
          }
        } else {
          return res.status(403).json({
            success: false,
            error: {
              code: 'MODULE_DISABLED',
              message: `Feature '${featureCode}' is not enabled for this workspace`,
            },
          });
        }
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = {
  requireFeature,
};
