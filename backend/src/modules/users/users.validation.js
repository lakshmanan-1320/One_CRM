const { z } = require('zod');

const createUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  mobile: z.string().optional(),
  roleId: z.string().uuid(),
  reportsToUserId: z.string().uuid().nullable().optional(),
  password: z.string().min(8).optional()
});

const updateStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'disabled', 'invited'])
});
const updateUserSchema = createUserSchema.extend({ password: z.string().min(8).optional() });
const createRoleSchema = z.object({ name: z.string().trim().min(2).max(120) });
const saveHierarchySchema = z.object({
  roleIdsByLevel: z.array(z.object({ level: z.number().int().min(1).max(20), roleIds: z.array(z.string().uuid()).min(1).max(200) })).min(1).max(20),
}).or(z.object({ roleIds: z.array(z.string().uuid()).min(1).max(200) }));
const saveNavigationGrantsSchema = z.object({
  userId: z.string().uuid(),
  grants: z.array(z.object({
    menuKey: z.string().min(1).max(100),
    submenuKey: z.string().max(100),
    action: z.enum(['view', 'create', 'edit', 'delete']),
  })).max(1000),
});
const policyNavigationGrantSchema = z.object({
  menuKey: z.string().min(1).max(100),
  submenuKey: z.string().max(100),
  action: z.enum(['view', 'create', 'edit', 'delete']),
  scope: z.enum(['own', 'direct_reports', 'team', 'role_tree', 'all']).optional().default('own'),
});
const roleAccessPolicySchema = z.object({
  navigationGrants: z.array(policyNavigationGrantSchema).max(2000),
  permissions: z.array(z.object({
    permissionCode: z.string().min(1).max(160),
    scope: z.enum(['own', 'direct_reports', 'team', 'role_tree', 'all']),
  })).max(2000),
});
const userAccessPolicySchema = z.object({
  overrideEnabled: z.boolean(),
  navigationGrants: z.array(policyNavigationGrantSchema).max(2000),
  permissionOverrides: z.array(z.object({
    permissionCode: z.string().min(1).max(160),
    effect: z.enum(['allow', 'deny']),
    scope: z.enum(['own', 'direct_reports', 'team', 'role_tree', 'all']).nullable().optional(),
  })).max(2000),
});

function validate(schema) {
  return (req, res, next) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { createUserSchema, updateUserSchema, updateStatusSchema, createRoleSchema, saveHierarchySchema, saveNavigationGrantsSchema, roleAccessPolicySchema, userAccessPolicySchema, validate };
