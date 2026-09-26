const express = require('express');
const platformController = require('./platform.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { requirePlatformRoutePermission, requirePlatformNavigationPermission } = require('../../common/middlewares/permissions');
const {
  createClientSchema,
  updateClientSchema,
  updateClientStatusSchema,
  createPlanSchema,
  updateClientModulesSchema,
  createPlatformUserSchema,
  updatePlatformUserSchema,
  updatePlatformUserStatusSchema,
  validate
} = require('./platform.validation');

const router = express.Router();

router.use(auth);

// Client endpoints are permission-based for delegated platform users. All
// remaining platform-administration endpoints stay Super Admin only.

router.post('/clients', requirePlatformRoutePermission(), validate(createClientSchema), platformController.createClient);
router.get('/clients', requirePlatformRoutePermission(), platformController.listClients);
router.get('/clients/:id', requirePlatformRoutePermission(), platformController.getClient);
router.put('/clients/:id', requirePlatformRoutePermission(), validate(updateClientSchema), platformController.updateClient);
router.delete('/clients/:id', requirePlatformRoutePermission(), platformController.deleteClient);

router.patch('/clients/:id/status', requirePlatformRoutePermission(), validate(updateClientStatusSchema), platformController.updateClientStatus);
router.get('/users', requirePlatformNavigationPermission('users', 'create_user', 'view'), platformController.listUsers);
router.get('/roles', requirePlatformNavigationPermission('users', 'create_user', 'view'), platformController.listPlatformRoles);
router.post('/users', requirePlatformNavigationPermission('users', 'create_user', 'create'), validate(createPlatformUserSchema), platformController.createPlatformUser);
router.put('/users/:id', requirePlatformNavigationPermission('users', 'create_user', 'edit'), validate(updatePlatformUserSchema), platformController.updatePlatformUser);
router.patch('/users/:id/status', requirePlatformNavigationPermission('users', 'create_user', 'edit'), validate(updatePlatformUserStatusSchema), platformController.updatePlatformUserStatus);
router.get('/access/users', requirePanel('super_admin'), platformController.listAccessUsers);
router.get('/access/catalog', requirePanel('super_admin'), platformController.listAccessCatalog);
router.get('/access', requirePanel('super_admin'), platformController.listUserAccess);
router.put('/access', requirePanel('super_admin'), platformController.saveUserAccess);
router.delete('/access/:userId', requirePanel('super_admin'), platformController.deleteUserAccess);

router.use(requirePanel('super_admin'));



router.get('/plans', platformController.listPlans);
router.post('/plans', validate(createPlanSchema), platformController.createPlan);



router.patch('/clients/:id/modules', validate(updateClientModulesSchema), platformController.updateClientModules);
router.get('/audit-logs', platformController.listAuditLogs);

module.exports = router;
