/**
 * backend/src/modules/catalog/catalog.routes.js
 *
 * Express routes for Products & Services / Catalogue.
 * Protected by JWT authentication, the tenant 'product_catalog' feature check
 * and the Catalogue menu access a Client Admin grants per user:
 *   Products & Services (products_services) · Categories (categories) ·
 *   Catalogue Settings (settings), each with view / create / edit / delete.
 * Client Admins always have full access.
 */

const path = require('path');
const express = require('express');
const multer = require('multer');
const catalogController = require('./catalog.controller');
const { auth } = require('../../common/middlewares/auth');
const { requireFeature } = require('../../common/middlewares/feature.middleware');
const { requireTenantNavigationPermission } = require('../../common/middlewares/permissions');
const {
  updateCatalogSettingsSchema,
  itemTypeSchema,
  updateItemTypeSchema,
  reorderTypesSchema,
  reorderCategoriesSchema,
  createCategorySchema,
  updateCategorySchema,
  createItemSchema,
  updateItemSchema,
  setItemStatusSchema,
  linkLeadItemSchema,
  validate,
} = require('./catalog.validation');

const router = express.Router();

// ── Access by Catalogue menu item ───────────────────────────────────────────
const PRODUCTS = 'products_services';
const CATEGORIES = 'categories';
const SETTINGS = 'settings';
/** Allowed when the user has `action` on any of these Catalogue menu items. */
const can = (submenus, action) => requireTenantNavigationPermission(
  submenus.map((submenuKey) => ({ menuKey: 'catalog', submenuKey })),
  action
);
// Every catalogue screen needs the setup (types, lists) to draw itself.
const anyCatalogView = can([PRODUCTS, CATEGORIES, SETTINGS], 'view');

// ── Excel / CSV upload: only these files, max 10 MB ─────────────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext === '.xlsx' || ext === '.csv') return cb(null, true);
    return cb(Object.assign(new Error('Upload an Excel (.xlsx) or CSV file.'), { code: 'CATALOG_FILE_TYPE' }));
  },
});
const uploadFile = (req, res, next) => upload.single('file')(req, res, (err) => {
  if (!err) return next();
  const message = err.code === 'LIMIT_FILE_SIZE' ? 'The file is larger than 10 MB.' : err.message;
  return res.status(400).json({ success: false, error: { code: err.code || 'CATALOG_UPLOAD_FAILED', message } });
});

// Authentication & Feature Guard
router.use(auth);
router.use(requireFeature('product_catalog'));

// Ids in the path must be UUIDs (anything else is "not found", not a database error).
const uuidParam = (req, res, next, id) => {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return next();
  return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Not found.' } });
};
router.param('id', uuidParam);
router.param('leadId', uuidParam);
router.param('itemId', uuidParam);

// ── Catalogue Settings ──────────────────────────────────────────────────────
router.get('/settings', anyCatalogView, catalogController.getSettings);
router.put('/settings', can([SETTINGS], 'edit'), validate(updateCatalogSettingsSchema), catalogController.updateSettings);
// Options of a linked list field (e.g. team members, batches).
router.get('/lookups/:source', anyCatalogView, catalogController.getLookupOptions);

// ── Product types (Course, Study Material, ...) ─────────────────────────────
router.get('/types', anyCatalogView, catalogController.listTypes);
router.post('/types', can([SETTINGS], 'create'), validate(itemTypeSchema), catalogController.createType);
router.put('/types/reorder', can([SETTINGS], 'edit'), validate(reorderTypesSchema), catalogController.reorderTypes);
router.put('/types/:id', can([SETTINGS], 'edit'), validate(updateItemTypeSchema), catalogController.updateType);
router.delete('/types/:id', can([SETTINGS], 'delete'), catalogController.deleteType);

// ── Categories ──────────────────────────────────────────────────────────────
router.get('/categories', anyCatalogView, catalogController.getCategories);
// Also from the product form ("+ New category") for people who can add products.
router.post('/categories', can([CATEGORIES, PRODUCTS], 'create'), validate(createCategorySchema), catalogController.createCategory);
router.put('/categories/reorder', can([CATEGORIES], 'edit'), validate(reorderCategoriesSchema), catalogController.reorderCategories);
router.put('/categories/:id', can([CATEGORIES], 'edit'), validate(updateCategorySchema), catalogController.updateCategory);
router.delete('/categories/:id', can([CATEGORIES], 'delete'), catalogController.deleteCategory);

// ── Bulk Import & Export ────────────────────────────────────────────────────
router.get('/template', can([PRODUCTS], 'view'), catalogController.downloadTemplate);
router.get('/export', can([PRODUCTS], 'view'), catalogController.exportItems);
router.post('/import', can([PRODUCTS], 'create'), uploadFile, catalogController.importItems);

// ── Products ────────────────────────────────────────────────────────────────
router.get('/items', can([PRODUCTS], 'view'), catalogController.listItems);
router.get('/items/:id', can([PRODUCTS], 'view'), catalogController.getItemById);
router.post('/items', can([PRODUCTS], 'create'), validate(createItemSchema), catalogController.createItem);
router.put('/items/:id', can([PRODUCTS], 'edit'), validate(updateItemSchema), catalogController.updateItem);
// Switch on/off or restore (edit); archiving this way needs delete, like DELETE.
const canEdit = can([PRODUCTS], 'edit');
const canDelete = can([PRODUCTS], 'delete');
router.patch(
  '/items/:id/status',
  (req, res, next) => (req.body?.status === 'archived' ? canDelete : canEdit)(req, res, next),
  validate(setItemStatusSchema),
  catalogController.setItemStatus
);
router.delete('/items/:id', can([PRODUCTS], 'delete'), catalogController.deleteItem);

// ── Leads: products a lead is interested in ─────────────────────────────────
router.get('/leads/:leadId/items', can([PRODUCTS], 'view'), catalogController.getLeadItems);
router.post('/leads/:leadId/items', can([PRODUCTS], 'view'), validate(linkLeadItemSchema), catalogController.linkLeadItem);
router.delete('/leads/:leadId/items/:itemId', can([PRODUCTS], 'view'), catalogController.unlinkLeadItem);

module.exports = router;
