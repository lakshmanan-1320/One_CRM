/**
 * src/modules/platform/departments/departments.controller.js
 *
 * Controller for platform department management endpoints.
 */

const departmentsService = require('./departments.service');
const { ok, created } = require('../../../common/utils/http');

async function listDepartments(req, res, next) {
  try {
    const includeInactive =
      req.query.includeInactive === 'true' || req.query.include_inactive === 'true';
    const isPaginated = req.query.page !== undefined || req.query.limit !== undefined || req.query.search !== undefined;

    const options = isPaginated
      ? {
          includeInactive,
          page: req.query.page,
          limit: req.query.limit,
          search: req.query.search,
          status: req.query.status,
        }
      : includeInactive;

    const result = await departmentsService.getAllDepartments(options);

    if (isPaginated && result.pagination) {
      return res.json({
        success: true,
        data: result.departments,
        pagination: result.pagination,
        stats: result.stats,
      });
    }

    return ok(res, result);
  } catch (err) {
    next(err);
  }
}

async function getDepartment(req, res, next) {
  try {
    const { departmentId } = req.params;
    const department = await departmentsService.getDepartmentById(departmentId);
    return ok(res, department);
  } catch (err) {
    next(err);
  }
}

async function createDepartment(req, res, next) {
  try {
    const department = await departmentsService.createDepartment(req.auth, req.body);
    return created(res, department);
  } catch (err) {
    next(err);
  }
}

async function updateDepartment(req, res, next) {
  try {
    const { departmentId } = req.params;
    const department = await departmentsService.updateDepartment(req.auth, departmentId, req.body);
    return ok(res, department);
  } catch (err) {
    next(err);
  }
}

async function updateDepartmentStatus(req, res, next) {
  try {
    const { departmentId } = req.params;
    const { is_active } = req.body;
    const department = await departmentsService.updateDepartmentStatus(
      req.auth,
      departmentId,
      is_active
    );
    return ok(res, department);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listDepartments,
  getDepartment,
  createDepartment,
  updateDepartment,
  updateDepartmentStatus,
};
