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

module.exports = { createUserSchema, updateUserSchema, updateStatusSchema, createRoleSchema, saveHierarchySchema, saveNavigationGrantsSchema, validate };
