/**
 * backend/src/modules/catalog/catalogDefaults.routes.js
 *
 * Super Admin: industry catalogue defaults. Mounted under
 * /api/platform/catalog-defaults (after the platform auth middleware).
 */

const express = require('express');
const controller = require('./catalogDefaults.controller');
const { requirePanel } = require('../../common/middlewares/auth');
const {
  industryTemplateSchema,
  updateIndustryTemplateSchema,
  validate,
} = require('./catalog.validation');

const router = express.Router();

router.use(requirePanel('super_admin'));

router.get('/', controller.getOverview);
router.post('/', validate(industryTemplateSchema), controller.createTemplate);
router.put('/:industryKey', validate(updateIndustryTemplateSchema), controller.updateTemplate);

module.exports = router;
