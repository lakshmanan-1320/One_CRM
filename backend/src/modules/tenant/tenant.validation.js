const { z } = require('zod');
const ApiError = require('../../common/errors/ApiError');

/**
 * Company Profile fields a Client Admin may change. Everything else on the
 * company record (name, code, industry, domain, timezone, currency, status,
 * plan/modules) is managed by the Super Admin only.
 */
const COMPANY_EDITABLE_FIELDS = Object.freeze([
  'company_email',
  'company_phone',
  'website',
  'address',
  'city',
  'state',
  'postal_code',
  'country',
]);

/** My Profile fields any client user may change on their own account. */
const MY_PROFILE_EDITABLE_FIELDS = Object.freeze(['user_name', 'mobile']);

const phone = z
  .string()
  .trim()
  .min(5, 'Phone number is too short')
  .max(50)
  .regex(/^[0-9+()\-.\s]+$/, 'Phone number can only contain digits, spaces and + ( ) - .');

const updateCompanyProfileSchema = z.object({
  company_email: z.string().trim().email('Enter a valid company email').max(255).optional(),
  company_phone: phone.optional(),
  website: z
    .string()
    .trim()
    .max(255)
    .refine((v) => v === '' || /^https?:\/\/[^\s]+\.[^\s]+$/i.test(v), 'Website must start with http:// or https://')
    .optional(),
  address: z.string().trim().max(1000).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postal_code: z.string().trim().max(30).optional(),
  country: z.string().trim().min(2, 'Country is required').max(100).optional(),
});

const updateMyProfileSchema = z.object({
  user_name: z.string().trim().min(2, 'Name must be at least 2 characters').max(160).optional(),
  mobile: z.union([phone, z.literal('')]).nullable().optional(),
});

const logoUploadSchema = z.object({
  file_name: z.string().trim().min(1, 'File name is required').max(255),
  file_type: z.string().max(100).optional(),
  file_content_base64: z.string().min(1, 'Logo file is required'),
});

/**
 * Rejects any field outside `allowed` BEFORE validation (which would silently
 * strip it). Protects the API even when someone sends extra fields by hand.
 */
function onlyFields(allowed, message) {
  return (req, res, next) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
    if (!body) return next(ApiError.badRequest('Request body must be a JSON object.', 'INVALID_BODY'));
    const rejected = Object.keys(body).filter((key) => !allowed.includes(key));
    if (rejected.length) {
      return next(ApiError.forbidden(`${message} Not allowed: ${rejected.join(', ')}.`, 'FIELD_NOT_EDITABLE', { fields: rejected }));
    }
    if (!Object.keys(body).length) return next(ApiError.badRequest('Nothing to update.', 'EMPTY_UPDATE'));
    return next();
  };
}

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
  COMPANY_EDITABLE_FIELDS,
  MY_PROFILE_EDITABLE_FIELDS,
  updateCompanyProfileSchema,
  updateMyProfileSchema,
  logoUploadSchema,
  onlyFields,
  validate,
};
