const { z } = require('zod');

const updateClientStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'inactive'])
});

const createPlanSchema = z.object({
  name: z.string(),
  code: z.string(),
  price: z.number().nonnegative(),
  billingCycle: z.string().default('monthly'),
  userLimit: z.number().int().positive().nullable().optional(),
  storageLimitMb: z.number().int().positive().nullable().optional(),
  moduleAccess: z.record(z.any()).optional(),
  limits: z.record(z.any()).optional()
});

const updateClientModulesSchema = z.object({
  features: z.array(
    z.object({
      featureCode: z.string(),
      enabled: z.boolean(),
      configuration: z.record(z.any()).optional()
    })
  )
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
  updateClientStatusSchema,
  createPlanSchema,
  updateClientModulesSchema,
  validate
};
