const crmService = require('./crm.service');
const { visibleOwnerSql } = require('../../common/middlewares/permissions');
const { ok, created } = require('../../common/utils/http');

function listEntities(table, ownerColumn = 'owner_user_id') {
  return async (req, res, next) => {
    try {
      const v = visibleOwnerSql(req, ownerColumn, [], 1);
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
    const v = visibleOwnerSql(req, 'owner_user_id', [], 10);
    const data = await crmService.updateLead(req.auth, req.params.id, req.body, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listLeadTypes(req, res, next) {
  try {
    const data = await crmService.listLeadTypes(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getLeadTimeline(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'l.owner_user_id', [], 2);
    return ok(res, await crmService.getLeadTimeline(req.auth, req.params.id, visibility));
  } catch (err) {
    next(err);
  }
}

async function listCallOptions(req, res, next) {
  try {
    const contacts = visibleOwnerSql(req, 'contact.owner_user_id', [], 1);
    const leads = visibleOwnerSql(req, 'lead.owner_user_id', [], 1);
    const data = await crmService.listCallOptions(req.auth, contacts, leads);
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
    const visibility = visibleOwnerSql(req, 'assigned_to', [], 11);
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

async function setTaskActive(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'assigned_to', [], 3);
    const data = await crmService.setTaskActive(req.auth, req.params.id, req.body.isActive, visibility.clause, visibility.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listTaskCategories(req, res, next) {
  try {
    return ok(res, await crmService.listTaskCategories(req.auth));
  } catch (err) {
    next(err);
  }
}

async function createTaskCategory(req, res, next) {
  try {
    return created(res, await crmService.createTaskCategory(req.auth, req.body));
  } catch (err) {
    next(err);
  }
}

async function updateTaskCategory(req, res, next) {
  try {
    return ok(res, await crmService.updateTaskCategory(req.auth, req.params.id, req.body));
  } catch (err) {
    next(err);
  }
}

async function deleteTaskCategory(req, res, next) {
  try {
    return ok(res, await crmService.deleteTaskCategory(req.auth, req.params.id));
  } catch (err) {
    next(err);
  }
}

async function createCall(req, res, next) {
  try {
    const data = await crmService.createCall(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateCall(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'created_by_user_id', [], 17);
    const data = await crmService.updateCall(req.auth, req.params.id, req.body, visibility.clause, visibility.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function setCallActive(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'created_by_user_id', [], 2);
    const data = await crmService.setCallActive(req.auth, req.params.id, req.body.isActive, visibility.clause, visibility.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteCall(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'created_by_user_id', [], 2);
    const data = await crmService.deleteCall(req.auth, req.params.id, visibility.clause, visibility.params);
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

async function listFollowUps(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'f.owner_user_id', [], 1);
    return ok(res, await crmService.listFollowUps(req.auth, visibility));
  } catch (err) { next(err); }
}

async function listNotes(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'n.owner_user_id', [], 1);
    return ok(res, await crmService.listNotes(req.auth, visibility));
  } catch (err) { next(err); }
}

async function listNoteOptions(req, res, next) {
  try {
    const contacts = visibleOwnerSql(req, 'contact.owner_user_id', [], 1);
    const leads = visibleOwnerSql(req, 'lead.owner_user_id', [], 1);
    return ok(res, await crmService.listNoteOptions(req.auth, contacts, leads));
  } catch (err) { next(err); }
}

async function createNote(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, `${req.body.entityType}.owner_user_id`, [], 2);
    return created(res, await crmService.createNote(req.auth, req.body, visibility));
  }
  catch (err) { next(err); }
}

async function updateNote(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'note.owner_user_id', [], 6);
    const entityVisibility = visibleOwnerSql(req, `${req.body.entityType}.owner_user_id`, [], 2);
    return ok(res, await crmService.updateNote(req.auth, req.params.id, req.body, visibility, entityVisibility));
  } catch (err) { next(err); }
}

async function setNoteActive(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'note.owner_user_id', [], 2);
    return ok(res, await crmService.setNoteActive(req.auth, req.params.id, req.body.isActive, visibility));
  } catch (err) { next(err); }
}

async function createFollowUp(req, res, next) {
  try { return created(res, await crmService.createFollowUp(req.auth, req.body)); }
  catch (err) { next(err); }
}

async function updateFollowUp(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'f.owner_user_id', [], 8);
    return ok(res, await crmService.updateFollowUp(req.auth, req.params.id, req.body, visibility));
  } catch (err) { next(err); }
}

async function deleteFollowUp(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'f.owner_user_id', [], 2);
    return ok(res, await crmService.deleteFollowUp(req.auth, req.params.id, visibility));
  } catch (err) { next(err); }
}

async function setFollowUpActive(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'f.owner_user_id', [], 3);
    return ok(res, await crmService.setFollowUpActive(req.auth, req.params.id, req.body.isActive, visibility));
  } catch (err) { next(err); }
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
  listLeadTypes,
  getLeadTimeline,
  listCallOptions,
  createLead,
  updateLead,
  deleteLead,
  createContact,
  createAccount,
  createDeal,
  createTask,
  updateTask,
  deleteTask,
  setTaskActive,
  listTaskCategories,
  createTaskCategory,
  updateTaskCategory,
  deleteTaskCategory,
  createCall,
  updateCall,
  setCallActive,
  deleteCall,
  createActivity,
  listFollowUps,
  listNotes,
  listNoteOptions,
  createNote,
  updateNote,
  setNoteActive,
  createFollowUp,
  updateFollowUp,
  deleteFollowUp,
  setFollowUpActive,
  getTeam
};
