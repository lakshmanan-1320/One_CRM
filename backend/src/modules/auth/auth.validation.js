const { z } = require('zod');

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

const registerSchema = z.object({
  companyName: z.string().min(2),
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/),
  adminName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  industryType: z.string().optional(),
  planCode: z.string().default('starter')
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1)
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
  validate
};
