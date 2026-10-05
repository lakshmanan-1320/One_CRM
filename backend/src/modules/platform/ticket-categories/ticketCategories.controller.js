/**
 * src/modules/platform/ticket-categories/ticketCategories.controller.js
 *
 * Controller for platform ticket category management endpoints.
 */

const ticketCategoriesService = require('./ticketCategories.service');
const { ok, created } = require('../../../common/utils/http');

async function listCategories(req, res, next) {
  try {
    const departmentId = req.query.departmentId || req.query.department_id || undefined;
    const includeInactive =
      req.query.includeInactive === 'true' || req.query.include_inactive === 'true';
    const parentOnly =
      req.query.parentOnly === 'true' || req.query.parent_only === 'true';
    const search = req.query.search || undefined;

    const categories = await ticketCategoriesService.getAllCategories({
      departmentId,
      includeInactive,
      search,
      parentOnly,
    });

    return ok(res, categories);
  } catch (err) {
    next(err);
  }
}

async function getCategory(req, res, next) {
  try {
    const { id } = req.params;
    const category = await ticketCategoriesService.getCategoryById(id);
    return ok(res, category);
  } catch (err) {
    next(err);
  }
}

async function getParentCategories(req, res, next) {
  try {
    const { departmentId } = req.params;
    const includeInactive =
      req.query.includeInactive === 'true' || req.query.include_inactive === 'true';
    const categories = await ticketCategoriesService.getParentCategories(
      departmentId,
      includeInactive
    );
    return ok(res, categories);
  } catch (err) {
    next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    const category = await ticketCategoriesService.createCategory(req.auth, req.body);
    return created(res, category);
  } catch (err) {
    next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const { id } = req.params;
    const category = await ticketCategoriesService.updateCategory(req.auth, id, req.body);
    return ok(res, category);
  } catch (err) {
    next(err);
  }
}

async function updateCategoryStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { is_active } = req.body;
    const result = await ticketCategoriesService.updateCategoryStatus(
      req.auth,
      id,
      is_active
    );
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    const { id } = req.params;
    const result = await ticketCategoriesService.deleteCategory(req.auth, id);
    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCategories,
  getCategory,
  getParentCategories,
  createCategory,
  updateCategory,
  updateCategoryStatus,
  deleteCategory,
};
