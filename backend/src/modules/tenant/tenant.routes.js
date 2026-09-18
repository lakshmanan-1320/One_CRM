const express = require('express');
const tenantController = require('./tenant.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { updateProfileSchema, validate } = require('./tenant.validation');

const router = express.Router();

router.use(auth);

router.get('/profile', requirePanel('client_admin'), tenantController.getProfile);
router.patch('/profile', requirePanel('client_admin'), validate(updateProfileSchema), tenantController.updateProfile);
router.get('/features', tenantController.getFeatures);

module.exports = router;
