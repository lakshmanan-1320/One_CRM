const { z } = require('zod');
const C = require('./referral.constants');

// ---------- Field helpers ----------

const requiredText = (max, label) => z.string({ required_error: `${label} is required` })
  .trim().min(1, `${label} is required`).max(max, `${label} must be ${max} characters or fewer`);

const optionalText = (max) => z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string().trim().max(max).nullable().optional()
);

const optionalUuid = z.preprocess(
  (value) => (value === '' ? null : value),
  z.string().uuid().nullable().optional()
);

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD');
const optionalDate = z.preprocess((value) => (value === '' ? null : value), dateOnly.nullable().optional());
const timeOnly = z.preprocess(
  (value) => (value === '' ? null : value),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Use the time format HH:MM').nullable().optional()
);

// Keeps a leading "+" and digits only, then requires 10–15 digits.
const mobileNumber = z.preprocess(
  (value) => (typeof value === 'string' ? value.replace(/[^\d+]/g, '') : value),
  z.string().regex(/^\+?\d{10,15}$/, 'Enter a valid mobile number')
);
const optionalMobileNumber = z.preprocess(
  (value) => {
    if (value === '' || value === undefined || value === null) return null;
    return typeof value === 'string' ? value.replace(/[^\d+]/g, '') : value;
  },
  z.string().regex(/^\+?\d{10,15}$/, 'Enter a valid mobile number').nullable().optional()
);

const optionalEmail = z.preprocess(
  (value) => (value === '' ? null : value),
  z.string().trim().email('Enter a valid email address').max(254).nullable().optional()
);

const optionalAge = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? null : Number(value)),
  z.number().int().min(0).max(150).nullable().optional()
);

const optionalBoolean = z.preprocess((value) => {
  if (typeof value === 'string') {
    const normalised = value.trim().toLowerCase();
    if (['true', 'yes', 'y', '1'].includes(normalised)) return true;
    if (['false', 'no', 'n', '0', ''].includes(normalised)) return false;
  }
  return value;
}, z.boolean().optional());

const listPaging = {
  search: optionalText(120),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional().default(50),
};

// ---------- Referrers ----------

const referrerBodySchema = z.object({
  referrerName: requiredText(200, 'Referrer name'),
  referrerType: z.enum(C.REFERRER_TYPES),
  organisationName: optionalText(200),
  mobileNumber: optionalMobileNumber,
  email: optionalEmail,
  city: optionalText(120),
  area: optionalText(160),
  registrationNumber: optionalText(100),
  relationshipOwnerUserId: optionalUuid,
  notes: optionalText(2000),
}).refine((body) => body.mobileNumber || body.email, {
  message: 'Enter a mobile number or email so the referrer can be contacted',
  path: ['mobileNumber'],
});

const referrerStatusSchema = z.object({ referrerStatus: z.enum(C.REFERRER_STATUSES) });

const referrerListQuerySchema = z.object({
  ...listPaging,
  referrerType: z.enum(C.REFERRER_TYPES).optional(),
  referrerStatus: z.enum(C.REFERRER_STATUSES).optional(),
  city: optionalText(120),
  relationshipOwnerUserId: optionalUuid,
});

// ---------- Referrals ----------

const referralCreateSchema = z.object({
  referrerId: z.string().uuid('Choose a referrer'),
  patientName: requiredText(200, 'Patient name'),
  mobileNumber,
  age: optionalAge,
  gender: z.enum(C.GENDERS).nullable().optional(),
  serviceCategory: z.enum(C.SERVICE_CATEGORIES),
  referralPriority: z.enum(C.PRIORITIES).optional().default('routine'),
  referralDate: optionalDate,
  referralNotes: optionalText(2000),
  assignedToUserId: optionalUuid,
  patientId: optionalUuid,
});

const referralUpdateSchema = z.object({
  patientName: requiredText(200, 'Patient name'),
  mobileNumber,
  age: optionalAge,
  gender: z.enum(C.GENDERS).nullable().optional(),
  serviceCategory: z.enum(C.SERVICE_CATEGORIES),
  referralPriority: z.enum(C.PRIORITIES),
  referralDate: dateOnly,
  referralNotes: optionalText(2000),
  assignedToUserId: optionalUuid,
});

const referralStatusSchema = z.object({
  referralStatus: z.enum(C.REFERRAL_STATUSES),
  closedReason: z.enum(C.CLOSED_REASONS).optional(),
  closedRemarks: optionalText(1000),
  changeNote: optionalText(1000),
}).refine((body) => body.referralStatus !== 'closed' || body.closedReason, {
  message: 'Choose why this referral is being closed',
  path: ['closedReason'],
});

const referralLinkPatientSchema = z.object({ patientId: z.string().uuid('Choose a patient') });

const referralFollowUpSchema = z.object({
  scheduledAt: z.string().datetime({ offset: true, message: 'Enter a valid follow-up date and time' }),
  channel: z.enum(['call', 'whatsapp', 'email', 'sms', 'visit']).optional().default('call'),
  priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
  notes: optionalText(1000),
  ownerUserId: optionalUuid,
});

const referralOutcomeSharedSchema = z.object({ outcomeShared: z.boolean() });

const referralActiveSchema = z.object({ isActive: z.boolean() });

const referralListQuerySchema = z.object({
  ...listPaging,
  referralStatus: z.enum(C.REFERRAL_STATUSES).optional(),
  referralSource: z.enum(C.REFERRAL_SOURCES).optional(),
  serviceCategory: z.enum(C.SERVICE_CATEGORIES).optional(),
  referrerId: optionalUuid,
  eyeCampId: optionalUuid,
  assignedToUserId: optionalUuid,
  from: optionalDate,
  to: optionalDate,
  includeInactive: optionalBoolean,
}).refine((query) => !query.from || !query.to || query.from <= query.to, {
  message: 'From date must not be after the to date',
  path: ['from'],
});

