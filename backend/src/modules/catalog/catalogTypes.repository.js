/**
 * backend/src/modules/catalog/catalogTypes.repository.js
 *
 * Company DB: product types (Course, Study Material, Hostel...). Each type has
 * its own fields, code prefix/numbering and allowed billing types.
 */

const TYPE_COLUMNS = `t.type_id, t.type_key, t.name, t.plural, t.code_prefix, t.next_code_number,
  t.field_definitions, t.billing_types, t.tax_rates, t.is_active, t.sort_order, t.created_at, t.updated_at`;

/** null/undefined -> SQL NULL (all allowed); array -> JSON text. */
const jsonOrNull = (v) => (v === null || v === undefined ? null : JSON.stringify(v));

/** Types in display order, with how many products (not archived) each has. */
async function listTypes(pool, { activeOnly = false } = {}) {
  const { rows } = await pool.query(
    `SELECT ${TYPE_COLUMNS},
            (SELECT COUNT(*)::int FROM catalog_items i WHERE i.type_id = t.type_id AND i.status <> 'archived') AS item_count
       FROM catalog_item_types t
      ${activeOnly ? 'WHERE t.is_active = true' : ''}
      ORDER BY t.sort_order, t.name`
  );
  return rows;
}

async function findType(pool, typeId) {
  if (!typeId) return null;
  const { rows } = await pool.query(`SELECT ${TYPE_COLUMNS} FROM catalog_item_types t WHERE t.type_id = $1`, [typeId]);
  return rows[0] || null;
}

/** By key ("course") or name ("Course"), case-insensitive (used by Excel import). */
async function findTypeByKeyOrName(pool, text) {
  const { rows } = await pool.query(
    `SELECT ${TYPE_COLUMNS} FROM catalog_item_types t
      WHERE LOWER(t.type_key) = LOWER($1) OR LOWER(t.name) = LOWER($1) OR LOWER(t.plural) = LOWER($1)
      LIMIT 1`,
    [String(text).trim()]
  );
  return rows[0] || null;
}

async function countTypes(pool) {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM catalog_item_types');
  return rows[0].n;
}

async function keyExists(pool, key) {
  const { rows } = await pool.query('SELECT 1 FROM catalog_item_types WHERE type_key = $1', [key]);
  return rows.length > 0;
}

async function createType(pool, data) {
  const { rows } = await pool.query(
    `INSERT INTO catalog_item_types
       (type_key, name, plural, code_prefix, field_definitions, billing_types, is_active, sort_order, tax_rates)
     VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, true),
             COALESCE($8, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM catalog_item_types)), $9)
     RETURNING type_id`,
    [
      data.type_key,
      data.name,
      data.plural,
      data.code_prefix || null,
      JSON.stringify(data.field_definitions || []),
      jsonOrNull(data.billing_types),
      data.is_active ?? null,
      data.sort_order ?? null,
      jsonOrNull(data.tax_rates),
    ]
  );
  return findType(pool, rows[0].type_id);
}

/** Updates the given keys. billing_types / tax_rates: undefined = keep, null = all allowed. */
async function updateType(pool, typeId, data) {
  const { rows } = await pool.query(
    `UPDATE catalog_item_types SET
       name              = COALESCE($2, name),
       plural            = COALESCE($3, plural),
       code_prefix       = CASE WHEN $4 THEN $5 ELSE code_prefix END,
       field_definitions = COALESCE($6::jsonb, field_definitions),
       billing_types     = CASE WHEN $7 THEN $8::jsonb ELSE billing_types END,
       is_active         = COALESCE($9, is_active),
       tax_rates         = CASE WHEN $10 THEN $11::jsonb ELSE tax_rates END,
       updated_at        = NOW()
     WHERE type_id = $1
     RETURNING type_id`,
    [
      typeId,
      data.name ?? null,
      data.plural ?? null,
      data.code_prefix !== undefined,
      data.code_prefix || null,
      data.field_definitions === undefined ? null : JSON.stringify(data.field_definitions),
      data.billing_types !== undefined,
      data.billing_types === null || data.billing_types === undefined ? null : JSON.stringify(data.billing_types),
      data.is_active ?? null,
      data.tax_rates !== undefined,
      jsonOrNull(data.tax_rates),
    ]
  );
  return rows[0] ? findType(pool, typeId) : null;
}

async function reorderTypes(pool, entries) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const e of entries) {
      await client.query('UPDATE catalog_item_types SET sort_order = $2, updated_at = NOW() WHERE type_id = $1', [e.type_id, e.sort_order]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Products of any status (archived included) still pointing at this type. */
async function countAllItemsOfType(pool, typeId) {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM catalog_items WHERE type_id = $1', [typeId]);
  return rows[0].n;
}

async function deleteType(pool, typeId) {
  const { rowCount } = await pool.query('DELETE FROM catalog_item_types WHERE type_id = $1', [typeId]);
  return rowCount > 0;
}

/** Takes this type's next code number atomically: { code_prefix, name, number }. */
async function takeNextTypeCode(pool, typeId) {
  const { rows } = await pool.query(
    `UPDATE catalog_item_types SET next_code_number = next_code_number + 1
      WHERE type_id = $1
      RETURNING code_prefix, name, next_code_number - 1 AS number`,
    [typeId]
  );
  return rows[0] || null;
}

module.exports = {
  listTypes,
  findType,
  findTypeByKeyOrName,
  countTypes,
  keyExists,
  createType,
  updateType,
  reorderTypes,
  countAllItemsOfType,
  deleteType,
  takeNextTypeCode,
};
