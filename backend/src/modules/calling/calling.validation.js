/**
 * src/modules/calling/calling.validation.js
 *
 * Request schemas for Calling (Super Admin setup + workspace softphone).
 */

const { z } = require('zod');
const { REASON_CODES, ENDED_BY } = require('./callOutcome');

const optionalText = (max) => z.string().trim().max(max).optional().nullable()
  .transform((value) => (value ? value : null));
const optionalUrl = z.string().trim().url('Enter a full address starting with https://').optional().nullable()
  .or(z.literal('')).transform((value) => (value ? value : null));
const sessionSid = z.union([z.string(), z.number()])
  .optional()
  .nullable()
  .transform((v) => {
    if (v === null || v === undefined || v === '') return undefined;
    const str = String(v).trim();
    return str === '0' || str === '' ? undefined : str;
  })
  .refine((v) => v === undefined || /^\d+$/.test(v), 'Invalid session');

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
  accountId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1, 'Line name is required').max(80),
  callerId: z.string().trim().regex(/^\+?\d{6,15}$/, 'Caller ID must be a phone number'),
  clientSid: z.string().trim().regex(/^\d{1,20}$/, 'Client SID must be a number'),
  series: optionalText(50).default('Standard'),
  webhookSecret: optionalText(300),
  isDefault: z.boolean().optional(),
});

const updateLineSchema = lineSchema.partial().extend({
  isActive: z.boolean().optional(),
});

const accountSchema = z.object({
  name: z.string().trim().min(1, 'Account name is required').max(100),
  clientId: z.string().trim().min(1, 'Client ID is required').max(200),
  clientSecret: z.string().trim().max(500).optional().default(''),
  fallbackRefreshToken: optionalText(1000),
  authUrl: optionalUrl,
  tokenUrl: optionalUrl,
  apiBaseUrl: optionalUrl,
  sipDomain: optionalText(200),
  audience: optionalText(200),
  redirectUri: optionalUrl,
  defaultCountryCode: z.string().trim().regex(/^\d{1,4}$/, 'Country code must be 1 to 4 digits').default('91'),
  countrySid: z.string().trim().regex(/^\d{1,6}$/, 'Country ID must be a number').default('10'),
  isDefault: z.boolean().optional(),
  status: z.enum(['active', 'paused', 'suspended']).optional().default('active'),
});

const updateAccountSchema = accountSchema.partial();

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

/**
 * A Lead Drip token is a JWT. When it is signed with RS256 / RS384 / RS512 the
 * signature has a fixed length, so a token that lost characters (e.g. the
 * dashes at line ends when copied from a PDF) can be spotted before TCN
 * answers "Invalid login".
 */
const RSA_SIGNATURE_CHARS = { RS256: 342, RS384: 342, RS512: 342, PS256: 342 };
function looksComplete(token) {
  const parts = token.split('.');
  if (parts.length !== 3) return true; // not a JWT: let TCN decide
  try {
    const { alg } = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return !RSA_SIGNATURE_CHARS[alg] || parts[2].length === RSA_SIGNATURE_CHARS[alg];
  } catch (_) {
    return true;
  }
}

const dialerSettingsSchema = z.object({
  // Blank keeps the saved token. Lead Drip tokens are long JWTs (~850 chars);
  // copying from TCN's PDF adds line breaks/spaces, which a token never contains.
  token: z.string().max(8000).optional().default('')
    .transform((value) => value.replace(/\s+/g, ''))
    .refine((value) => value.length <= 4000, 'The auto dialer token is too long. Copy only the token itself.')
    .refine((value) => !value || looksComplete(value),
      'This token looks incomplete. If you copied it from a PDF, keep the dashes (-) at the end of each line: they are part of the token.'),
  backofficeUrl: optionalUrl,
  importTemplate: optionalText(40),
  scheduleTemplate: optionalText(40),
  country: optionalText(40),
  columns: optionalText(300),
});

const incomingSchema = z.object({
  source: z.enum(['sip', 'pbx', 'dialer']),
  phone: z.string().trim().max(30).optional(),
  // A call that rang while the agent was already on another call: logged as missed.
  busy: z.boolean().optional(),
});

const incomingActionSchema = z.object({
  sessionSid,
  callId: z.string().uuid().optional(),
  missed: z.boolean().optional(),
  reason: z.enum(['not_picked', 'caller_hung_up']).optional(),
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

// ── Auto dialer campaigns ────────────────────────────────────────────────────

const dialerCampaignSchema = z.object({
  name: z.string().trim().min(2, 'Enter a campaign name').max(160),
  description: optionalText(500),
});

const dialerLeadsSchema = z.object({
  leadIds: z.array(z.string().uuid()).min(1, 'Choose at least one lead').max(5000),
});

/** columnMap: { "<phone service column>": <file column number, from 0> | null } */
const dialerConfirmSchema = z.object({
  columnMap: z.record(z.string().max(80), z.number().int().min(0).max(100).nullable()),
  createLeads: z.boolean().optional().default(true),
});

const dialerContactsQuerySchema = z.object({
  status: z.enum(['waiting', 'connected', 'no_answer', 'busy', 'failed', 'blocked']).optional(),
  search: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const keypadSchema = z.object({
  sessionSid,
  digit: z.string().regex(/^[0-9*#]$/, 'Invalid key'),
});

/** Hold / resume. callLogId is our call log, so hold time can be added up. */
const holdSchema = z.object({
  sessionSid,
  callLogId: z.string().uuid().optional(),
});

const hangUpSchema = z.object({
  sessionSid,
  callSid: z.union([z.string(), z.number()]).transform((v) => String(v)).optional(),
});

const callResultSchema = z.object({
  status: z.enum(['answered', 'completed', 'no_answer', 'busy', 'failed', 'canceled', 'dropped', 'missed']).optional(),
  outcome: z.enum(['Interested', 'No Answer', 'Call Back', 'Not Interested']).optional(),
  reason: z.enum(REASON_CODES).optional(),
  endedBy: z.enum(ENDED_BY).optional(),
  sipCode: z.coerce.number().int().min(0).max(999).optional(),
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

function validateQuery(schema) {
  return (req, res, next) => {
    try {
      req.query = schema.parse(req.query);
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  validateQuery,
  accountSchema,
  updateAccountSchema,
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
  dialerCampaignSchema,
  dialerLeadsSchema,
  dialerConfirmSchema,
  dialerContactsQuerySchema,
  holdSchema,
  callResultSchema,
  validate,
};
