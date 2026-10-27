/**
 * backend/src/modules/tenant/branding.service.js
 *
 * Company logo storage, shared by the Super Admin (Create / Edit Client) and a
 * client's own Client Admin (Settings -> Company Profile).
 *
 * Logos are PNG / JPG / WebP / SVG, max 1 MB, sent as base64 like ticket
 * attachments. The real file content is checked (not just the extension), and
 * SVGs carrying scripts or event handlers are rejected because logos are served
 * from our own origin.
 */

const fs = require('fs');
const path = require('path');
const masterDb = require('../../infrastructure/masterDb');
const ApiError = require('../../common/errors/ApiError');

const BRANDING_DIR = path.join(__dirname, '../../../uploads/branding');
const MAX_LOGO_BYTES = 1024 * 1024;

const LOGO_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

function detectImageType(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  const head = buffer.toString('utf8', 0, Math.min(buffer.length, 2048)).trimStart().toLowerCase();
  if ((head.startsWith('<svg') || head.startsWith('<?xml')) && head.includes('<svg')) return 'svg';
  return null;
}

function assertSafeSvg(buffer) {
  const text = buffer.toString('utf8').toLowerCase();
  if (/<script|javascript:|\son[a-z]+\s*=|<foreignobject|<iframe|<embed|<object/.test(text)) {
    throw ApiError.badRequest('This SVG contains scripts or embedded content and cannot be used as a logo.', 'LOGO_UNSAFE_SVG');
  }
}

/**
 * Validates an uploaded logo and returns { buffer, ext }.
 * @param {{ file_name: string, file_type?: string, file_content_base64: string }} upload
 */
function decodeLogo(upload) {
  const fileName = String(upload?.file_name || '');
  const ext = path.extname(fileName).slice(1).toLowerCase();
  if (!LOGO_TYPES[ext]) {
    throw ApiError.badRequest('Logo must be a PNG, JPG, WebP or SVG image.', 'LOGO_INVALID_TYPE');
  }
  const base64 = String(upload.file_content_base64 || '').replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length) throw ApiError.badRequest('The logo file is empty.', 'LOGO_EMPTY');
  if (buffer.length > MAX_LOGO_BYTES) throw ApiError.badRequest('Logo must be 1 MB or smaller.', 'LOGO_TOO_LARGE');

  const detected = detectImageType(buffer);
  const normalisedExt = ext === 'jpeg' ? 'jpg' : ext;
  if (!detected || detected !== normalisedExt) {
    throw ApiError.badRequest('The file content does not match its extension. Please upload a real PNG, JPG, WebP or SVG image.', 'LOGO_CONTENT_MISMATCH');
  }
  if (detected === 'svg') assertSafeSvg(buffer);
  return { buffer, ext: detected };
}

function removeStoredFiles(tenantId) {
  if (!fs.existsSync(BRANDING_DIR)) return;
  for (const ext of ['png', 'jpg', 'webp', 'svg']) {
    const file = path.join(BRANDING_DIR, `${tenantId}.${ext}`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
}

/** Public URL of a tenant's logo (versioned so browsers pick up replacements). */
function logoUrl(tenantId, logoPath, updatedAt) {
  if (!logoPath) return null;
  const version = updatedAt ? new Date(updatedAt).getTime() : Date.now();
  return `/api/branding/${tenantId}/logo?v=${version}`;
}

async function findTenantLogo(tenantId) {
  const res = await masterDb.query('SELECT tenant_id, logo_path, updated_at FROM tenants WHERE tenant_id = $1', [tenantId]);
  return res.rows[0] || null;
}

/** Saves (or replaces) a tenant's logo. Returns { logo_url }. */
async function saveTenantLogo(tenantId, upload) {
  const tenant = await findTenantLogo(tenantId);
  if (!tenant) throw ApiError.notFound('Client not found.', 'TENANT_NOT_FOUND');
  const { buffer, ext } = decodeLogo(upload);

  fs.mkdirSync(BRANDING_DIR, { recursive: true });
  removeStoredFiles(tenantId);
  const relativePath = `uploads/branding/${tenantId}.${ext}`;
  fs.writeFileSync(path.join(BRANDING_DIR, `${tenantId}.${ext}`), buffer);

  const res = await masterDb.query(
    'UPDATE tenants SET logo_path = $2, updated_at = NOW() WHERE tenant_id = $1 RETURNING updated_at',
    [tenantId, relativePath]
  );
  return { logo_url: logoUrl(tenantId, relativePath, res.rows[0].updated_at) };
}

/** Removes a tenant's logo (the app falls back to the company initials). */
async function removeTenantLogo(tenantId) {
  const tenant = await findTenantLogo(tenantId);
  if (!tenant) throw ApiError.notFound('Client not found.', 'TENANT_NOT_FOUND');
  removeStoredFiles(tenantId);
  await masterDb.query('UPDATE tenants SET logo_path = NULL, updated_at = NOW() WHERE tenant_id = $1', [tenantId]);
  return { logo_url: null };
}

/** Resolves the file to serve for GET /api/branding/:tenantId/logo. */
async function resolveLogoFile(tenantId) {
  const tenant = await findTenantLogo(tenantId);
  if (!tenant?.logo_path) return null;
  const absolute = path.resolve(path.join(__dirname, '../../..'), tenant.logo_path);
  if (!absolute.startsWith(BRANDING_DIR) || !fs.existsSync(absolute)) return null;
  const ext = path.extname(absolute).slice(1).toLowerCase();
  return { absolute, contentType: LOGO_TYPES[ext] || 'application/octet-stream' };
}

module.exports = {
  MAX_LOGO_BYTES,
  decodeLogo,
  logoUrl,
  saveTenantLogo,
  removeTenantLogo,
  resolveLogoFile,
};
