/**
 * src/modules/platform/ticket-categories/ticketCategories.routes.js
 *
 * Express routes for platform ticket categories and sub-categories.
 */

const express = require('express');
const ticketCategoriesController = require('./ticketCategories.controller');
const {
  createCategorySchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
  validate,
} = require('./ticketCategories.validation');

const router = express.Router();

router.get('/', ticketCategoriesController.listCategories);
router.get('/parents/:departmentId', ticketCategoriesController.getParentCategories);
router.get('/:id', ticketCategoriesController.getCategory);

router.post(
  '/',
  validate(createCategorySchema),
  ticketCategoriesController.createCategory
);

router.put(
  '/:id',
  validate(updateCategorySchema),
  ticketCategoriesController.updateCategory
);

router.patch(
  '/:id/status',
  validate(updateCategoryStatusSchema),
  ticketCategoriesController.updateCategoryStatus
);

router.delete('/:id', ticketCategoriesController.deleteCategory);

module.exports = router;
