/**
 * backend/src/modules/tenant/branding.routes.js
 *
 * Public company-logo endpoint: GET /api/branding/:tenantId/logo
 * Logos are not secret (they appear on every page of the client's app and,
 * later, on their login page), so no authentication is required.
 */

const fs = require('fs');
const express = require('express');
const brandingService = require('./branding.service');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/:tenantId/logo', async (req, res, next) => {
  try {
    const { tenantId } = req.params;
    if (!UUID_RE.test(tenantId)) return res.status(404).end();
    const file = await brandingService.resolveLogoFile(tenantId);
    if (!file) return res.status(404).end();

    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // The frontend runs on another origin; allow it to load the image.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    // Never let a logo (e.g. SVG) run scripts, even if opened directly.
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
    fs.createReadStream(file.absolute).pipe(res);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
