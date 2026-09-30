const { z } = require('zod');

const phoneRegex = /^\+?[0-9\s\-()]{7,25}$/;
const companyCodeRegex = /^[A-Za-z0-9_-]+$/;
const domainRegex =
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

const createClientSchema = z.object({
  company_name: z
    .string({ required_error: 'company_name is required' })
    .trim()
    .min(2, 'company_name must be at least 2 characters')
    .max(200),

  company_code: z
    .string({ required_error: 'company_code is required' })
    .trim()
    .min(2, 'company_code must be at least 2 characters')
    .max(80)
    .regex(
      companyCodeRegex,
      'company_code must only contain alphanumeric characters, dashes, and underscores'
    ),

  industry: z
    .string({ required_error: 'industry is required' })
    .trim()
    .min(2, 'industry must be at least 2 characters')
    .max(100),

  company_email: z
    .string({ required_error: 'company_email is required' })
    .trim()
    .toLowerCase()
    .email('Invalid company_email format'),

  company_phone: z
    .string({ required_error: 'company_phone is required' })
    .trim()
    .regex(phoneRegex, 'Invalid company_phone format'),

  website: z
    .string()
    .trim()
    .url('Invalid website URL')
    .optional()
    .nullable()
    .or(z.literal('')),

  country: z
    .string({ required_error: 'country is required' })
    .trim()
    .min(2, 'country must be at least 2 characters')
    .max(100),

  state: z.string().trim().max(100).optional().nullable().or(z.literal('')),
  city: z.string().trim().max(100).optional().nullable().or(z.literal('')),
  address: z.string().trim().max(300).optional().nullable().or(z.literal('')),
  postal_code: z.string().trim().max(20).optional().nullable().or(z.literal('')),

  timezone: z
    .string({ required_error: 'timezone is required' })
    .trim()
    .min(2)
    .max(80),

  currency: z
    .string({ required_error: 'currency is required' })
    .trim()
    .toUpperCase()
    .length(3, 'currency must be a 3-letter code (e.g. INR)'),

  domain: z
    .string({ required_error: 'domain is required' })
    .trim()
    .toLowerCase()
    .regex(domainRegex, 'Invalid domain format (e.g. abc.yourcrm.com)'),

  admin_first_name: z
    .string({ required_error: 'admin_first_name is required' })
    .trim()
    .min(1, 'admin_first_name is required')
    .max(100),

  admin_last_name: z
    .string()
    .trim()
    .max(100)
    .optional()
    .nullable()
    .or(z.literal('')),

  admin_email: z
    .string({ required_error: 'admin_email is required' })
    .trim()
    .toLowerCase()
    .email('Invalid admin_email format'),

  admin_phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Invalid admin_phone format')
    .optional()
    .nullable()
    .or(z.literal('')),

  admin_password: z
    .string({ required_error: 'admin_password is required' })
    .min(8, 'admin_password must be at least 8 characters long'),
});

const updateClientSchema = z.object({
  company_name: z.string().trim().min(2).max(200).optional(),

  company_code: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(companyCodeRegex, 'Invalid company_code format')
    .optional(),

  industry: z.string().trim().min(2).max(100).optional(),

  company_email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid company_email format')
    .optional(),

  company_phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Invalid company_phone format')
    .optional(),

  website: z.string().trim().optional().nullable().or(z.literal('')),

  country: z.string().trim().min(2).max(100).optional(),
  state: z.string().trim().max(100).optional().nullable().or(z.literal('')),
  city: z.string().trim().max(100).optional().nullable().or(z.literal('')),
  address: z.string().trim().max(300).optional().nullable().or(z.literal('')),
  postal_code: z.string().trim().max(20).optional().nullable().or(z.literal('')),

  timezone: z.string().trim().min(2).max(80).optional(),

  currency: z
    .string()
    .trim()
    .toUpperCase()
    .length(3, 'currency must be a 3-letter code')
    .optional(),

  tenant_status: z
    .enum(['PROVISIONING', 'ACTIVE', 'SUSPENDED', 'DISABLED', 'FAILED'])
    .optional(),

  domain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(domainRegex, 'Invalid domain format')
    .optional(),

  admin_first_name: z.string().trim().min(1).max(100).optional().nullable(),

  admin_last_name: z
    .string()
    .trim()
    .max(100)
    .optional()
    .nullable()
    .or(z.literal('')),

  admin_email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid admin_email format')
    .optional()
    .nullable(),

  admin_phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Invalid admin_phone format')
    .optional()
    .nullable()
    .or(z.literal('')),

  admin_password: z
    .string()
    .min(8, 'admin_password must be at least 8 characters long')
    .optional()
    .nullable()
    .or(z.literal('')),
});

const updateClientStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'inactive']),
});

const createPlanSchema = z.object({
  name: z.string(),
  code: z.string(),
  price: z.number().nonnegative(),
  billingCycle: z.string().default('monthly'),
  userLimit: z.number().int().positive().nullable().optional(),
  storageLimitMb: z.number().int().positive().nullable().optional(),
  moduleAccess: z.record(z.any()).optional(),
  limits: z.record(z.any()).optional(),
});

const createModuleSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  moduleType: z.string().min(1).default('industry'),
  configuration: z.record(z.any()).optional(),
});

const updateClientModulesSchema = z.object({
  features: z.array(
    z.object({
      featureCode: z.string(),
      enabled: z.boolean(),
      configuration: z.record(z.any()).optional(),
    })
  ),
});

const updateGeneralSettingsSchema = z
  .object({
    platform_name: z.string().trim().min(2).max(100),
    support_email: z.string().trim().email(),
    default_timezone: z.string().trim().min(2).max(80),
    maintenance_mode: z.boolean(),
  })
  .strict();

const createPlatformUserSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
  role: z.enum(['super_admin', 'admin', 'manager', 'employee']),
});

const updatePlatformUserSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200).optional(),
  role: z.enum(['super_admin', 'admin', 'manager', 'employee']),
});

const updatePlatformUserStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

function validate(schema) {
  return (req, res, next) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err.name === 'ZodError' || Array.isArray(err.issues)) {
        const issues = err.issues || err.errors || [];

        const message =
          issues
            .map(
              (e) =>
                `${e.path?.join('.') || 'field'}: ${e.message}`
            )
            .join(', ') || 'Validation error';

        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message,
            details: issues,
          },
        });
      }

      next(err);
    }
  };
}

const departmentCodeRegex = /^[a-z0-9_-]+$/;

const createDepartmentSchema = z.object({
  department_name: z
    .string({ required_error: 'department_name is required' })
    .trim()
    .min(2, 'department_name must be at least 2 characters')
    .max(100, 'department_name must be at most 100 characters'),

  department_code: z
    .string({ required_error: 'department_code is required' })
    .trim()
    .min(2, 'department_code must be at least 2 characters')
    .max(60, 'department_code must be at most 60 characters')
    .regex(
      departmentCodeRegex,
      'department_code must only contain lowercase alphanumeric characters, dashes, and underscores'
    ),

  description: z
    .string()
    .trim()
    .max(500, 'description must be at most 500 characters')
    .optional()
    .nullable(),

  is_active: z.boolean().optional().default(true),
});

const updateDepartmentSchema = z.object({
  department_name: z
    .string()
    .trim()
    .min(2, 'department_name must be at least 2 characters')
    .max(100, 'department_name must be at most 100 characters')
    .optional(),

  department_code: z
    .string()
    .trim()
    .min(2, 'department_code must be at least 2 characters')
    .max(60, 'department_code must be at most 60 characters')
    .regex(
      departmentCodeRegex,
      'department_code must only contain lowercase alphanumeric characters, dashes, and underscores'
    )
    .optional(),

  description: z
    .string()
    .trim()
    .max(500, 'description must be at most 500 characters')
    .optional()
    .nullable(),

  is_active: z.boolean().optional(),
});

const updateDepartmentStatusSchema = z.object({
  is_active: z.boolean({ required_error: 'is_active is required' }),
});

module.exports = {
  createModuleSchema,
  createClientSchema,
  updateClientSchema,
  updateClientStatusSchema,
  createPlanSchema,
  updateClientModulesSchema,
  createPlatformUserSchema,
  updatePlatformUserSchema,
  updatePlatformUserStatusSchema,
  updateGeneralSettingsSchema,
  createDepartmentSchema,
  updateDepartmentSchema,
  updateDepartmentStatusSchema,
  validate,
};