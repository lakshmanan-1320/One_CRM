/**
 * backend/src/modules/notifications/notifications.routes.js
 *
 * Route definitions for user notifications.
 * Works seamlessly for both Platform Users and Tenant Users.
 */

const express = require('express');
const { auth } = require('../../common/middlewares/auth');
const notificationsController = require('./notifications.controller');

const router = express.Router();

// All notification endpoints require valid authentication
router.use(auth);

router.get('/unread-count', notificationsController.getUnreadCount);
router.patch('/read-all', notificationsController.markAllRead);
router.patch('/:id/read', notificationsController.markRead);
router.get('/', notificationsController.listNotifications);

module.exports = {
  router,
};
