const { z } = require('zod');

const updateProfileSchema = z.object({
  name: z.string().min(2).optional(),
  industryType: z.string().optional(),
  timezone: z.string().optional(),
  currency: z.string().optional(),
  dateFormat: z.string().optional(),
  address: z.record(z.any()).optional(),
  settings: z.record(z.any()).optional()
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
  updateProfileSchema,
  validate
};
