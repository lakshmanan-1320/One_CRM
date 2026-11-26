/**
 * backend/src/modules/tickets/tickets.controller.js
 *
 * HTTP Request Controller for Support Tickets.
 */

const fs = require('fs');
const ticketsService = require('./tickets.service');
const ticketsMaintenance = require('./tickets.maintenance');

function tenantTicketAuth(req) {
  return { ...req.auth, permission: req.permission || req.auth?.permission };
}

/**
 * [Client Admin] Create a new support ticket.
 * POST /api/tenant/tickets
 */
async function createClientTicket(req, res, next) {
  try {
    const ticket = await ticketsService.createClientTicket(tenantTicketAuth(req), req.body);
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
    const result = await ticketsService.listClientTickets(tenantTicketAuth(req), req.query);
    return res.json({
      success: true,
      data: result.tickets,
      tickets: result.tickets,
      total: result.total,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
      stats: result.stats || null,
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
    const ticket = await ticketsService.getClientTicketById(tenantTicketAuth(req), req.params.id);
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
    const categories = await ticketsService.listClientCategories(tenantTicketAuth(req));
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
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
      stats: result.stats || null,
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

/**
 * [Super Admin] Get assignable department members and their live workloads.
 * GET /api/platform/tickets/:id/assignable-members
 */
async function getAssignableMembers(req, res, next) {
  try {
    const members = await ticketsService.getAssignableMembers(req.params.id, req.auth);
    return res.json({
      success: true,
      data: members,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Super Admin] Manually assign or reassign ticket to a department member.
 * PATCH /api/platform/tickets/:id/assign
 */
async function manualAssignTicket(req, res, next) {
  try {
    const ticket = await ticketsService.manualAssignTicket(req.auth, req.params.id, req.body);
    return res.json({
      success: true,
      message: `Ticket ${ticket.ticket_number} assigned to ${ticket.assigned_to_name} successfully.`,
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Super Admin] Retry auto-assignment for an unassigned ticket.
 * POST /api/platform/tickets/:id/auto-assign
 */
async function autoAssignTicket(req, res, next) {
  try {
    // Access check first (department-based), then retry the assignment.
    await ticketsService.getSuperAdminTicketById(req.auth, req.params.id);
    const assignResult = await ticketsService.tryAutoAssignTicket(req.params.id);
    const ticket = await ticketsService.getSuperAdminTicketById(req.auth, req.params.id);

    return res.json({
      success: assignResult.success,
      message: assignResult.success
        ? `Ticket ${ticket.ticket_number} assigned to ${assignResult.assigned_to_name} successfully.`
        : `Could not auto-assign ticket: ${assignResult.reason}.`,
      data: ticket,
      assignment: assignResult,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Download or stream a ticket attachment.
 * GET /api/platform/tickets/attachments/:attachmentId/download
 * GET /api/tenant/tickets/attachments/:attachmentId/download
 */
async function downloadAttachment(req, res, next) {
  try {
    const { attachmentId } = req.params;
    const { attachment, filePath } = await ticketsService.getAttachment(tenantTicketAuth(req), attachmentId);

    const isInline = req.query.inline === 'true' || req.query.view === 'true';
    const disposition = isInline ? 'inline' : 'attachment';

    res.setHeader('Content-Type', attachment.file_type || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${encodeURIComponent(attachment.file_name)}"`
    );

    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
  } catch (err) {
    next(err);
  }
}

/**
 * [Platform] Update ticket status (with resolution notes or transition reason).
 * PATCH /api/platform/tickets/:id/status
 */
async function updatePlatformTicketStatus(req, res, next) {
  try {
    const ticket = await ticketsService.updatePlatformTicketStatus(req.auth, req.params.id, req.body);
    return res.json({
      success: true,
      message: `Ticket status updated to ${ticket.status}.`,
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Client Admin] Close a resolved ticket.
 * POST /api/tenant/tickets/:id/close
 */
async function closeClientTicket(req, res, next) {
  try {
    const ticket = await ticketsService.closeClientTicket(tenantTicketAuth(req), req.params.id);
    return res.json({
      success: true,
      message: 'Ticket closed successfully.',
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Client Admin] Reopen a resolved ticket.
 * POST /api/tenant/tickets/:id/reopen
 */
async function reopenClientTicket(req, res, next) {
  try {
    const ticket = await ticketsService.reopenClientTicket(tenantTicketAuth(req), req.params.id, req.body);
    return res.json({
      success: true,
      message: 'Ticket reopened successfully.',
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Platform] Post a message or internal note to a ticket thread.
 * POST /api/platform/tickets/:id/messages
 */
async function addPlatformTicketMessage(req, res, next) {
  try {
    const ticket = await ticketsService.addPlatformTicketMessage(req.auth, req.params.id, req.body);
    return res.status(201).json({
      success: true,
      message: req.body.is_internal ? 'Internal note added.' : 'Reply sent to client.',
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Client Admin] Post a reply in a ticket thread.
 * POST /api/tenant/tickets/:id/reply
 */
async function addClientTicketReply(req, res, next) {
  try {
    const ticket = await ticketsService.addClientTicketReply(tenantTicketAuth(req), req.params.id, req.body);
    return res.status(201).json({
      success: true,
      message: 'Reply sent successfully.',
      data: ticket,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Super Admin] Trigger auto-close maintenance on demand.
 * POST /api/platform/tickets/maintenance/auto-close
 */
async function triggerAutoCloseMaintenance(req, res, next) {
  try {
    const hours = req.body?.hours !== undefined ? req.body.hours : (req.query?.hours || 72);
    const dryRun = req.body?.dryRun !== undefined ? req.body.dryRun : (req.query?.dryRun === 'true');

    const result = await ticketsMaintenance.autoCloseResolvedTickets({
      hoursThreshold: hours,
      dryRun,
    });

    return res.json({
      success: result.success,
      data: result,
      message: result.message,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Client Admin] Mark support messages on a ticket as read.
 * PATCH /api/tenant/tickets/:id/read
 */
async function markClientTicketRead(req, res, next) {
  try {
    const result = await ticketsService.markClientTicketAsRead(tenantTicketAuth(req), req.params.id);
    return res.json({
      success: true,
      message: 'Messages marked as read.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Platform] Mark client messages on a ticket as read.
 * PATCH /api/platform/tickets/:id/read
 */
async function markPlatformTicketRead(req, res, next) {
  try {
    const result = await ticketsService.markPlatformTicketAsRead(req.auth, req.params.id);
    return res.json({
      success: true,
      message: 'Messages marked as read.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * [Platform] Get real-time duty roster across departments.
 * GET /api/platform/tickets/duty-roster
 */
async function getLiveDutyRoster(req, res, next) {
  try {
    const roster = await ticketsService.getLiveDutyRoster(req.query);
    const onDutyCount = roster.filter((r) => r.is_on_duty).length;
    const offDutyCount = roster.filter((r) => !r.is_on_duty).length;
    return res.json({
      success: true,
      data: roster,
      total: roster.length,
      onDutyCount,
      offDutyCount,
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
  getAssignableMembers,
  manualAssignTicket,
  autoAssignTicket,
  downloadAttachment,
  updatePlatformTicketStatus,
  closeClientTicket,
  reopenClientTicket,
  addPlatformTicketMessage,
  addClientTicketReply,
  markClientTicketRead,
  markPlatformTicketRead,
  triggerAutoCloseMaintenance,
  getLiveDutyRoster,
};

