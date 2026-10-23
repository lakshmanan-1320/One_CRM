const { z } = require('zod');

const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const optionalEmail = z.string().trim().toLowerCase().email('Enter a valid email address').or(z.literal(''));
const httpUrl = z
  .string()
  .trim()
  .url('Enter a full URL, e.g. https://admin.example.com')
  .refine((v) => /^https?:\/\//i.test(v), 'URL must start with http:// or https://');

const fields = {
  enabled: z.boolean(),
  host: z.string().trim().max(253).refine((v) => v === '' || HOSTNAME.test(v), 'Enter a valid SMTP host name'),
  port: z.coerce.number().int().min(1).max(65535),
  encryption: z.enum(['ssl', 'starttls', 'none']),
  username: z.string().trim().max(320),
  from_address: optionalEmail,
  from_name: z.string().trim().max(120),
  redirect_to: optionalEmail,
  platform_app_url: httpUrl,
  client_portal_protocol: z.enum(['http', 'https']),
  client_portal_port: z.string().trim().regex(/^(\d{1,5})?$/, 'Port must be a number or empty'),
};

// Password is write-only: omitted/blank keeps the saved one.
const secretFields = {
  password: z.string().max(500).optional(),
  clear_password: z.boolean().optional(),
};

const saveEmailSettingsSchema = z.object({ ...fields, ...secretFields }).strict();

// Test actions may use unsaved form values.
const testConnectionSchema = z.object({ settings: z.object({ ...fields, ...secretFields }).partial().strict().optional() }).strict();

const testEmailSchema = z
  .object({
    to: z.string().trim().toLowerCase().email('Enter a valid recipient address'),
    settings: z.object({ ...fields, ...secretFields }).partial().strict().optional(),
  })
  .strict();

module.exports = { saveEmailSettingsSchema, testConnectionSchema, testEmailSchema };
