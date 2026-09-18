const express = require('express');
const panelController = require('./panel.controller');
const { auth } = require('../../common/middlewares/auth');

const router = express.Router();

router.get('/me', auth, panelController.getMe);
router.get('/permissions', auth, panelController.getPermissions);

module.exports = router;
