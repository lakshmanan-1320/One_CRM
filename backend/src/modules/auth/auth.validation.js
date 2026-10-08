const { z } = require('zod');

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

const registerSchema = z.object({
  companyName: z.string().min(2).optional(),
  tenantName: z.string().min(2).optional(),
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/).optional(),
  tenantSlug: z.string().min(2).regex(/^[a-z0-9-]+$/).optional(),
  domain: z.string().optional(),
  adminName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  industryType: z.string().optional(),
  enabledModules: z.array(z.string()).optional(),
  modules: z.array(z.string()).optional(),
  planCode: z.string().default('starter')
}).refine((data) => data.companyName || data.tenantName, {
  message: 'Either companyName or tenantName is required',
  path: ['companyName']
}).refine((data) => data.slug || data.tenantSlug, {
  message: 'Either slug or tenantSlug is required',
  path: ['slug']
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1)
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(8),
  newPassword: z.string().min(8),
}).refine((data) => data.currentPassword !== data.newPassword, {
  message: 'New password must be different from the current password',
  path: ['newPassword'],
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
  loginSchema,
  registerSchema,
  refreshSchema,
  changePasswordSchema,
  validate
};
