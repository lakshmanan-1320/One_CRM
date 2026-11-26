/**
 * backend/src/modules/tickets/tickets.routes.js
 *
 * Route definitions for Support Tickets:
 * - tenantTicketsRouter: Client Admin ticket filing & viewing
 * - platformTicketsRouter: Super Admin platform ticket receiving & viewing
 */

const express = require('express');
const ticketsController = require('./tickets.controller');
const {
  createTicketSchema,
  classifyTicketSchema,
  manualAssignTicketSchema,
  updatePlatformTicketStatusSchema,
  clientReopenTicketSchema,
  addPlatformTicketMessageSchema,
  addClientTicketReplySchema,
  validate,
} = require('./tickets.validation');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { requirePlatformNavigationPermission, requireTenantNavigationPermission } = require('../../common/middlewares/permissions');
const { tenantResolverMiddleware } = require('../../common/middlewares/tenantResolver.middleware');
const { tenantPoolMiddleware } = require('../../common/middlewares/tenantPool.middleware');

// ── 1. Client Admin / Tenant Tickets Router ─────────────────────────────────
const tenantTicketsRouter = express.Router();

tenantTicketsRouter.use(
  tenantResolverMiddleware,
  tenantPoolMiddleware,
  auth
);

tenantTicketsRouter.get('/categories', requireTenantNavigationPermission('support', 'create-ticket', ['view', 'create']), ticketsController.listClientCategories);
tenantTicketsRouter.post('/', requireTenantNavigationPermission('support', 'create-ticket', 'create'), validate(createTicketSchema), ticketsController.createClientTicket);
tenantTicketsRouter.get('/attachments/:attachmentId/download', requireTenantNavigationPermission('support', 'all-tickets', 'view'), ticketsController.downloadAttachment);
tenantTicketsRouter.get('/', requireTenantNavigationPermission('support', 'all-tickets', 'view'), ticketsController.listClientTickets);
tenantTicketsRouter.get('/:id', requireTenantNavigationPermission('support', 'all-tickets', 'view'), ticketsController.getClientTicket);
tenantTicketsRouter.post('/:id/close', requireTenantNavigationPermission('support', 'all-tickets', 'edit'), ticketsController.closeClientTicket);
tenantTicketsRouter.post('/:id/reopen', requireTenantNavigationPermission('support', 'all-tickets', 'edit'), validate(clientReopenTicketSchema), ticketsController.reopenClientTicket);
tenantTicketsRouter.post('/:id/reply', requireTenantNavigationPermission('support', 'all-tickets', 'edit'), validate(addClientTicketReplySchema), ticketsController.addClientTicketReply);
tenantTicketsRouter.patch('/:id/read', requireTenantNavigationPermission('support', 'all-tickets', 'view'), ticketsController.markClientTicketRead);

// ── 2. Super Admin / Platform Tickets Router ────────────────────────────────
const platformTicketsRouter = express.Router();

platformTicketsRouter.use(auth);

// Attachment download / preview
platformTicketsRouter.get(
  '/attachments/:attachmentId/download',
  ticketsController.downloadAttachment
);

// Read-only / listing: requires view permission for ticket_management -> all_tickets (super_admin bypasses)
platformTicketsRouter.get(
  '/categories',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'view'),
  ticketsController.listClientCategories
);
platformTicketsRouter.get(
  '/',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'view'),
  ticketsController.listPlatformTickets
);
platformTicketsRouter.get(
  '/duty-roster',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'view'),
  ticketsController.getLiveDutyRoster
);

// Maintenance trigger: strictly reserved for Super Admin (manual testing / debugging / recovery)
platformTicketsRouter.post(
  '/maintenance/auto-close',
  requirePanel('super_admin'),
  ticketsController.triggerAutoCloseMaintenance
);

platformTicketsRouter.get(
  '/:id',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'view'),
  ticketsController.getPlatformTicket
);

// Ticket status lifecycle update
platformTicketsRouter.patch(
  '/:id/status',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'edit'),
  validate(updatePlatformTicketStatusSchema),
  ticketsController.updatePlatformTicketStatus
);

// Ticket conversation thread (public reply or internal staff note)
platformTicketsRouter.post(
  '/:id/messages',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'edit'),
  validate(addPlatformTicketMessageSchema),
  ticketsController.addPlatformTicketMessage
);

platformTicketsRouter.patch(
  '/:id/read',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'view'),
  ticketsController.markPlatformTicketRead
);

// Administrative ticket actions use the same per-user action grants as the UI.
platformTicketsRouter.patch(
  '/:id/classify',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'edit'),
  validate(classifyTicketSchema),
  ticketsController.classifyTicket
);
platformTicketsRouter.get(
  '/:id/assignable-members',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'edit'),
  ticketsController.getAssignableMembers
);
platformTicketsRouter.patch(
  '/:id/assign',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'edit'),
  validate(manualAssignTicketSchema),
  ticketsController.manualAssignTicket
);
platformTicketsRouter.post(
  '/:id/auto-assign',
  requirePlatformNavigationPermission('ticket_management', 'all_tickets', 'edit'),
  ticketsController.autoAssignTicket
);

module.exports = {
  tenantTicketsRouter,
  platformTicketsRouter,
};
