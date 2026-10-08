/**
 * src/modules/platform/ticket-categories/ticketCategories.routes.js
 *
 * Express routes for platform ticket categories and sub-categories.
 */

const express = require('express');
const { requirePlatformNavigationPermission } = require('../../../common/middlewares/permissions');
const ticketCategoriesController = require('./ticketCategories.controller');
const {
  createCategorySchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
  validate,
} = require('./ticketCategories.validation');

const router = express.Router();

router.get('/', requirePlatformNavigationPermission('ticket_management', 'ticket_categories', 'view'), ticketCategoriesController.listCategories);
router.get('/parents/:departmentId', requirePlatformNavigationPermission('ticket_management', 'ticket_categories', 'view'), ticketCategoriesController.getParentCategories);
router.get('/:id', requirePlatformNavigationPermission('ticket_management', 'ticket_categories', 'view'), ticketCategoriesController.getCategory);

router.post(
  '/',
  requirePlatformNavigationPermission('ticket_management', 'ticket_categories', 'create'),
  validate(createCategorySchema),
  ticketCategoriesController.createCategory
);

router.put(
  '/:id',
  requirePlatformNavigationPermission('ticket_management', 'ticket_categories', 'edit'),
  validate(updateCategorySchema),
  ticketCategoriesController.updateCategory
);

router.patch(
  '/:id/status',
  requirePlatformNavigationPermission('ticket_management', 'ticket_categories', 'edit'),
  validate(updateCategoryStatusSchema),
  ticketCategoriesController.updateCategoryStatus
);

router.delete('/:id', requirePlatformNavigationPermission('ticket_management', 'ticket_categories', 'delete'), ticketCategoriesController.deleteCategory);

module.exports = router;
