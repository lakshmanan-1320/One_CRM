/**
 * backend/src/modules/catalog/catalog.repository.js
 *
 * Dedicated data access layer for Tenant Products & Services / Catalogue.
 * Executes parameterized queries against the tenant database pool.
 */

const SETTINGS_COLUMNS = `setting_id, item_singular, item_plural, currency, field_definitions, allow_categories,
  billing_types, tax_rates, code_prefix, next_code_number, industry_key, defaults_applied_at, created_at, updated_at`;

/** The company's catalogue settings row, or null when it has none yet. */
async function findCatalogSettings(pool) {
  const { rows } = await pool.query(`SELECT ${SETTINGS_COLUMNS} FROM catalog_settings ORDER BY created_at LIMIT 1`);
  return rows[0] || null;
}

/** Settings row, or an empty setup (no fields, no lists) when none exists. */
async function getCatalogSettings(pool) {
  const row = await findCatalogSettings(pool);
  if (row) return row;
  return {
    item_singular: 'Item',
    item_plural: 'Items',
    currency: null,
    field_definitions: [],
    allow_categories: true,
    billing_types: [],
    tax_rates: [],
    code_prefix: null,
    next_code_number: 1,
  };
}

/** Updates the settings the company can change (only the keys that are given). */
async function updateCatalogSettings(pool, data) {
  const existing = await findCatalogSettings(pool);
  const json = (v) => (v === undefined ? null : JSON.stringify(v));

  if (existing) {
    const { rows } = await pool.query(
      `UPDATE catalog_settings
       SET item_singular = COALESCE($1, item_singular),
           item_plural = COALESCE($2, item_plural),
           currency = COALESCE($3, currency),
           field_definitions = COALESCE($4::jsonb, field_definitions),
           allow_categories = COALESCE($5, allow_categories),
           billing_types = COALESCE($6::jsonb, billing_types),
           tax_rates = COALESCE($7::jsonb, tax_rates),
           code_prefix = COALESCE($8, code_prefix),
           updated_at = NOW()
       WHERE setting_id = $9
       RETURNING ${SETTINGS_COLUMNS}`,
      [
        data.item_singular ?? null,
        data.item_plural ?? null,
        data.currency ?? null,
        json(data.field_definitions),
        data.allow_categories ?? null,
        json(data.billing_types),
        json(data.tax_rates),
        data.code_prefix ?? null,
        existing.setting_id,
      ]
    );
    return rows[0];
  }
  return insertCatalogSettings(pool, data);
}

async function insertCatalogSettings(pool, data) {
  const { rows } = await pool.query(
    `INSERT INTO catalog_settings (
       item_singular, item_plural, currency, field_definitions, allow_categories,
       billing_types, tax_rates, code_prefix, industry_key, defaults_applied_at
     ) VALUES ($1, $2, $3, $4, COALESCE($5, true), $6, $7, $8, $9, $10)
     RETURNING ${SETTINGS_COLUMNS}`,
    [
      data.item_singular || 'Item',
      data.item_plural || 'Items',
      data.currency || null,
      JSON.stringify(data.field_definitions || []),
      data.allow_categories ?? null,
      JSON.stringify(data.billing_types || []),
      JSON.stringify(data.tax_rates || []),
      data.code_prefix || null,
      data.industry_key || null,
      data.defaults_applied_at || null,
    ]
  );
  return rows[0];
}

/**
 * Copies industry defaults into the settings.
 * mode "fill": only empty lists / prefix are filled (first load after an upgrade).
 * mode "replace": everything is overwritten (Reset to industry defaults).
 */
