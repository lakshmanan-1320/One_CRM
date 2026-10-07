/**
 * backend/src/modules/notifications/notifications.controller.js
 *
 * HTTP controller for authenticated user notification actions.
 */

const notificationsService = require('./notifications.service');

async function listNotifications(req, res, next) {
  try {
    const result = await notificationsService.listUserNotifications(req.auth, req.query);
    return res.json({
      success: true,
      data: result.notifications,
      total: result.total,
      unreadCount: result.unreadCount,
    });
  } catch (err) {
    next(err);
  }
}

async function getUnreadCount(req, res, next) {
  try {
    const result = await notificationsService.getUnreadCount(req.auth);
    return res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

async function markRead(req, res, next) {
  try {
    const updated = await notificationsService.markNotificationAsRead(req.auth, req.params.id);
    if (!updated) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found or already read.' },
      });
    }
    return res.json({
      success: true,
      message: 'Notification marked as read.',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

async function markAllRead(req, res, next) {
  try {
    const result = await notificationsService.markAllNotificationsAsRead(req.auth);
    return res.json({
      success: true,
      message: 'All notifications marked as read.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listNotifications,
  getUnreadCount,
  markRead,
  markAllRead,
};
