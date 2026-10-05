/**
 * backend/src/modules/tickets/tickets.controller.js
 *
 * HTTP Request Controller for Support Tickets.
 */

const ticketsService = require('./tickets.service');

/**
 * [Client Admin] Create a new support ticket.
 * POST /api/tenant/tickets
 */
async function createClientTicket(req, res, next) {
  try {
    const ticket = await ticketsService.createClientTicket(req.auth, req.body);
    return res.status(201).json({
      success: true,
      message: `Ticket ${ticket.ticket_number} created successfully.`,
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Client Admin] List tickets for authenticated tenant.
 * GET /api/tenant/tickets
 */
async function listClientTickets(req, res, next) {
  try {
    const result = await ticketsService.listClientTickets(req.auth, req.query);
    return res.json({
      success: true,
      data: result.tickets,
      tickets: result.tickets,
      total: result.total,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Client Admin] Get ticket details.
 * GET /api/tenant/tickets/:id
 */
async function getClientTicket(req, res, next) {
  try {
    const ticket = await ticketsService.getClientTicketById(req.auth, req.params.id);
    return res.json({
      success: true,
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Client Admin] List active categories & sub-categories for ticket creation.
 * GET /api/tenant/tickets/categories
 */
async function listClientCategories(req, res, next) {
  try {
    const categories = await ticketsService.listClientCategories();
    return res.json({
      success: true,
      data: categories,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Super Admin] List all platform tickets.
 * GET /api/platform/tickets
 */
async function listPlatformTickets(req, res, next) {
  try {
    const result = await ticketsService.listSuperAdminTickets(req.auth, req.query);
    return res.json({
      success: true,
      data: result.tickets,
      tickets: result.tickets,
      total: result.total,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Super Admin] Get platform ticket details.
 * GET /api/platform/tickets/:id
 */
async function getPlatformTicket(req, res, next) {
  try {
    const ticket = await ticketsService.getSuperAdminTicketById(req.auth, req.params.id);
    return res.json({
      success: true,
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Super Admin] Classify an unclassified ticket ("Needs Review").
 * PATCH /api/platform/tickets/:id/classify
 */
async function classifyTicket(req, res, next) {
  try {
    const ticket = await ticketsService.classifyTicket(req.auth, req.params.id, req.body);
    return res.json({
      success: true,
      message: `Ticket ${ticket.ticket_number} classified successfully.`,
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createClientTicket,
  listClientTickets,
  getClientTicket,
  listClientCategories,
  listPlatformTickets,
  getPlatformTicket,
  classifyTicket,
};
