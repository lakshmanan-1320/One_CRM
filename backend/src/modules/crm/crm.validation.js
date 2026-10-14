const { z } = require('zod');

const createLeadSchema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  source: z.string().optional(),
  status: z.string().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  leadTypeId: z.string().uuid().nullable().optional(),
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
  leadTypeId: z.string().uuid().nullable().optional(),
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
  taskCategoryId: z.string().uuid().nullable().optional(),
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

const callSchema = z.object({
  loggedByUserId: z.string().uuid().optional(),
  contactId: z.string().uuid().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
  phoneNumber: z.string().max(40).nullable().optional(),
  entityType: z.enum(['contact', 'lead', 'lead_type']).nullable().optional(),
  entityId: z.string().uuid().nullable().optional(),
  startedAt: z.string().datetime(),
  outcome: z.enum(['Interested', 'No Answer', 'Call Back', 'Not Interested']),
  durationSeconds: z.coerce.number().int().min(0).max(86400),
  notes: z.string().max(2000).nullable().optional(),
});

const callStatusSchema = z.object({
  isActive: z.coerce.boolean(),
});

const taskCategorySchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  isActive: z.boolean().optional(),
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

const followUpSchema = z.object({
  leadId: z.string().uuid(),
  assignedTo: z.string().uuid(),
  scheduledAt: z.string().datetime(),
  channel: z.enum(['meeting', 'mail', 'call']),
  priority: z.enum(['high', 'medium', 'low']),
  status: z.enum(['pending', 'scheduled', 'rescheduled', 'in_progress', 'completed', 'cancelled']),
});

const followUpStatusSchema = z.object({ isActive: z.coerce.boolean() });

const noteSchema = z.object({
  body: z.string().trim().min(1).max(10000),
  entityType: z.enum(['lead', 'contact']),
  entityId: z.string().uuid(),
  authorId: z.string().uuid(),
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
  callSchema,
  callStatusSchema,
  taskCategorySchema,
  createActivitySchema,
  followUpSchema,
  followUpStatusSchema,
  noteSchema,
  validate
};
