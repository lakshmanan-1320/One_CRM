/**
 * backend/src/modules/tickets/tickets.routes.js
 *
 * Route definitions for Support Tickets:
 * - tenantTicketsRouter: Client Admin ticket filing & viewing
 * - platformTicketsRouter: Super Admin platform ticket receiving & viewing
 */

const express = require('express');
const ticketsController = require('./tickets.controller');
const { createTicketSchema, classifyTicketSchema, validate } = require('./tickets.validation');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { tenantResolverMiddleware } = require('../../common/middlewares/tenantResolver.middleware');
const { tenantPoolMiddleware } = require('../../common/middlewares/tenantPool.middleware');

// ── 1. Client Admin / Tenant Tickets Router ─────────────────────────────────
const tenantTicketsRouter = express.Router();

tenantTicketsRouter.use(
  tenantResolverMiddleware,
  tenantPoolMiddleware,
  auth,
  requirePanel('client_admin')
);

tenantTicketsRouter.get('/categories', ticketsController.listClientCategories);
tenantTicketsRouter.post('/', validate(createTicketSchema), ticketsController.createClientTicket);
tenantTicketsRouter.get('/', ticketsController.listClientTickets);
tenantTicketsRouter.get('/:id', ticketsController.getClientTicket);

// ── 2. Super Admin / Platform Tickets Router ────────────────────────────────
const platformTicketsRouter = express.Router();

platformTicketsRouter.use(
  auth,
  requirePanel('super_admin')
);

platformTicketsRouter.get('/categories', ticketsController.listClientCategories);
platformTicketsRouter.get('/', ticketsController.listPlatformTickets);
platformTicketsRouter.get('/:id', ticketsController.getPlatformTicket);
platformTicketsRouter.patch('/:id/classify', validate(classifyTicketSchema), ticketsController.classifyTicket);

module.exports = {
  tenantTicketsRouter,
  platformTicketsRouter,
};
