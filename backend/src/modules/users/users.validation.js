const { z } = require('zod');

const createRoleSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2).regex(/^[a-z0-9_]+$/),
  parentRoleId: z.string().uuid().nullable().optional(),
  hierarchyLevel: z.number().int().min(0),
  description: z.string().optional()
});

const createUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  mobile: z.string().optional(),
  roleId: z.string().uuid(),
  reportsToUserId: z.string().uuid().nullable().optional(),
  password: z.string().min(8).optional()
});

const updateStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'suspended', 'invited'])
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

module.exports = {
  createRoleSchema,
  createUserSchema,
  updateStatusSchema,
  validate
};
