const usersService = require('./users.service');
const { ok, created } = require('../../common/utils/http');

async function listUsers(req, res, next) {
  try {
    const data = await usersService.listUsers(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listRoles(req, res, next) {
  try {
    const data = await usersService.listRoles(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createRole(req, res, next) {
  try {
    const data = await usersService.createRole(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function createUser(req, res, next) {
  try {
    const data = await usersService.createUser(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const data = await usersService.updateStatus(req.auth, req.params.id, req.body.status);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listUsers,
  listRoles,
  createRole,
  createUser,
  updateStatus
};
