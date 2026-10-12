const crmService = require('./crm.service');
const { visibleOwnerSql } = require('../../common/middlewares/permissions');
const { ok, created } = require('../../common/utils/http');

function listEntities(table, ownerColumn = 'owner_user_id') {
  return async (req, res, next) => {
    try {
      const v = visibleOwnerSql(req, ownerColumn, [], table === 'tasks' ? 1 : 2);
      const data = await crmService.listEntities(req.auth, table, v.clause, v.params);
      return ok(res, data);
    } catch (err) {
      next(err);
    }
  };
}

async function createLead(req, res, next) {
  try {
    const data = await crmService.createLead(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateLead(req, res, next) {
  try {
    const values = [
      req.auth.tenantId,
      req.params.id,
      req.body.name ?? null,
      req.body.email ?? null,
      req.body.phone ?? null,
      req.body.source ?? null,
      req.body.status ?? null,
      req.body.ownerUserId ?? null,
      req.body.customFields ? JSON.stringify(req.body.customFields) : null
    ];
    const v = visibleOwnerSql(req, 'owner_user_id', values, 10);
    const data = await crmService.updateLead(req.auth, req.params.id, req.body, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteLead(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 3);
    const data = await crmService.deleteLead(req.auth, req.params.id, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createContact(req, res, next) {
  try {
    const data = await crmService.createContact(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function createAccount(req, res, next) {
  try {
    const data = await crmService.createAccount(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function createDeal(req, res, next) {
  try {
    const data = await crmService.createDeal(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function createTask(req, res, next) {
  try {
    const data = await crmService.createTask(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateTask(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'assigned_to', [], 10);
    const data = await crmService.updateTask(req.auth, req.params.id, req.body, visibility.clause, visibility.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteTask(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'assigned_to', [], 2);
    const data = await crmService.deleteTask(req.auth, req.params.id, visibility.clause, visibility.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createActivity(req, res, next) {
  try {
    const data = await crmService.createActivity(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function getTeam(req, res, next) {
  try {
    const data = await crmService.getTeam(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listEntities,
  createLead,
  updateLead,
  deleteLead,
  createContact,
  createAccount,
  createDeal,
  createTask,
  updateTask,
  deleteTask,
  createActivity,
  getTeam
};
