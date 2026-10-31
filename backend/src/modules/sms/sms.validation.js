/**
 * src/modules/sms/sms.validation.js
 *
 * Request schemas for the SMS module (Super Admin setup + workspace sending).
 */

const { z } = require('zod');

const optionalText = (max) => z.string().trim().max(max).optional().nullable()
  .transform((value) => (value ? value : null));

const saveConfigSchema = z.object({
  providerKey: z.string().trim().min(1, 'Choose an SMS provider'),
  // Keys are the provider's declared `fields`; blank values keep the saved ones.
  credentials: z.record(z.string().max(500)).optional().default({}),
  senderId: z.string().trim()
    .min(3, 'Sender name must be at least 3 characters')
    .max(11, 'Sender name must be at most 11 characters')
    .regex(/^[A-Za-z0-9]+$/, 'Sender name can only contain letters and numbers'),
  dltEntityId: optionalText(40),
  defaultCountryCode: z.string().trim().regex(/^\d{1,4}$/, 'Country code must be 1 to 4 digits').default('91'),
});

const pauseSchema = z.object({
  paused: z.boolean(),
});

const addTemplateSchema = z.object({
  providerTemplateId: z.string().trim().max(80).optional().nullable(),
  name: optionalText(120),
  body: z.string().trim().max(1000).optional().nullable(),
  dltTemplateId: optionalText(40),
}).refine((data) => Boolean(data.providerTemplateId || data.body), {
  message: 'Please provide either a Template ID or the message text to create a template.',
  path: ['body'],
});

const variableSchema = z.object({
  key: z.string().trim().min(1),
  label: z.string().trim().min(1, 'Every value needs a name').max(60),
  mapTo: z.string().trim().max(40).default(''),
});

const updateTemplateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  body: z.string().trim().max(1000).optional().nullable(),
  dltTemplateId: optionalText(40),
  variables: z.array(variableSchema).optional(),
  isActive: z.boolean().optional(),
});

const sendSchema = z.object({
  leadId: z.string().uuid('Invalid lead'),
  templateId: z.string().uuid('Please choose a message template'),
  mobile: z.string().trim().max(25).optional(),
  variables: z.record(z.string().max(500)).optional().default({}),
});

const sendBulkSchema = z.object({
  leadIds: z.array(z.string().uuid('Invalid lead ID')).min(1, 'Please select at least one lead'),
  templateId: z.string().uuid('Please choose a message template'),
  customVariables: z.record(z.string().max(500)).optional().default({}),
});

const sendTestSchema = z.object({
  mobile: z.string().trim().min(6, 'Please enter a mobile number').max(25),
  templateId: z.string().uuid('Please choose a message template'),
  variables: z.record(z.string().max(500)).optional().default({}),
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
  saveConfigSchema,
  pauseSchema,
  addTemplateSchema,
  updateTemplateSchema,
  sendSchema,
  sendBulkSchema,
  sendTestSchema,
  validate,
};
