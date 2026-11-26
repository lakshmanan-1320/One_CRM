/**
 * src/modules/sms/sms.controller.js
 *
 * HTTP handlers for both SMS route files:
 *   smsSetup.routes.js (Super Admin) and sms.routes.js (workspace).
 */

const smsService = require('./sms.service');
const { ok, created } = require('../../common/utils/http');

// ── Super Admin setup ────────────────────────────────────────────────────────

async function getOptions(req, res, next) {
  try {
    return ok(res, await smsService.getOptions());
  } catch (err) {
    next(err);
  }
}

async function listTenants(req, res, next) {
  try {
    return ok(res, await smsService.listTenants());
  } catch (err) {
    next(err);
  }
}

async function getTenantSetup(req, res, next) {
  try {
    return ok(res, await smsService.getTenantSetup(req.params.tenantId));
  } catch (err) {
    next(err);
  }
}

async function saveConfig(req, res, next) {
  try {
    return ok(res, await smsService.saveConfig(req.params.tenantId, req.body, req.auth.platformUserId));
  } catch (err) {
    next(err);
  }
}

async function recheckConfig(req, res, next) {
  try {
    return ok(res, await smsService.recheckConfig(req.params.tenantId));
  } catch (err) {
    next(err);
  }
}

async function setPaused(req, res, next) {
  try {
    return ok(res, await smsService.setPaused(req.params.tenantId, req.body.paused));
  } catch (err) {
    next(err);
  }
}

async function removeConfig(req, res, next) {
  try {
    return ok(res, await smsService.removeConfig(req.params.tenantId));
  } catch (err) {
    next(err);
  }
}

async function addTemplate(req, res, next) {
  try {
    const tenantId = req.params.tenantId || req.auth.tenantId;
    return created(res, await smsService.addTemplate(tenantId, req.body));
  } catch (err) {
    next(err);
  }
}

async function updateTemplate(req, res, next) {
  try {
    const tenantId = req.params.tenantId || req.auth.tenantId;
    return ok(res, await smsService.updateTemplate(tenantId, req.params.templateId, req.body));
  } catch (err) {
    next(err);
  }
}

async function removeTemplate(req, res, next) {
  try {
    const tenantId = req.params.tenantId || req.auth.tenantId;
    return ok(res, await smsService.removeTemplate(tenantId, req.params.templateId));
  } catch (err) {
    next(err);
  }
}

async function getTenantSetupForWorkspace(req, res, next) {
  try {
    return ok(res, await smsService.getTenantSetup(req.auth.tenantId));
  } catch (err) {
    next(err);
  }
}

// ── Workspace ────────────────────────────────────────────────────────────────

async function getStatus(req, res, next) {
  try {
    return ok(res, await smsService.getStatus(req.auth.tenantId, { pool: req.tenantPool, auth: req.auth }));
  } catch (err) {
    next(err);
  }
}

async function activate(req, res, next) {
  try {
    return ok(res, await smsService.activate(req.auth.tenantId, req.auth.userId));
  } catch (err) {
    next(err);
  }
}

async function deactivate(req, res, next) {
  try {
    return ok(res, await smsService.deactivate(req.auth.tenantId));
  } catch (err) {
    next(err);
  }
}

async function listSendableTemplates(req, res, next) {
  try {
    return ok(res, await smsService.listSendableTemplates(req.auth.tenantId, req.tenantPool, req.auth.userId, req.query.leadId));
  } catch (err) {
    next(err);
  }
}

async function send(req, res, next) {
  try {
    return created(res, await smsService.send(req.auth.tenantId, req.tenantPool, req.auth.userId, req.body));
  } catch (err) {
    next(err);
  }
}

async function sendBulk(req, res, next) {
  try {
    return ok(res, await smsService.sendBulk(req.auth.tenantId, req.tenantPool, req.auth.userId, req.body));
  } catch (err) {
    next(err);
  }
}

async function sendTest(req, res, next) {
  try {
    return created(res, await smsService.sendTest(req.auth.tenantId, req.tenantPool, req.auth.userId, req.body));
  } catch (err) {
    next(err);
  }
}

async function listMessages(req, res, next) {
  try {
    const result = await smsService.listMessages(req.tenantPool, req.query, {
      recordScope: req.auth?.panel === 'client_admin' ? 'all' : (req.permission?.scope || 'own'),
      scopeUserId: req.auth?.userId,
    });
    return res.json({ success: true, data: result.messages, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getOptions,
  listTenants,
  getTenantSetup,
  saveConfig,
  recheckConfig,
  setPaused,
  removeConfig,
  addTemplate,
  updateTemplate,
  removeTemplate,
  getStatus,
  activate,
  deactivate,
  listSendableTemplates,
  send,
  sendBulk,
  sendTest,
  listMessages,
  getTenantSetupForWorkspace,
};