async function applyDefaultsToSettings(pool, settingId, defaults, mode = 'fill') {
  const replace = mode === 'replace';
  const { rows } = await pool.query(
    `UPDATE catalog_settings SET
       item_singular     = CASE WHEN $2 THEN $3 ELSE item_singular END,
       item_plural       = CASE WHEN $2 THEN $4 ELSE item_plural END,
       currency          = CASE WHEN $2 THEN COALESCE($5, currency) ELSE currency END,
       field_definitions = CASE WHEN $2 THEN $6::jsonb ELSE field_definitions END,
       billing_types     = CASE WHEN $2 OR billing_types = '[]'::jsonb THEN $7::jsonb ELSE billing_types END,
       tax_rates         = CASE WHEN $2 OR tax_rates = '[]'::jsonb THEN $8::jsonb ELSE tax_rates END,
       code_prefix       = CASE WHEN $2 OR code_prefix IS NULL THEN $9 ELSE code_prefix END,
       industry_key      = $10,
       defaults_applied_at = NOW(),
       updated_at        = NOW()
     WHERE setting_id = $1
       -- "fill" runs once: when two requests arrive together only one gets the row.
       AND ($2 OR defaults_applied_at IS NULL)
     RETURNING ${SETTINGS_COLUMNS}`,
    [
      settingId,
      replace,
      defaults.item_singular,
      defaults.item_plural,
      defaults.currency || null,
      JSON.stringify(defaults.field_definitions || []),
      JSON.stringify(defaults.billing_types || []),
      JSON.stringify(defaults.tax_rates || []),
      defaults.code_prefix || null,
      defaults.industry_key || null,
    ]
  );
  return rows[0];
}

/** Takes the next item number atomically: returns { code_prefix, item_singular, number }. */
async function takeNextCodeNumber(pool) {
  const { rows } = await pool.query(
    `UPDATE catalog_settings
        SET next_code_number = next_code_number + 1
      WHERE setting_id = (SELECT setting_id FROM catalog_settings ORDER BY created_at LIMIT 1)
      RETURNING code_prefix, item_singular, next_code_number - 1 AS number`
  );
  return rows[0] || null;
}

/**
 * Categories with how many items (not archived) and sub-categories each has.
 */
async function getCategories(pool, { activeOnly = false } = {}) {
  const where = activeOnly ? 'WHERE c.is_active = true' : '';
  const { rows } = await pool.query(
    `SELECT c.category_id, c.parent_id, c.name, c.code, c.description, c.sort_order, c.is_active,
            c.created_at, c.updated_at,
            (SELECT COUNT(*)::int FROM catalog_items i
              WHERE i.category_id = c.category_id AND i.status <> 'archived') AS item_count,
            (SELECT COUNT(*)::int FROM catalog_categories k WHERE k.parent_id = c.category_id) AS child_count,
            -- Product types this category is used for (empty = all types).
            COALESCE((SELECT array_agg(ct.type_id) FROM catalog_category_types ct WHERE ct.category_id = c.category_id), '{}') AS type_ids
       FROM catalog_categories c
       ${where}
      ORDER BY c.sort_order ASC, c.name ASC`
  );
  return rows;
}

/**
 * Gets a single category by ID.
 */
async function getCategoryById(pool, categoryId) {
  const { rows } = await pool.query(
    `SELECT * FROM catalog_categories WHERE category_id = $1`,
    [categoryId]
  );
  return rows[0] || null;
}

/**
 * Creates a new category.
 */
async function createCategory(pool, data) {
  const { rows } = await pool.query(
    `INSERT INTO catalog_categories (parent_id, name, code, description, sort_order, is_active)
     VALUES ($1, $2, $3, $4, COALESCE($5, 0), COALESCE($6, true))
     RETURNING *`,
    [
      data.parent_id || null,
      data.name,
      data.code || null,
      data.description || null,
      data.sort_order,
      data.is_active,
    ]
  );
  return rows[0];
}

/**
 * Updates a category. parent_id: undefined = keep, null = make it a top-level category.
 */