// ---------- Eye camps ----------

const eyeCampBodySchema = z.object({
  campName: requiredText(200, 'Camp name'),
  campType: z.enum(C.EYE_CAMP_TYPES),
  partnerReferrerId: optionalUuid,
  partnerOrganisationName: optionalText(200),
  venueName: requiredText(200, 'Venue'),
  venueAddress: optionalText(1000),
  city: optionalText(120),
  campDate: dateOnly,
  startTime: timeOnly,
  endTime: timeOnly,
  coordinatorUserId: optionalUuid,
  targetRegistrations: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : Number(value)),
    z.number().int().positive().nullable().optional()
  ),
  campCost: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? 0 : Number(value)),
    z.number().min(0).max(9999999999)
  ),
  notes: optionalText(2000),
}).refine((body) => !body.startTime || !body.endTime || body.endTime > body.startTime, {
  message: 'End time must be after the start time',
  path: ['endTime'],
});

const eyeCampStatusSchema = z.object({
  campStatus: z.enum(C.EYE_CAMP_STATUSES),
  cancellationReason: optionalText(1000),
}).refine((body) => body.campStatus !== 'cancelled' || body.cancellationReason, {
  message: 'Enter why the camp was cancelled',
  path: ['cancellationReason'],
});

const eyeCampStaffSchema = z.object({
  staff: z.array(z.object({
    userId: optionalUuid,
    doctorId: optionalUuid,
    staffRole: z.enum(C.EYE_CAMP_STAFF_ROLES),
  }).refine((member) => member.userId || member.doctorId, {
    message: 'Choose a staff member or doctor',
  })).max(100),
});

const eyeCampListQuerySchema = z.object({
  ...listPaging,
  campStatus: z.enum(C.EYE_CAMP_STATUSES).optional(),
  campType: z.enum(C.EYE_CAMP_TYPES).optional(),
  coordinatorUserId: optionalUuid,
  from: optionalDate,
  to: optionalDate,
});

const campRegistrationShape = {
  attendeeName: requiredText(200, 'Attendee name'),
  age: optionalAge,
  gender: z.enum(C.GENDERS).nullable().optional(),
  mobileNumber: optionalMobileNumber,
  area: optionalText(160),
  guardianName: optionalText(200),
  guardianMobileNumber: optionalMobileNumber,
  contactConsent: optionalBoolean.default(false),
  screeningCompleted: optionalBoolean.default(false),
  hospitalVisitAdvised: optionalBoolean.default(false),
  advisedServiceCategory: z.preprocess(
    (value) => (value === '' ? null : value),
    z.enum(C.SERVICE_CATEGORIES).nullable().optional()
  ),
  advicePriority: z.preprocess(
    (value) => (value === '' || value === undefined || value === null ? 'routine' : value),
    z.enum(C.PRIORITIES)
  ),
  registrationRemarks: optionalText(1000),
};

function refineCampRegistration(schema) {
  return schema
    .refine((body) => body.age == null || body.age >= 18 || body.guardianName, {
      message: 'Enter a parent or guardian name for attendees under 18',
      path: ['guardianName'],
    })
    .refine((body) => !body.hospitalVisitAdvised || body.advisedServiceCategory, {
      message: 'Choose the service the attendee was advised to visit for',
      path: ['advisedServiceCategory'],
    })
    .refine((body) => !body.contactConsent || body.mobileNumber || body.guardianMobileNumber, {
      message: 'Enter a mobile number to contact this attendee',
      path: ['mobileNumber'],
    });
}

const campRegistrationSchema = refineCampRegistration(z.object(campRegistrationShape));

const campRegistrationImportSchema = z.object({
  registrations: z.array(z.record(z.any())).min(1, 'Add at least one attendee').max(C.MAX_CAMP_IMPORT_ROWS,
    `Import up to ${C.MAX_CAMP_IMPORT_ROWS} attendees at a time`),
});

const campRegistrationListQuerySchema = z.object({
  ...listPaging,
  hospitalVisitAdvised: optionalBoolean,
  contactConsent: optionalBoolean,
});

// ---------- Reports ----------

const reportQuerySchema = z.object({
  from: optionalDate,
  to: optionalDate,
  serviceCategory: z.enum(C.SERVICE_CATEGORIES).optional(),
  referrerType: z.enum(C.REFERRER_TYPES).optional(),
  format: z.enum(['json', 'csv']).optional().default('json'),
}).refine((query) => !query.from || !query.to || query.from <= query.to, {
  message: 'From date must not be after the to date',
  path: ['from'],
});

// ---------- Middleware ----------

function validate(schema) {
  return (req, res, next) => {
    try {
      req.body = schema.parse(req.body || {});
      next();
    } catch (err) {
      next(err);
    }
  };
}

function validateQuery(schema) {
  return (req, res, next) => {
    try {
      req.query = schema.parse(req.query || {});
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  referrerBodySchema,
  referrerStatusSchema,
  referrerListQuerySchema,
  referralCreateSchema,
  referralUpdateSchema,
  referralStatusSchema,
  referralLinkPatientSchema,
  referralFollowUpSchema,
  referralOutcomeSharedSchema,
  referralActiveSchema,
  referralListQuerySchema,
  eyeCampBodySchema,
  eyeCampStatusSchema,
  eyeCampStaffSchema,
  eyeCampListQuerySchema,
  campRegistrationSchema,
  campRegistrationImportSchema,
  campRegistrationListQuerySchema,
  reportQuerySchema,
  validate,
  validateQuery,
};
