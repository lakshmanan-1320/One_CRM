const express = require('express');
const { z } = require('zod');
const usersController = require('./users.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { createUserSchema, updateUserSchema, updateStatusSchema, createRoleSchema, saveHierarchySchema, saveNavigationGrantsSchema, roleAccessPolicySchema, userAccessPolicySchema, validate } = require('./users.validation');
const { tenantResolverMiddleware } = require('../../common/middlewares/tenantResolver.middleware');
const { tenantPoolMiddleware } = require('../../common/middlewares/tenantPool.middleware');
const { requireTenantNavigationPermission } = require('../../common/middlewares/permissions');

const router = express.Router();

router.use(tenantResolverMiddleware, tenantPoolMiddleware, auth, requirePanel('client_admin', 'manager'));
router.get('/', requireTenantNavigationPermission('users', 'add-users', 'view'), usersController.listUsers);
router.get('/roles', requireTenantNavigationPermission('users', ['add-users', 'create-hierarchy'], 'view'), usersController.listRoles);
router.get('/access/catalog', requireTenantNavigationPermission('users', 'add-users', 'view'), usersController.getNavigationCatalog);
router.get('/access', requireTenantNavigationPermission('users', 'add-users', 'view'), usersController.listNavigationGrants);
router.put('/access', requireTenantNavigationPermission('users', 'add-users', ['create', 'edit']), validate(saveNavigationGrantsSchema), usersController.saveNavigationGrants);
router.get('/access-policies/catalog', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'access-policies', 'view'), usersController.getAccessPolicyCatalog);
router.put('/access-policies/hierarchy-preference', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'access-policies', 'edit'), validate(z.object({ mode: z.enum(['reporting', 'role']) })), usersController.saveAccessHierarchyPreference);
router.get('/access-policies/roles/:roleId', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'access-policies', 'view'), usersController.getRoleAccessPolicy);
router.put('/access-policies/roles/:roleId', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'access-policies', 'edit'), validate(roleAccessPolicySchema), usersController.saveRoleAccessPolicy);
router.get('/access-policies/users/:userId', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'access-policies', 'view'), usersController.getUserAccessPolicy);
router.put('/access-policies/users/:userId', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'access-policies', 'edit'), validate(userAccessPolicySchema), usersController.saveUserAccessPolicy);
router.get('/roles/hierarchy', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'create-hierarchy', 'view'), usersController.getHierarchy);
router.put('/roles/hierarchy', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'create-hierarchy', 'edit'), validate(saveHierarchySchema), usersController.saveHierarchy);
router.post('/roles', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'create-hierarchy', 'create'), validate(createRoleSchema), usersController.createRole);
router.delete('/roles/:id', requirePanel('client_admin'), requireTenantNavigationPermission('users', 'create-hierarchy', 'delete'), usersController.deleteRole);
router.post('/', requirePanel('client_admin', 'manager'), requireTenantNavigationPermission('users', 'add-users', 'create'), validate(createUserSchema), usersController.createUser);
router.put('/:id', requirePanel('client_admin', 'manager'), requireTenantNavigationPermission('users', 'add-users', 'edit'), validate(updateUserSchema), usersController.updateUser);
router.delete('/:id', requirePanel('client_admin', 'manager'), requireTenantNavigationPermission('users', 'add-users', 'delete'), usersController.deleteUser);
router.patch('/:id/status', requireTenantNavigationPermission('users', 'add-users', 'edit'), validate(updateStatusSchema), usersController.updateStatus);

module.exports = router;
