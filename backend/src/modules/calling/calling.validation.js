/**
 * src/modules/calling/calling.validation.js
 *
 * Request schemas for Calling (Super Admin setup + workspace softphone).
 */

const { z } = require('zod');

const optionalText = (max) => z.string().trim().max(max).optional().nullable()
  .transform((value) => (value ? value : null));
const optionalUrl = z.string().trim().url('Enter a full address starting with https://').optional().nullable()
  .or(z.literal('')).transform((value) => (value ? value : null));
const sessionSid = z.union([z.string(), z.number()]).transform((v) => String(v)).refine((v) => /^\d+$/.test(v), 'Invalid session');

const saveConfigSchema = z.object({
  clientId: z.string().trim().min(1, 'Client ID is required').max(200),
  // Blank keeps the saved secret.
  clientSecret: z.string().trim().max(500).optional().default(''),
  authUrl: optionalUrl,
  tokenUrl: optionalUrl,
  apiBaseUrl: optionalUrl,
  sipDomain: optionalText(200),
  audience: optionalText(200),
  // Blank = this app's own callback.
  redirectUri: optionalUrl,
  defaultCountryCode: z.string().trim().regex(/^\d{1,4}$/, 'Country code must be 1 to 4 digits').default('91'),
  countrySid: z.string().trim().regex(/^\d{1,6}$/, 'Country ID must be a number').default('10'),
});

const pauseSchema = z.object({
  paused: z.boolean(),
});

const lineSchema = z.object({
  name: z.string().trim().min(1, 'Line name is required').max(80),
  callerId: z.string().trim().regex(/^\+?\d{6,15}$/, 'Caller ID must be a phone number'),
  clientSid: z.string().trim().regex(/^\d{1,20}$/, 'Client SID must be a number'),
  webhookSecret: optionalText(300),
  isDefault: z.boolean().optional(),
});

const updateLineSchema = lineSchema.partial().extend({
  isActive: z.boolean().optional(),
});

const goOnlineSchema = z.object({
  lineId: z.string().uuid('Choose a phone line'),
});

const agentStatusSchema = z.object({
  sessionSid: sessionSid.optional(),
  keepAlive: z.boolean().optional().default(false),
});

const availabilitySchema = z.object({
  available: z.boolean(),
});

const sessionSchema = z.object({
  sessionSid,
});

const dialSchema = z.object({
  leadId: z.string().uuid('Invalid lead').optional(),
  phone: z.string().trim().min(6, 'Enter a phone number').max(25).optional(),
  sessionSid: sessionSid.optional(),
}).refine((body) => body.leadId || body.phone, 'Choose a lead or enter a number');

const dialerSettingsSchema = z.object({
  // Blank keeps the saved token.
  token: z.string().trim().max(500).optional().default(''),
  backofficeUrl: optionalUrl,
  importTemplate: optionalText(40),
  scheduleTemplate: optionalText(40),
  country: optionalText(40),
  columns: optionalText(300),
});

const incomingSchema = z.object({
  source: z.enum(['sip', 'pbx', 'dialer']),
  phone: z.string().trim().max(30).optional(),
});

const incomingActionSchema = z.object({
  sessionSid,
  callId: z.string().uuid().optional(),
  missed: z.boolean().optional(),
});

const extensionSchema = z.object({
  extension: z.string().trim().regex(/^\d{0,10}$/, 'Extension must be digits only').optional().default(''),
});

const transferStartSchema = z.object({
  type: z.enum(['agent', 'number']),
  targetUserId: z.string().uuid().optional(),
  phone: z.string().trim().max(25).optional(),
  sessionSid,
  callId: z.string().uuid().optional(),
}).refine((b) => (b.type === 'agent' ? b.targetUserId : b.phone), 'Choose who to transfer to');

const transferMuteSchema = z.object({
  sessionSid,
  memberId: z.string().trim().min(1),
  mute: z.boolean(),
});

const dialerPushSchema = z.object({
  leadIds: z.array(z.string().uuid()).min(1, 'Choose at least one lead').max(5000),
  name: optionalText(120),
});

const keypadSchema = z.object({
  sessionSid,
  digit: z.string().regex(/^[0-9*#]$/, 'Invalid key'),
});

const hangUpSchema = z.object({
  sessionSid,
  callSid: z.union([z.string(), z.number()]).transform((v) => String(v)).optional(),
});

const callResultSchema = z.object({
  status: z.enum(['answered', 'completed', 'no_answer', 'failed', 'canceled', 'missed']).optional(),
  outcome: z.enum(['Interested', 'No Answer', 'Call Back', 'Not Interested']).optional(),
}).refine((body) => body.status || body.outcome, 'Nothing to update');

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
  lineSchema,
  updateLineSchema,
  goOnlineSchema,
  agentStatusSchema,
  availabilitySchema,
  sessionSchema,
  dialSchema,
  dialerSettingsSchema,
  incomingSchema,
  incomingActionSchema,
  extensionSchema,
  transferStartSchema,
  transferMuteSchema,
  dialerPushSchema,
  keypadSchema,
  hangUpSchema,
  callResultSchema,
  validate,
};
