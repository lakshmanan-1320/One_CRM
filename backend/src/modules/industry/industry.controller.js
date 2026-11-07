const industryService = require('./industry.service');
const { ok, created } = require('../../common/utils/http');

async function getCourses(req, res, next) {
  try {
    const data = await industryService.getCourses(req.tenantPool, req.tenantId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createCourse(req, res, next) {
  try {
    const data = await industryService.createCourse(req.tenantPool, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function getApplications(req, res, next) {
  try {
    const data = await industryService.getApplications(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getCustomers(req, res, next) {
  try {
    const data = await industryService.getCustomers(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getKyc(req, res, next) {
  try {
    const data = await industryService.getKyc(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getLoans(req, res, next) {
  try {
    const data = await industryService.getLoans(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getVisits(req, res, next) {
  try {
    const data = await industryService.getVisits(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createVisit(req, res, next) {
  try {
    const data = await industryService.createVisit(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function getOrders(req, res, next) {
  try {
    const data = await industryService.getOrders(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getTargets(req, res, next) {
  try {
    const data = await industryService.getTargets(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCourses,
  createCourse,
  getApplications,
  getCustomers,
  getKyc,
  getLoans,
  getVisits,
  createVisit,
  getOrders,
  getTargets
};
