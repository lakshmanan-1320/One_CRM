/**
 * backend/src/modules/catalog/catalog.controller.js
 *
 * HTTP controller layer for Products & Services / Catalogue.
 * Handles request parsing, responses, and Excel file streaming.
 */

const catalogService = require('./catalog.service');
const typesService = require('./catalogTypes.service');
const { ok, created } = require('../../common/utils/http');

/** Wraps a handler: (req) => data, answered with 200 (or 201 when status is 201). */
const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    const data = await fn(req);
    return status === 201 ? created(res, data) : ok(res, data);
  } catch (err) {
    return next(err);
  }
};

// ── Product types ────────────────────────────────────────────────────────────
const listTypes = handle((req) => typesService.listTypes(req.tenantPool, { activeOnly: req.query.activeOnly === 'true' }));
const createType = handle((req) => typesService.createType(req.tenantPool, req.body), 201);
const updateType = handle((req) => typesService.updateType(req.tenantPool, req.params.id, req.body));
const reorderTypes = handle((req) => typesService.reorderTypes(req.tenantPool, req.body.entries));
const deleteType = handle(async (req) => {
  await typesService.deleteType(req.tenantPool, req.params.id);
  return { message: 'Product type deleted' };
});


async function getSettings(req, res, next) {
  try {
    const data = await catalogService.getSettings(req.tenantPool, req.tenantId, req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const data = await catalogService.updateSettings(req.tenantPool, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getLookupOptions(req, res, next) {
  try {
    const data = await catalogService.getLookupOptions(req.tenantPool, req.params.source);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function reorderCategories(req, res, next) {
  try {
    const data = await catalogService.reorderCategories(req.tenantPool, req.body.entries);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getCategories(req, res, next) {
  try {
    const data = await catalogService.getCategories(req.tenantPool, req.query);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    const data = await catalogService.createCategory(req.tenantPool, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const data = await catalogService.updateCategory(req.tenantPool, req.params.id, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    await catalogService.deleteCategory(req.tenantPool, req.params.id);
    return ok(res, { message: 'Category deleted successfully' });
  } catch (err) {
    next(err);
  }
}

async function listItems(req, res, next) {
  try {
    const data = await catalogService.listItems(req.tenantPool, req.query, req.tenantId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getItemById(req, res, next) {
  try {
    const data = await catalogService.getItemById(req.tenantPool, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createItem(req, res, next) {
  try {
    const data = await catalogService.createItem(req.tenantPool, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateItem(req, res, next) {
  try {
    const data = await catalogService.updateItem(req.tenantPool, req.params.id, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function setItemStatus(req, res, next) {
  try {
    const data = await catalogService.setItemStatus(req.tenantPool, req.params.id, req.body.status);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteItem(req, res, next) {
  try {
    await catalogService.deleteItem(req.tenantPool, req.params.id);
    return ok(res, { message: 'Catalogue item archived successfully' });
  } catch (err) {
    next(err);
  }
}

async function downloadTemplate(req, res, next) {
  try {
    const workbook = await catalogService.generateTemplateWorkbook(req.tenantPool);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="catalog_import_template.xlsx"');
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
}

async function exportItems(req, res, next) {
  try {
    const workbook = await catalogService.generateExportWorkbook(req.tenantPool, req.query);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="catalog_export.xlsx"');
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
}

async function importItems(req, res, next) {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        success: false,
        error: { code: 'FILE_REQUIRED', message: 'Excel (.xlsx) or CSV file is required' },
      });
    }

    const results = await catalogService.importItemsFromBuffer(
      req.tenantPool,
      req.file.buffer,
      req.file.mimetype || req.file.originalname
    );

    return ok(res, results);
  } catch (err) {
    next(err);
  }
}

// ── Lead Bridge Endpoints ───────────────────────────────────────────────────

async function getLeadItems(req, res, next) {
  try {
    const data = await catalogService.getLeadItems(req.tenantPool, req.params.leadId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function linkLeadItem(req, res, next) {
  try {
    const data = await catalogService.linkLeadItem(req.tenantPool, {
      leadId: req.params.leadId,
      ...req.body,
    });
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function unlinkLeadItem(req, res, next) {
  try {
    await catalogService.unlinkLeadItem(req.tenantPool, req.params.leadId, req.params.itemId);
    return ok(res, { message: 'Item unlinked from lead successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSettings,
  updateSettings,
  listTypes,
  createType,
  updateType,
  reorderTypes,
  deleteType,
  getLookupOptions,
  reorderCategories,
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listItems,
  getItemById,
  createItem,
  updateItem,
  setItemStatus,
  deleteItem,
  downloadTemplate,
  exportItems,
  importItems,
  getLeadItems,
  linkLeadItem,
  unlinkLeadItem,
};

