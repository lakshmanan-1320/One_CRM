const { z } = require('zod');

const createLeadSchema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  source: z.string().optional(),
  status: z.string().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  customFields: z.record(z.any()).optional()
});

const updateLeadSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().nullable().optional(),
  phone: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  status: z.string().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  customFields: z.record(z.any()).optional()
});

const createContactSchema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  mobile: z.string().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  customFields: z.record(z.any()).optional()
});

const createAccountSchema = z.object({
  companyName: z.string().min(1),
  industry: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  website: z.string().url().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  address: z.record(z.any()).optional(),
  customFields: z.record(z.any()).optional()
});

const createDealSchema = z.object({
  name: z.string().min(1),
  amount: z.number().nonnegative().optional(),
  probability: z.number().min(0).max(100).optional(),
  expectedCloseDate: z.string().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
  pipelineId: z.string().uuid().nullable().optional(),
  stageId: z.string().uuid().nullable().optional(),
  customFields: z.record(z.any()).optional()
});

const createTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  assignedTo: z.string().uuid(),
  createdBy: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  status: z.enum(['open', 'in_progress', 'completed']).optional(),
  dueAt: z.string().datetime().nullable().optional(),
  entityType: z.string().optional(),
  entityId: z.string().uuid().optional()
});

const updateTaskSchema = createTaskSchema.extend({
  assignedTo: z.string().uuid(),
  createdBy: z.string().uuid(),
  priority: z.enum(['low', 'medium', 'high']),
  status: z.enum(['open', 'in_progress', 'completed']),
});

const createActivitySchema = z.object({
  activityType: z.string(),
  entityType: z.string(),
  entityId: z.string().uuid(),
  subject: z.string().optional(),
  description: z.string().optional(),
  activityAt: z.string().datetime().optional(),
  metadata: z.record(z.any()).optional()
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
  createLeadSchema,
  updateLeadSchema,
  createContactSchema,
  createAccountSchema,
  createDealSchema,
  createTaskSchema,
  updateTaskSchema,
  createActivitySchema,
  validate
};