async function updateCategory(pool, categoryId, data) {
  const { rows } = await pool.query(
    `UPDATE catalog_categories
     SET parent_id = CASE WHEN $1 THEN $2::uuid ELSE parent_id END,
         name = COALESCE($3, name),
         code = CASE WHEN $4 THEN $5 ELSE code END,
         description = CASE WHEN $6 THEN $7 ELSE description END,
         sort_order = COALESCE($8, sort_order),
         is_active = COALESCE($9, is_active),
         updated_at = NOW()
     WHERE category_id = $10
     RETURNING *`,
    [
      data.parent_id !== undefined,
      data.parent_id || null,
      data.name ?? null,
      data.code !== undefined,
      data.code || null,
      data.description !== undefined,
      data.description || null,
      data.sort_order ?? null,
      data.is_active ?? null,
      categoryId,
    ]
  );
  return rows[0] || null;
}

/** New sort order for several categories at once: [{ category_id, sort_order }]. */
async function reorderCategories(pool, entries) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const e of entries) {
      await client.query(
        `UPDATE catalog_categories SET sort_order = $2, updated_at = NOW() WHERE category_id = $1`,
        [e.category_id, e.sort_order]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Replaces the product types a category is used for (empty = all types). */
async function setCategoryTypes(pool, categoryId, typeIds) {
  await pool.query('DELETE FROM catalog_category_types WHERE category_id = $1', [categoryId]);
  if (typeIds.length) {
    await pool.query(
      `INSERT INTO catalog_category_types (category_id, type_id)
       SELECT $1, t FROM unnest($2::uuid[]) AS t ON CONFLICT DO NOTHING`,
      [categoryId, typeIds]
    );
  }
}

/** Product types a category is used for: [type_id]. */
async function findCategoryTypeIds(pool, categoryId) {
  const { rows } = await pool.query('SELECT type_id FROM catalog_category_types WHERE category_id = $1', [categoryId]);
  return rows.map((r) => r.type_id);
}

/** How many items and sub-categories use this category. */
async function countCategoryUsage(pool, categoryId) {
  const { rows } = await pool.query(
    `SELECT (SELECT COUNT(*)::int FROM catalog_items WHERE category_id = $1 AND status <> 'archived') AS items,
            (SELECT COUNT(*)::int FROM catalog_categories WHERE parent_id = $1) AS children`,
    [categoryId]
  );
  return rows[0];
}

/** Deletes a category (only call after checking it has no items or sub-categories). */
async function deleteCategory(pool, categoryId) {
  // Archived items keep no link to a deleted category.
  await pool.query(`UPDATE catalog_items SET category_id = NULL WHERE category_id = $1 AND status = 'archived'`, [categoryId]);
  const { rowCount } = await pool.query('DELETE FROM catalog_categories WHERE category_id = $1', [categoryId]);
  return rowCount > 0;
}

/** Category with this name under the same parent (case-insensitive), or null. */
async function findCategoryByName(pool, name, parentId = null) {
  const { rows } = await pool.query(
    `SELECT * FROM catalog_categories
      WHERE LOWER(name) = LOWER($1) AND parent_id IS NOT DISTINCT FROM $2::uuid
      LIMIT 1`,
    [name, parentId]
  );
  return rows[0] || null;
}

async function countCategories(pool) {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM catalog_categories');
  return rows[0].n;
}

/**
 * Queries paginated catalog items with dynamic search and filtering.
 */
async function findItems(pool, options = {}) {
  const {
    search,
    category_id,
    status = 'active',
    item_type,
    min_price,
    max_price,
    limit = 20,
    offset = 0,
    sort_by = 'created_at',
    sort_order = 'DESC',
  } = options;

  const conditions = [];
  const params = [];
  let pIdx = 1;

  // Status filter (defaults to active items; 'ALL' fetches active and inactive, but excludes archived)
  if (status && status !== 'ALL') {
    conditions.push(`i.status = $${pIdx++}`);
    params.push(status);
  } else {
    conditions.push(`i.status != 'archived'`);
  }

  // Category filter: the category and all its sub-categories
  if (category_id) {
    conditions.push(`i.category_id IN (
      WITH RECURSIVE sub AS (
        SELECT category_id FROM catalog_categories WHERE category_id = $${pIdx++}
        UNION ALL
        SELECT k.category_id FROM catalog_categories k JOIN sub ON k.parent_id = sub.category_id
      ) SELECT category_id FROM sub)`);
    params.push(category_id);
  }

  // Item type filter
  if (item_type) {
    conditions.push(`i.item_type = $${pIdx++}`);
    params.push(item_type);
  }

  // Filters on custom fields: [{ key, op: 'eq' | 'like' | 'has' | 'min' | 'max', value }]
  // (keys are checked against the company's filterable fields in the service).
  for (const f of options.customFilters || []) {
    const keyParam = `$${pIdx++}`;
    params.push(f.key);
    const valueParam = `$${pIdx++}`;
    if (f.op === 'has') {
      conditions.push(`(i.custom_fields -> ${keyParam}) ? ${valueParam}`);
      params.push(String(f.value));
    } else if (f.op === 'like') {
      conditions.push(`(i.custom_fields ->> ${keyParam}) ILIKE ${valueParam}`);
      params.push(`%${String(f.value)}%`);
    } else if (f.op === 'min' || f.op === 'max') {
      conditions.push(`(CASE WHEN (i.custom_fields ->> ${keyParam}) ~ '^-?[0-9]+(\\.[0-9]+)?$'
                         THEN (i.custom_fields ->> ${keyParam})::numeric END) ${f.op === 'min' ? '>=' : '<='} ${valueParam}::numeric`);
      params.push(Number(f.value));
    } else {
      conditions.push(`LOWER(i.custom_fields ->> ${keyParam}) = LOWER(${valueParam})`);
      params.push(String(f.value));
    }
  }

  // Product type filter
  if (options.type_id) {
    conditions.push(`i.type_id = $${pIdx++}`);
    params.push(options.type_id);
  }


  // Price range filter
  if (min_price !== undefined && min_price !== null && min_price !== '') {
    conditions.push(`i.base_price >= $${pIdx++}`);
    params.push(Number(min_price));
  }
  if (max_price !== undefined && max_price !== null && max_price !== '') {
    conditions.push(`i.base_price <= $${pIdx++}`);
    params.push(Number(max_price));
  }

  // Search filter (searches name, code, description, and custom_fields JSONB values)
  if (search && search.trim()) {
    const s = `%${search.trim().toLowerCase()}%`;
    conditions.push(
      `(LOWER(i.name) LIKE $${pIdx} OR LOWER(COALESCE(i.code, '')) LIKE $${pIdx} OR LOWER(COALESCE(i.description, '')) LIKE $${pIdx} OR i.custom_fields::text ILIKE $${pIdx})`
    );
    params.push(s);
    pIdx++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeSortCol = ['name', 'code', 'base_price', 'status', 'created_at'].includes(sort_by)
    ? `i.${sort_by}`
    : 'i.created_at';
  const safeSortDir = sort_order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  const listQuery = `
    SELECT 
      i.item_id,
      i.category_id,
      c.name AS category_name,
      c.code AS category_code,
      i.name,
      i.code,
      i.item_type,
      i.description,
      i.base_price,
      i.currency,
      i.tax_rate,
      i.billing_type,
      i.status,
      i.custom_fields,
      i.metadata,
      i.created_at,
      i.updated_at,
      i.type_id,
      t.name AS type_name,
      t.type_key
    FROM catalog_items i
    LEFT JOIN catalog_categories c ON c.category_id = i.category_id
    LEFT JOIN catalog_item_types t ON t.type_id = i.type_id
    ${whereClause}
    ORDER BY ${safeSortCol} ${safeSortDir}
    LIMIT $${pIdx++} OFFSET $${pIdx++}
  `;

  const countQuery = `
    SELECT COUNT(*)::int AS total
    FROM catalog_items i
    ${whereClause}
  `;

  const listParams = [...params, Number(limit), Number(offset)];
  const [listRes, countRes] = await Promise.all([
    pool.query(listQuery, listParams),
    pool.query(countQuery, params),
  ]);

  return {
    items: listRes.rows,
    total: countRes.rows[0]?.total || 0,
  };
}

/**
 * Retrieves a single item by ID.
 */
async function findItemById(pool, itemId) {
  const { rows } = await pool.query(
    `SELECT 
       i.*,
       c.name AS category_name,
       c.code AS category_code,
       t.name AS type_name,
       t.type_key
     FROM catalog_items i
     LEFT JOIN catalog_categories c ON c.category_id = i.category_id
     LEFT JOIN catalog_item_types t ON t.type_id = i.type_id
     WHERE i.item_id = $1`,
    [itemId]
  );
  return rows[0] || null;
}

/**
 * Retrieves a single item by unique code.
 */
async function findItemByCode(pool, code) {
  if (!code) return null;
  const { rows } = await pool.query(
    `SELECT * FROM catalog_items WHERE LOWER(code) = LOWER($1) LIMIT 1`,
    [code.trim()]
  );
  return rows[0] || null;
}

/**
 * Inserts a new catalog item.
 */
async function createItem(pool, data) {
  const { rows } = await pool.query(
    `INSERT INTO catalog_items (
       category_id, name, code, item_type, description,
       base_price, currency, tax_rate, billing_type, status,
       custom_fields, metadata, type_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING *`,
    [
      data.category_id || null,
      data.name,
      data.code || null,
      data.item_type || 'product',
      data.description || null,
      Number(data.base_price) || 0,
      data.currency,
      Number(data.tax_rate) || 0,
      data.billing_type || null,
      data.status || 'active',
      JSON.stringify(data.custom_fields || {}),
      JSON.stringify(data.metadata || {}),
      data.type_id || null,
    ]
  );
  return rows[0];
}

/**
 * Updates an existing catalog item.
 */
async function updateItem(pool, itemId, data) {
  const fields = [];
  const values = [];
  let pIdx = 1;

  if (data.name !== undefined) {
    fields.push(`name = $${pIdx++}`);
    values.push(data.name);
  }
  if (data.code !== undefined) {
    fields.push(`code = $${pIdx++}`);
    values.push(data.code || null);
  }
  if (data.category_id !== undefined) {
    fields.push(`category_id = $${pIdx++}`);
    values.push(data.category_id || null);
  }
  if (data.item_type !== undefined) {
    fields.push(`item_type = $${pIdx++}`);
    values.push(data.item_type);
  }
  if (data.type_id !== undefined) {
    fields.push(`type_id = $${pIdx++}`);
    values.push(data.type_id || null);
  }
  if (data.description !== undefined) {
    fields.push(`description = $${pIdx++}`);
    values.push(data.description || null);
  }
  if (data.base_price !== undefined) {
    fields.push(`base_price = $${pIdx++}`);
    values.push(Number(data.base_price) || 0);
  }
  if (data.currency !== undefined) {
    fields.push(`currency = $${pIdx++}`);
    values.push(data.currency);
  }
  if (data.tax_rate !== undefined) {
    fields.push(`tax_rate = $${pIdx++}`);
    values.push(Number(data.tax_rate) || 0);
  }
  if (data.billing_type !== undefined) {
    fields.push(`billing_type = $${pIdx++}`);
    values.push(data.billing_type || null);
  }
  if (data.status !== undefined) {
    fields.push(`status = $${pIdx++}`);
    values.push(data.status);
  }
  if (data.custom_fields !== undefined) {
    fields.push(`custom_fields = $${pIdx++}`);
    values.push(JSON.stringify(data.custom_fields));
  }
  if (data.metadata !== undefined) {
    fields.push(`metadata = $${pIdx++}`);
    values.push(JSON.stringify(data.metadata));
  }

  if (fields.length === 0) return findItemById(pool, itemId);

  fields.push(`updated_at = NOW()`);
  values.push(itemId);

  const query = `
    UPDATE catalog_items
    SET ${fields.join(', ')}
    WHERE item_id = $${pIdx}
    RETURNING *
  `;

  const { rows } = await pool.query(query, values);
  return rows[0] || null;
}

/**
 * Toggles or updates status of an item.
 */
async function setItemStatus(pool, itemId, status) {
  const { rows } = await pool.query(
    `UPDATE catalog_items
     SET status = $1, updated_at = NOW()
     WHERE item_id = $2
     RETURNING *`,
    [status, itemId]
  );
  return rows[0] || null;
}

/**
 * Soft deletes an item by setting status to archived.
 */
async function deleteItem(pool, itemId) {
  return setItemStatus(pool, itemId, 'archived');
}

/**
 * Upserts an item by unique code (used in Excel / CSV bulk import).
 */
async function upsertItemByCode(pool, data) {
  const query = `
    INSERT INTO catalog_items (
      category_id, name, code, item_type, description,
      base_price, currency, tax_rate, billing_type, status,
      custom_fields, metadata, type_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    ON CONFLICT (code) DO UPDATE SET
      category_id = COALESCE(EXCLUDED.category_id, catalog_items.category_id),
      name = EXCLUDED.name,
      item_type = EXCLUDED.item_type,
      type_id = COALESCE(EXCLUDED.type_id, catalog_items.type_id),
      description = COALESCE(EXCLUDED.description, catalog_items.description),
      base_price = EXCLUDED.base_price,
      currency = EXCLUDED.currency,
      tax_rate = EXCLUDED.tax_rate,
      billing_type = EXCLUDED.billing_type,
      status = EXCLUDED.status,
      custom_fields = catalog_items.custom_fields || EXCLUDED.custom_fields,
      updated_at = NOW()
    RETURNING *
  `;
  const values = [
    data.category_id || null,
    data.name,
    data.code,
    data.item_type || 'product',
    data.description || null,
    Number(data.base_price) || 0,
    data.currency,
    Number(data.tax_rate) || 0,
    data.billing_type || null,
    data.status || 'active',
    JSON.stringify(data.custom_fields || {}),
    JSON.stringify(data.metadata || {}),
    data.type_id || null,
  ];
  const { rows } = await pool.query(query, values);
  return rows[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// PLUG & PLAY: LEAD & DEAL CATALOG ITEMS INTEGRATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Retrieves all catalog items linked to a specific lead.
 */
async function findLeadItems(pool, leadId) {
  const { rows } = await pool.query(
    `SELECT 
       lci.link_id,
       lci.lead_id,
       lci.item_id,
       lci.quantity,
       lci.quoted_price,
       lci.notes,
       lci.created_at,
       i.name AS item_name,
       i.code AS item_code,
       i.item_type,
       i.base_price,
       i.currency,
       i.billing_type,
       i.status AS item_status,
       c.name AS category_name
     FROM lead_catalog_items lci
     JOIN catalog_items i ON i.item_id = lci.item_id
     LEFT JOIN catalog_categories c ON c.category_id = i.category_id
     WHERE lci.lead_id = $1
     ORDER BY lci.created_at ASC`,
    [leadId]
  );
  return rows;
}

async function leadExists(pool, leadId) {
  const { rows } = await pool.query('SELECT 1 FROM leads WHERE lead_id = $1', [leadId]);
  return rows.length > 0;
}

/** The user's granted actions on the Catalogue menu: [{ submenu_key, action_code }]. */
async function findCatalogGrants(pool, userId) {
  const { rows } = await pool.query(
    `SELECT submenu_key, action_code FROM client_user_navigation_permissions
      WHERE user_id = $1 AND menu_key = 'catalog'`,
    [userId]
  );
  return rows;
}

/**
 * Attaches or updates a catalog item on a lead.
 */
async function linkLeadItem(pool, { leadId, itemId, quantity = 1, quotedPrice = null, notes = null }) {
  const { rows } = await pool.query(
    `INSERT INTO lead_catalog_items (lead_id, item_id, quantity, quoted_price, notes)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (lead_id, item_id) DO UPDATE SET
       quantity = EXCLUDED.quantity,
       quoted_price = COALESCE(EXCLUDED.quoted_price, lead_catalog_items.quoted_price),
       notes = COALESCE(EXCLUDED.notes, lead_catalog_items.notes)
     RETURNING *`,
    [leadId, itemId, quantity, quotedPrice, notes]
  );
  return rows[0];
}

/**
 * Unlinks a catalog item from a lead.
 */
async function unlinkLeadItem(pool, leadId, itemId) {
  const { rowCount } = await pool.query(
    `DELETE FROM lead_catalog_items WHERE lead_id = $1 AND item_id = $2`,
    [leadId, itemId]
  );
  return rowCount > 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// LINKED LISTS: options that come from other parts of the CRM
// ─────────────────────────────────────────────────────────────────────────────

/**
 * CRM data a "linked list" field can read from. Only these queries ever run,
 * and a source is offered only when its table exists in the company database.
 */
const LOOKUP_SOURCES = {
  team_members: {
    label: 'Team members',
    table: 'users',
    sql: `SELECT user_id::text AS value, user_name AS label FROM users
           WHERE COALESCE(LOWER(user_status), 'active') = 'active' ORDER BY user_name`,
  },
  batches: {
    label: 'Batches',
    table: 'batches',
    sql: `SELECT batch_id::text AS value, name AS label FROM batches ORDER BY start_date DESC NULLS LAST, name`,
  },
};

/** Every source the platform supports: [{ key, label }] (for the Super Admin defaults screen). */
function allLookupSources() {
  return Object.entries(LOOKUP_SOURCES).map(([key, s]) => ({ key, label: s.label }));
}

/** Sources available in this company's database: [{ key, label }]. */
async function listLookupSources(pool) {
  const keys = Object.keys(LOOKUP_SOURCES);
  const { rows } = await pool.query(
    `SELECT t AS table_name FROM unnest($1::text[]) AS t WHERE to_regclass('public.' || t) IS NOT NULL`,
    [keys.map((k) => LOOKUP_SOURCES[k].table)]
  );
  const present = new Set(rows.map((r) => r.table_name));
  return keys.filter((k) => present.has(LOOKUP_SOURCES[k].table)).map((k) => ({ key: k, label: LOOKUP_SOURCES[k].label }));
}

/** Options of one source: [{ value, label }], or null when the source is unknown or missing. */
async function findLookupOptions(pool, sourceKey) {
  const source = LOOKUP_SOURCES[sourceKey];
  if (!source) return null;
  const available = await listLookupSources(pool);
  if (!available.some((x) => x.key === sourceKey)) return null;
  const { rows } = await pool.query(source.sql);
  return rows;
}

module.exports = {
  findCatalogSettings,
  getCatalogSettings,
  updateCatalogSettings,
  insertCatalogSettings,
  applyDefaultsToSettings,
  takeNextCodeNumber,
  getCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  reorderCategories,
  countCategoryUsage,
  setCategoryTypes,
  findCategoryTypeIds,
  deleteCategory,
  findCategoryByName,
  countCategories,
  allLookupSources,
  listLookupSources,
  findLookupOptions,
  findItems,
  findItemById,
  findItemByCode,
  createItem,
  updateItem,
  setItemStatus,
  deleteItem,
  upsertItemByCode,
  findLeadItems,
  leadExists,
  findCatalogGrants,
  linkLeadItem,
  unlinkLeadItem,
};

