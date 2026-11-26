const express = require('express');
const { auth } = require('../../common/middlewares/auth');
const { requireTenantNavigationPermission, visibleOwnerSql } = require('../../common/middlewares/permissions');
const { ok, created } = require('../../common/utils/http');
const repository = require('./documents.repository');

const router = express.Router();
router.use(auth);
const readAccess = requireTenantNavigationPermission('documents', ['all-documents', 'document-builder'], 'view');
const createAccess = requireTenantNavigationPermission('documents', 'document-builder', 'create');
const uploadAccess = requireTenantNavigationPermission('documents', 'all-documents', 'create');
const editAccess = requireTenantNavigationPermission('documents', 'document-builder', 'edit');
const deleteAccess = requireTenantNavigationPermission('documents', 'all-documents', 'delete');
const documentVisibility = (req, startIndex = 1) => visibleOwnerSql(req, 'd.created_by', [], startIndex);
const validId = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
function readPayload(req, res) {
  const { title, templateKey, headerHtml, bodyHtml, footerHtml, style } = req.body || {};
  if (!String(title || '').trim() || String(title).trim().length > 240) {
    res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_TITLE', message: 'Enter a document title up to 240 characters.' } });
    return null;
  }
  const pages = Array.isArray(req.body?.pages)
    ? req.body.pages
    : Array.isArray(req.body?.pages_html) ? req.body.pages_html : [bodyHtml || ''];
  if (!pages.length || pages.length > 100 || pages.some((page) => typeof page !== 'string')) {
    res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_PAGES', message: 'A document needs between 1 and 100 text pages.' } });
    return null;
  }
  for (const value of [headerHtml, ...pages, footerHtml]) {
    if (String(value || '').length > 500000) {
      res.status(413).json({ success: false, error: { code: 'DOCUMENT_TOO_LARGE', message: 'Document content is too large.' } });
      return null;
    }
  }
  if (pages.reduce((total, page) => total + page.length, 0) > 2_500_000) {
    res.status(413).json({ success: false, error: { code: 'DOCUMENT_TOO_LARGE', message: 'Document content is too large.' } });
    return null;
  }
  const colors = ['primaryColor', 'textColor', 'mutedColor'];
  const safeStyle = Object.fromEntries(colors.filter((key) => /^#[0-9a-f]{6}$/i.test(style?.[key] || '')).map((key) => [key, style[key]]));
  const category = req.body?.category || 'Other';
  const signatureStatus = req.body?.signatureStatus || req.body?.signature_status || 'not_required';
  const expiryDate = req.body?.expiryDate || req.body?.expiry_date || null;
  const reminderDays = Number(req.body?.reminderDays ?? req.body?.reminder_days ?? 30);
  if (!['Contracts', 'Proposals', 'Invoices', 'Other'].includes(category)
    || !['not_required', 'draft', 'sent', 'signed', 'declined'].includes(signatureStatus)
    || !Number.isInteger(reminderDays) || reminderDays < 0 || reminderDays > 365
    || (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate))) {
    res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_METADATA', message: 'Choose valid category, signing status, expiry date, and reminder period.' } });
    return null;
  }
  return {
    title: String(title).trim(), templateKey: String(templateKey || 'professional').slice(0, 80),
    headerHtml: String(headerHtml || ''), bodyHtml: pages[0] || '', pages, footerHtml: String(footerHtml || ''), style: safeStyle,
    category, signatureStatus, expiryDate, reminderDays,
  };
}

router.get('/', readAccess, async (req, res, next) => {
  try { return ok(res, await repository.list(req.auth, documentVisibility(req))); } catch (error) { return next(error); }
});
router.get('/:id', readAccess, async (req, res, next) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_ID', message: 'Invalid document id.' } });
  try {
    const document = await repository.get(req.auth, req.params.id, documentVisibility(req, 2));
    if (!document) return res.status(404).json({ success: false, error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found.' } });
    return ok(res, document);
  } catch (error) { return next(error); }
});
router.post('/', createAccess, async (req, res, next) => {
  const data = readPayload(req, res);
  if (!data) return undefined;
  try { return created(res, await repository.create(req.auth, data)); } catch (error) { return next(error); }
});
router.post('/upload', uploadAccess, async (req, res, next) => {
  const { fileName, mimeType, fileData } = req.body || {};
  const supportedTypes = new Set(['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'application/rtf']);
  if (typeof fileData !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(fileData)) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_FILE', message: 'Choose a valid document file.' } });
  }
  const size = Buffer.byteLength(fileData, 'base64');
  if (!size || size > 8 * 1024 * 1024) {
    return res.status(413).json({ success: false, error: { code: 'DOCUMENT_FILE_TOO_LARGE', message: 'Files must be smaller than 8 MB.' } });
  }
  const filename = String(fileName || '').replace(/[\\/\x00-\x1F]/g, '').trim().slice(0, 240);
  const extension = filename.split('.').pop()?.toLowerCase();
  if (!filename || !['pdf', 'doc', 'docx', 'txt', 'rtf'].includes(extension)) {
    return res.status(400).json({ success: false, error: { code: 'UNSUPPORTED_DOCUMENT_FILE', message: 'Choose a PDF, Word, RTF, or text document.' } });
  }
  const mimeByExtension = {
    pdf: 'application/pdf', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    txt: 'text/plain', rtf: 'application/rtf',
  };
  const normalizedMime = supportedTypes.has(mimeType) ? mimeType : mimeByExtension[extension];
  const category = req.body?.category || 'Other';
  const signatureStatus = req.body?.signatureStatus || 'not_required';
  const expiryDate = req.body?.expiryDate || null;
  const reminderDays = Number(req.body?.reminderDays ?? 30);
  if (!['Contracts', 'Proposals', 'Invoices', 'Other'].includes(category)
    || !['not_required', 'draft', 'sent', 'signed', 'declined'].includes(signatureStatus)
    || !Number.isInteger(reminderDays) || reminderDays < 0 || reminderDays > 365
    || (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate))) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_METADATA', message: 'Choose valid category, signing status, expiry date, and reminder period.' } });
  }
  try {
    const saved = await repository.createUpload(req.auth, {
      title: filename.replace(/\.[^.]+$/, '') || filename,
      filename,
      mimeType: normalizedMime,
      fileData,
      category, signatureStatus, expiryDate, reminderDays,
    });
    return created(res, saved);
  } catch (error) { return next(error); }
});
router.get('/:id/file', readAccess, async (req, res, next) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_ID', message: 'Invalid document id.' } });
  try {
    const file = await repository.getFile(req.auth, req.params.id, documentVisibility(req, 2));
    if (!file) return res.status(404).json({ success: false, error: { code: 'DOCUMENT_FILE_NOT_FOUND', message: 'Uploaded file not found.' } });
    const safeName = String(file.original_filename || 'document').replace(/["\\\r\n]/g, '_');
    const disposition = req.query.inline === 'true' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.original_filename || 'document')}`);
    return res.send(file.file_data);
  } catch (error) { return next(error); }
});
router.put('/:id', editAccess, async (req, res, next) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_ID', message: 'Invalid document id.' } });
  const data = readPayload(req, res);
  if (!data) return undefined;
  try {
    const document = await repository.update(req.auth, req.params.id, data, documentVisibility(req, 13));
    if (!document) return res.status(404).json({ success: false, error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found.' } });
    return ok(res, document);
  } catch (error) { return next(error); }
});
router.patch('/:id/metadata', editAccess, async (req, res, next) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_ID', message: 'Invalid document id.' } });
  const { category, signatureStatus, expiryDate, reminderDays } = req.body || {};
  const categories = new Set(['Contracts', 'Proposals', 'Invoices', 'Other']);
  const statuses = new Set(['not_required', 'draft', 'sent', 'signed', 'declined']);
  const days = Number(reminderDays);
  if (!categories.has(category) || !statuses.has(signatureStatus) || !Number.isInteger(days) || days < 0 || days > 365 || (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate))) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_METADATA', message: 'Choose a valid category, signing status, expiry date, and reminder period (0–365 days).' } });
  }
  try {
    const document = await repository.updateMetadata(req.auth, req.params.id, { category, signatureStatus, expiryDate, reminderDays: days }, documentVisibility(req, 6));
    if (!document) return res.status(404).json({ success: false, error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found.' } });
    return ok(res, document);
  } catch (error) { return next(error); }
});
router.post('/:id/signature', editAccess, async (req, res, next) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_ID', message: 'Invalid document id.' } });
  const { signatureData, signerName, confirm } = req.body || {};
  const match = typeof signatureData === 'string' && signatureData.match(/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/);
  const image = match ? Buffer.from(match[1], 'base64') : null;
  const validPng = image?.length >= 24 && image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const name = String(signerName || '').trim();
  if (!confirm || !validPng || image.length > 512 * 1024 || !name || name.length > 160) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_SIGNATURE', message: 'Draw a signature, enter your name, and confirm your intent to sign.' } });
  }
  try {
    const document = await repository.saveSignature(req.auth, req.params.id, { signatureData, signerName: name }, documentVisibility(req, 4));
    if (!document) return res.status(404).json({ success: false, error: { code: 'DOCUMENT_NOT_FOUND', message: 'Only CRM-built documents can be signed here.' } });
    return ok(res, document);
  } catch (error) { return next(error); }
});
router.delete('/:id', deleteAccess, async (req, res, next) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, error: { code: 'INVALID_DOCUMENT_ID', message: 'Invalid document id.' } });
  try {
    if (!await repository.remove(req.auth, req.params.id, documentVisibility(req, 2))) return res.status(404).json({ success: false, error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found.' } });
    return ok(res, { deleted: true });
  } catch (error) { return next(error); }
});

module.exports = router;
