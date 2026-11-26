const { z } = require('zod');

const createLeadSchema = z.object({
  name: z.string().min(1, 'Lead name is required'),
  email: z.string().email().nullable().optional().or(z.literal('')),
  phone: z.string().nullable().optional(),
  businessType: z.enum(['B2B', 'B2C']).optional().default('B2C'),
  companyName: z.string().nullable().optional(),
  jobTitle: z.string().nullable().optional(),
  sourceId: z.string().uuid().nullable().optional(),
  source: z.string().nullable().optional(),
  status: z.string().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  leadTypeId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  captureMethod: z.string().optional(),
  sourceDetails: z.record(z.any()).optional(),
  nextFollowUpAt: z.string().datetime().nullable().optional().or(z.literal('')),
  notes: z.string().nullable().optional(),
  customFields: z.record(z.any()).optional()
});

const updateLeadSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().nullable().optional().or(z.literal('')),
  phone: z.string().nullable().optional(),
  businessType: z.enum(['B2B', 'B2C']).optional(),
  companyName: z.string().nullable().optional(),
  jobTitle: z.string().nullable().optional(),
  sourceId: z.string().uuid().nullable().optional(),
  source: z.string().nullable().optional(),
  status: z.string().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  leadTypeId: z.string().uuid().nullable().optional(),
  nextFollowUpAt: z.string().datetime().nullable().optional().or(z.literal('')),
  notes: z.string().nullable().optional(),
  lostReason: z.string().nullable().optional(),
  disqualificationReason: z.string().nullable().optional(),
  customFields: z.record(z.any()).optional()
});

const assignLeadSchema = z.object({
  ownerUserId: z.string().uuid().nullable().optional(),
  assignmentMethod: z.enum(['manual', 'round_robin']).optional().default('manual'),
  reason: z.string().nullable().optional()
});

const convertLeadSchema = z.object({
  accountId: z.string().uuid().nullable().optional(),
  companyName: z.string().nullable().optional(),
  dealName: z.string().nullable().optional(),
  dealAmount: z.number().nonnegative().nullable().optional(),
  notes: z.string().nullable().optional()
});

const sourceToggleSchema = z.object({
  active: z.boolean()
});

const assignmentRuleSchema = z.object({
  ruleName: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
  eligibleRoleCodes: z.array(z.string()).optional(),
  eligibleUserIds: z.array(z.string().uuid()).optional()
});

const batchImportSchema = z.object({
  leads: z.array(z.record(z.any())),
  mapping: z.record(z.string()).optional(),
  leadSourceId: z.string().uuid().nullable().optional(),
  assignmentMode: z.enum(['manual', 'round_robin']).optional()
}).or(z.array(z.record(z.any())));

const previewImportSchema = z.object({
  headers: z.array(z.string()).optional(),
  sampleRows: z.array(z.record(z.any())).optional(),
  mapping: z.record(z.string()).optional(),
  leadSourceId: z.string().uuid().nullable().optional(),
  assignmentMode: z.enum(['manual', 'round_robin']).optional()
});

const intakeLeadSchema = z.object({
  name: z.string().min(1, 'Lead name is required'),
  email: z.string().email().nullable().optional().or(z.literal('')),
  phone: z.string().nullable().optional(),
  businessType: z.enum(['B2B', 'B2C']).optional().default('B2C'),
  companyName: z.string().nullable().optional(),
  jobTitle: z.string().nullable().optional(),
  source: z.string().optional().default('website'),
  notes: z.string().nullable().optional(),
  autoAssign: z.boolean().optional().default(false),
  sourceDetails: z.record(z.any()).optional()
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
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  status: z.enum(['open', 'in_progress', 'completed']).optional(),
  dueAt: z.string().datetime().nullable().optional(),
  entityType: z.string().optional(),
  entityId: z.string().uuid().optional()
});

const updateTaskSchema = createTaskSchema.extend({
  assignedTo: z.string().uuid(),
  priority: z.enum(['low', 'medium', 'high']),
  status: z.enum(['open', 'in_progress', 'completed']),
});

const callSchema = z.object({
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

const taskResponseSchema = z.object({
  action: z.enum(['accept', 'decline', 'complete', 'overdue_update']),
  reason: z.string().trim().min(1).max(2000).optional(),
}).superRefine((data, ctx) => {
  if ((data.action === 'decline' || data.action === 'overdue_update') && !data.reason) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'Please provide a reason.' });
  }
});

const taskCategorySchema = z.object({
  name: z.string().trim().min(1).max(120),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  description: z.string().max(500).nullable().optional(),
  displayOrder: z.coerce.number().int().min(0).max(9999).optional(),
});

const createActivitySchema = z.object({
  type: z.enum(['call', 'meeting', 'task', 'email']),
  title: z.string().min(1),
  description: z.string().optional(),
  status: z.enum(['planned', 'completed', 'cancelled']).optional(),
  dueAt: z.string().datetime().optional(),
  ownerUserId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  dealId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  customFields: z.record(z.any()).optional()
});

const followUpSchema = z.object({
  title: z.string().min(1),
  scheduledAt: z.string().datetime(),
  status: z.enum(['pending', 'completed', 'cancelled']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  contactId: z.string().uuid().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  assignedTo: z.string().uuid().optional(),
  customFields: z.record(z.any()).optional()
});

const followUpStatusSchema = z.object({
  isActive: z.coerce.boolean(),
});

const noteSchema = z.object({
  body: z.string().trim().min(1).max(10000),
  entityType: z.enum(['lead', 'contact']),
  entityId: z.string().uuid(),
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
  assignLeadSchema,
  convertLeadSchema,
  sourceToggleSchema,
  assignmentRuleSchema,
  batchImportSchema,
  previewImportSchema,
  intakeLeadSchema,
  createContactSchema,
  createAccountSchema,
  createDealSchema,
  createTaskSchema,
  updateTaskSchema,
  callSchema,
  callStatusSchema,
  taskResponseSchema,
  taskCategorySchema,
  createActivitySchema,
  followUpSchema,
  followUpStatusSchema,
  noteSchema,
  validate
};
