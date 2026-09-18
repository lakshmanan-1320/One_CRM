const express = require('express');
const dashboardController = require('./dashboard.controller');
const { auth } = require('../../common/middlewares/auth');

const router = express.Router();

router.get('/', auth, dashboardController.getDashboard);

module.exports = router;
