const { z } = require('zod');

const createCourseSchema = z.object({
  name: z.string(),
  code: z.string().optional(),
  description: z.string().optional(),
  customFields: z.record(z.any()).optional()
});

const createFieldVisitSchema = z.object({
  outletId: z.string().uuid(),
  routeId: z.string().uuid().optional(),
  outcome: z.string().optional(),
  notes: z.string().optional(),
  checkInAt: z.string().datetime().optional(),
  checkOutAt: z.string().datetime().optional()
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
  createCourseSchema,
  createFieldVisitSchema,
  validate
};
