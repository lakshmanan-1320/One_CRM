/**
 * backend/src/modules/tickets/tickets.service.js
 *
 * Core Business Logic Service for Support Tickets (Master DB).
 */

const fs = require('fs');
const path = require('path');
const masterDb = require('../../infrastructure/masterDb');
const ApiError = require('../../common/errors/ApiError');
const ticketsRepository = require('./tickets.repository');

const UPLOADS_DIR = path.join(__dirname, '../../../uploads/tickets');

// Ensure upload directory exists
function ensureUploadDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

/**
 * Creates a support ticket submitted by a Client Admin.
 *
 * Derives internally:
 * - tenant_id (from auth token)
 * - requester info snapshot
 * - department_id (from category/sub-category binding)
 * - priority (from sub-category / category default)
 * - ticket_number (from sequence)
 * - status ('OPEN')
 * - assigned_to (NULL - Phase 5)
 */
async function createClientTicket(auth, payload) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  // Requester identity snapshot
  const requesterTenantUserId = auth.userId || null;
  const requesterName = auth.user?.user_name || 'Client Admin';
  const requesterEmail = auth.user?.email || 'admin@client.internal';

  const isOther = Boolean(payload.is_other) || !payload.category_id;

  let departmentId = null;
  let categoryId = null;
  let subCategoryId = null;
  let derivedPriority = null;
  let needsTriage = false;
  let category = null;
  let subCategory = null;

  if (isOther) {
    // Other / Not Listed issue: unclassified state
    departmentId = null;
    categoryId = null;
    subCategoryId = null;
    derivedPriority = null;
    needsTriage = true;
  } else {
    // 1. Validate Category and Sub-Category classification
    const classification = await ticketsRepository.findActiveClassification(
      payload.category_id,
      payload.sub_category_id || null
    );
    category = classification.category;
    subCategory = classification.subCategory;

    if (!category || !category.is_active) {
      throw ApiError.badRequest('Selected category does not exist or is inactive.', 'INVALID_CATEGORY');
    }

    if (category.parent_category_id) {
      throw ApiError.badRequest('Selected category must be a primary top-level category.', 'INVALID_CATEGORY');
    }

    if (!category.department_is_active) {
      throw ApiError.badRequest(
        `Department "${category.department_name}" is currently inactive.`,
        'INACTIVE_DEPARTMENT'
      );
    }

    if (payload.sub_category_id) {
      if (!subCategory || !subCategory.is_active) {
        throw ApiError.badRequest(
          'Selected sub-category does not exist or is inactive.',
          'INVALID_SUBCATEGORY'
        );
      }
      if (subCategory.parent_category_id !== payload.category_id) {
        throw ApiError.badRequest(
          'Selected sub-category does not belong to the chosen category.',
          'SUBCATEGORY_MISMATCH'
        );
      }
    }

    // 2. Derive Department & Priority
    departmentId = category.department_id;
    categoryId = category.category_id;
    subCategoryId = subCategory?.category_id || null;
    derivedPriority = (
      subCategory?.default_priority ||
      category.default_priority ||
      'medium'
    ).toLowerCase();
    needsTriage = false;
  }

  // 3. Execute atomic creation transaction
  const client = await masterDb.getClient();
  const createdFiles = [];

  try {
    await client.query('BEGIN');

    // Insert core ticket
    const ticket = await ticketsRepository.createTicket(client, {
      tenant_id: tenantId,
      requester_tenant_user_id: requesterTenantUserId,
      requester_name: requesterName,
      requester_email: requesterEmail,
      department_id: departmentId,
      category_id: categoryId,
      sub_category_id: subCategoryId,
      subject: payload.subject.trim(),
      description: payload.description.trim(),
      priority: derivedPriority,
      status: 'OPEN',
      needs_triage: needsTriage,
    });

    // Record initial activity
    const activityDetails = isOther
      ? {
          ticket_number: ticket.ticket_number,
          subject: ticket.subject,
          priority: null,
          needs_triage: true,
          note: 'Submitted under Other / Not Listed. Awaiting review.',
        }
      : {
          ticket_number: ticket.ticket_number,
          subject: ticket.subject,
          priority: derivedPriority,
          department_name: category.department_name,
          category_name: category.category_name,
          sub_category_name: subCategory?.category_name || null,
        };

    await ticketsRepository.createActivity(client, {
      ticket_id: ticket.ticket_id,
      actor_type: 'client_user',
      actor_id: requesterTenantUserId,
      actor_name: requesterName,
      activity_type: 'TICKET_CREATED',
      details: activityDetails,
    });

    // Process file attachments if provided
    if (Array.isArray(payload.attachments) && payload.attachments.length > 0) {
      ensureUploadDir();

      for (const att of payload.attachments) {
        // Strip data:mime/type;base64, prefix if present
        const base64Data = att.file_content_base64.replace(/^data:[^;]+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');
        const ext = path.extname(att.file_name) || '.bin';
        const fileKey = `${ticket.ticket_id}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
        const filePath = path.join(UPLOADS_DIR, fileKey);

        fs.writeFileSync(filePath, buffer);
        createdFiles.push(filePath);

        await ticketsRepository.createAttachment(client, {
          ticket_id: ticket.ticket_id,
          file_name: att.file_name,
          file_size: att.file_size || buffer.length,
          file_type: att.file_type || 'application/octet-stream',
          storage_path: `uploads/tickets/${fileKey}`,
        });
      }
    }

    await client.query('COMMIT');

    // Return complete enriched ticket
    return await ticketsRepository.findTicketById(ticket.ticket_id);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    // Clean up created files on failure
    createdFiles.forEach((f) => {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch (_) {}
    });
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Lists tickets for the authenticated Client Admin.
 */
async function listClientTickets(auth, query) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const { status, needs_triage, search, page = 1, limit = 20 } = query;
  const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

  return ticketsRepository.findTicketsByTenant(tenantId, {
    status,
    needs_triage,
    search,
    limit: parseInt(limit, 10),
    offset,
  });
}

/**
 * Retrieves ticket details for Client Admin (enforcing tenant ownership).
 */
async function getClientTicketById(auth, ticketId) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found or access denied.', 'TICKET_NOT_FOUND');
  }

  return ticket;
}

/**
 * Lists all tickets across the platform for Super Admin.
 */
async function listSuperAdminTickets(auth, query) {
  const tenantId = query.tenant_id || query.tenantId;
  const departmentId = query.department_id || query.departmentId;
  const needs_triage = query.needs_triage !== undefined ? query.needs_triage : query.needsTriage;
  const tab = query.tab || query.queue;
  const assigned = query.assigned || query.assigned_status;
  const { status, priority, search, page = 1, limit = 20 } = query;
  const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

  return ticketsRepository.findPlatformTickets({
    tenantId,
    departmentId,
    status,
    priority,
    needs_triage,
    tab,
    assigned,
    search,
    limit: parseInt(limit, 10),
    offset,
  });
}

/**
 * Retrieves ticket details for Super Admin review.
 */
async function getSuperAdminTicketById(auth, ticketId) {
  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  return ticket;
}

/**
 * Classifies an unclassified ticket ("Needs Review") by Super Admin.
 *
 * Atomically updates:
 * - category_id
 * - sub_category_id
 * - department_id (derived)
 * - priority (derived)
 * - needs_triage = false
 *
 * Records TICKET_CLASSIFIED activity.
 * Stops after classification (no Phase 5 assignment).
 */
async function classifyTicket(auth, ticketId, payload) {
  const existingTicket = await ticketsRepository.findTicketById(ticketId);
  if (!existingTicket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  // 1. Validate Category and Sub-Category classification
  const { category, subCategory } = await ticketsRepository.findActiveClassification(
    payload.category_id,
    payload.sub_category_id || null
  );

  if (!category || !category.is_active) {
    throw ApiError.badRequest('Selected category does not exist or is inactive.', 'INVALID_CATEGORY');
  }

  if (category.parent_category_id) {
    throw ApiError.badRequest('Selected category must be a primary top-level category.', 'INVALID_CATEGORY');
  }

  if (!category.department_is_active) {
    throw ApiError.badRequest(
      `Department "${category.department_name}" is currently inactive.`,
      'INACTIVE_DEPARTMENT'
    );
  }

  if (payload.sub_category_id) {
    if (!subCategory || !subCategory.is_active) {
      throw ApiError.badRequest(
        'Selected sub-category does not exist or is inactive.',
        'INVALID_SUBCATEGORY'
      );
    }
    // Validation Rule #6: Selected sub-category must belong to selected category
    if (subCategory.parent_category_id !== payload.category_id) {
      throw ApiError.badRequest(
        'Selected sub-category does not belong to the chosen category.',
        'SUBCATEGORY_MISMATCH'
      );
    }
  }

  // 2. Derive Department and Priority
  const departmentId = category.department_id;
  const derivedPriority = (
    subCategory?.default_priority ||
    category.default_priority ||
    'medium'
  ).toLowerCase();

  // 3. Atomic update transaction
  const client = await masterDb.getClient();
  try {
    await client.query('BEGIN');

    await ticketsRepository.updateTicketClassification(client, ticketId, {
      department_id: departmentId,
      category_id: payload.category_id,
      sub_category_id: payload.sub_category_id || null,
      priority: derivedPriority,
    });

    const actorId = auth.platformUserId || auth.userId || null;
    const actorName = auth.user?.platform_user_name || auth.user?.user_name || 'Super Admin';
    const isReclassification = Boolean(existingTicket.category_id);

    await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'platform_user',
      actor_id: actorId,
      actor_name: actorName,
      activity_type: isReclassification ? 'TICKET_RECLASSIFIED' : 'TICKET_CLASSIFIED',
      details: {
        previous_department_name: existingTicket.department_name || null,
        previous_category_name: existingTicket.category_name || null,
        previous_sub_category_name: existingTicket.sub_category_name || null,
        previous_priority: existingTicket.priority || null,
        department_id: departmentId,
        department_name: category.department_name,
        category_id: category.category_id,
        category_name: category.category_name,
        sub_category_id: subCategory?.category_id || null,
        sub_category_name: subCategory?.category_name || null,
        priority: derivedPriority,
      },
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return await ticketsRepository.findTicketById(ticketId);
}

/**
 * Fetches active categories and their active sub-categories for ticket creation.
 */
async function listClientCategories() {
  return ticketsRepository.findActiveTicketCategories();
}

module.exports = {
  createClientTicket,
  listClientTickets,
  getClientTicketById,
  listSuperAdminTickets,
  getSuperAdminTicketById,
  classifyTicket,
  listClientCategories,
};
