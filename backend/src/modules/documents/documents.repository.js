const SAFE_TAGS = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'div', 'span', 'hr']);

function sanitizeHtml(value) {
  return String(value || '')
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*\/?>/gi, '')
    .replace(/<!--([\s\S]*?)-->/g, '')
    .replace(/<\/?([a-z][a-z0-9-]*)\b([^>]*)>/gi, (tag, name, attributes) => {
      const safeName = name.toLowerCase();
      if (!SAFE_TAGS.has(safeName)) return '';
      if (tag.startsWith('</')) return `</${safeName}>`;
      const align = String(attributes || '').match(/\bstyle\s*=\s*["'][^"']*text-align\s*:\s*(left|center|right|justify)[^"']*["']/i)?.[1];
      const style = align ? ` style="text-align:${align.toLowerCase()}"` : '';
      return `<${safeName}${style}${['br', 'hr'].includes(safeName) ? ' />' : '>'}`;
    });
}

async function list(auth, visibility = { clause: 'TRUE', params: [] }) {
  const { rows } = await auth.tenantPool.query(
    `SELECT d.document_id AS id, d.title, d.template_key, d.style,
            d.source_type, d.original_filename, d.mime_type,
            (d.source_type = 'uploaded' AND COALESCE(d.body_html, '') <> '') AS has_editable_content,
            d.category, d.signature_status, d.expiry_date, d.reminder_days,
            d.signature_data IS NOT NULL AS has_signature, d.signed_by_name, d.signed_at,
            d.created_at, d.updated_at,
            COALESCE(d.created_by_name, u.user_name) AS created_by_name,
            COALESCE(d.created_by_role, r.role_name, r.role_code) AS created_by_role
       FROM document_builder_records d
       LEFT JOIN users u ON u.user_id = d.created_by
       LEFT JOIN roles r ON r.role_id = u.role_id
      WHERE ${visibility.clause}
      ORDER BY d.updated_at DESC`, visibility.params
  );
  return rows;
}

async function get(auth, id, visibility = { clause: 'TRUE', params: [] }) {
  const { rows } = await auth.tenantPool.query(
    `SELECT document_id AS id, title, template_key, header_html, body_html,
            pages_html, footer_html, style, source_type, original_filename, mime_type, category, signature_status,
            expiry_date, reminder_days, signature_data, signed_by_name, signed_at,
            created_at, updated_at
       FROM document_builder_records d WHERE d.document_id = $1 AND (${visibility.clause})`, [id, ...visibility.params]
  );
  return rows[0] || null;
}

async function create(auth, data) {
  const { rows } = await auth.tenantPool.query(
    `INSERT INTO document_builder_records
       (title, template_key, header_html, body_html, pages_html, footer_html, style, created_by, created_by_name, created_by_role, category, signature_status, expiry_date, reminder_days)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)
     RETURNING document_id AS id, title, template_key, header_html, body_html,
               pages_html, footer_html, style, created_at, updated_at`,
    [data.title, data.templateKey, sanitizeHtml(data.headerHtml), sanitizeHtml(data.bodyHtml), JSON.stringify(data.pages.map(sanitizeHtml)), sanitizeHtml(data.footerHtml), JSON.stringify(data.style), auth.userId, auth.user?.user_name || null, auth.user?.role_name || auth.roleCode || null, data.category, data.signatureStatus, data.expiryDate, data.reminderDays]
  );
  return rows[0];
}

async function update(auth, id, data, visibility = { clause: 'TRUE', params: [] }) {
  const { rows } = await auth.tenantPool.query(
    `UPDATE document_builder_records AS d
        SET title = $2, template_key = $3, header_html = $4, body_html = $5,
            pages_html = $6::jsonb, footer_html = $7, style = $8::jsonb,
            category = $9,
            signature_status = CASE WHEN signature_data IS NOT NULL THEN 'draft' ELSE $10 END,
            expiry_date = $11, reminder_days = $12,
            signature_data = NULL, signed_by_name = NULL, signed_at = NULL
      WHERE document_id = $1 AND (${visibility.clause})
      RETURNING document_id AS id, title, template_key, header_html, body_html,
                pages_html, footer_html, style, created_at, updated_at`,
    [id, data.title, data.templateKey, sanitizeHtml(data.headerHtml), sanitizeHtml(data.bodyHtml), JSON.stringify(data.pages.map(sanitizeHtml)), sanitizeHtml(data.footerHtml), JSON.stringify(data.style), data.category, data.signatureStatus, data.expiryDate, data.reminderDays, ...visibility.params]
  );
  return rows[0] || null;
}

async function updateMetadata(auth, id, data, visibility = { clause: 'TRUE', params: [] }) {
  const { rows } = await auth.tenantPool.query(
    `UPDATE document_builder_records AS d
        SET category = $2, signature_status = $3, expiry_date = $4, reminder_days = $5,
            signature_data = CASE WHEN $3 = 'signed' THEN signature_data ELSE NULL END,
            signed_by_name = CASE WHEN $3 = 'signed' THEN signed_by_name ELSE NULL END,
            signed_at = CASE WHEN $3 = 'signed' THEN signed_at ELSE NULL END
      WHERE document_id = $1 AND (${visibility.clause})
      RETURNING document_id AS id, category, signature_status, expiry_date, reminder_days`,
    [id, data.category, data.signatureStatus, data.expiryDate || null, data.reminderDays, ...visibility.params]
  );
  return rows[0] || null;
}

async function saveSignature(auth, id, { signatureData, signerName }, visibility = { clause: 'TRUE', params: [] }) {
  const { rows } = await auth.tenantPool.query(
    `UPDATE document_builder_records AS d
        SET signature_data = $2, signed_by_name = $3, signed_at = NOW(), signature_status = 'signed'
      WHERE document_id = $1 AND (${visibility.clause}) AND (source_type = 'builder' OR COALESCE(body_html, '') <> '')
      RETURNING document_id AS id, title, signature_status, signed_by_name, signed_at`,
    [id, signatureData, signerName, ...visibility.params]
  );
  return rows[0] || null;
}

async function remove(auth, id, visibility = { clause: 'TRUE', params: [] }) {
  const result = await auth.tenantPool.query(`DELETE FROM document_builder_records d WHERE d.document_id = $1 AND (${visibility.clause})`, [id, ...visibility.params]);
  return result.rowCount > 0;
}

async function createUpload(auth, { title, filename, mimeType, fileData, category, signatureStatus, expiryDate, reminderDays }) {
  const { rows } = await auth.tenantPool.query(
    `INSERT INTO document_builder_records
       (title, template_key, source_type, original_filename, mime_type, file_data, created_by, created_by_name, created_by_role, category, signature_status, expiry_date, reminder_days)
     VALUES ($1, 'uploaded-file', 'uploaded', $2, $3, decode($4, 'base64'), $5, $6, $7, $8, $9, $10, $11)
     RETURNING document_id AS id, title, template_key, source_type, original_filename,
               mime_type, created_at, updated_at`,
    [title, filename, mimeType, fileData, auth.userId, auth.user?.user_name || null, auth.user?.role_name || auth.roleCode || null, category, signatureStatus, expiryDate, reminderDays]
  );
  return rows[0];
}

async function getFile(auth, id, visibility = { clause: 'TRUE', params: [] }) {
  const { rows } = await auth.tenantPool.query(
    `SELECT original_filename, mime_type, file_data
       FROM document_builder_records d
      WHERE document_id = $1 AND (${visibility.clause}) AND source_type = 'uploaded'`, [id, ...visibility.params]
  );
  return rows[0] || null;
}

module.exports = { list, get, create, update, updateMetadata, saveSignature, remove, createUpload, getFile };
