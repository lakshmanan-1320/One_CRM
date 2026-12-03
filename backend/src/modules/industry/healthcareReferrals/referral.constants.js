/**
 * Shared values for Referral & Eye Camp Tracking.
 * The database CHECK constraints in
 * migrations/tenant/core/120_healthcare_referrals_eye_camps.sql use the same lists.
 */

const MODULE_CODES = {
  REFERRAL_TRACKING: 'hc_referral_tracking',
  REFERRERS: 'hc_referrers',
  REFERRALS: 'hc_referrals',
  REFERRAL_REPORTS: 'hc_referral_reports',
  EYE_CAMPS: 'hc_ophthalmology_eye_camps',
};

const MENU_KEY = 'healthcare_crm';

const SUBMENU_KEYS = {
  REFERRERS: 'referrers',
  REFERRALS: 'referrals',
  REFERRAL_REPORTS: 'referral-reports',
  EYE_CAMPS: 'ophthalmology-eye-camps',
};

const AUDIT_MODULE = 'healthcare_referrals';

const REFERRER_TYPES = ['optometrist', 'general_physician', 'ophthalmologist', 'optical_store', 'hospital', 'ngo', 'other'];
const REFERRER_STATUSES = ['active', 'inactive'];

const SERVICE_CATEGORIES = [
  'cataract', 'refractive_lasik', 'retina', 'glaucoma', 'cornea',
  'paediatric', 'oculoplasty', 'optical', 'general_eye_care',
];
const PRIORITIES = ['routine', 'urgent'];
const GENDERS = ['Male', 'Female', 'Other'];

const REFERRAL_SOURCES = ['referrer', 'eye_camp'];
const REFERRAL_STATUSES = [
  'received', 'contacted', 'appointment_booked', 'visited',
  'surgery_advised', 'surgery_done', 'closed',
];
const CLOSED_REASONS = ['not_interested', 'unreachable', 'treated_elsewhere', 'not_eligible', 'duplicate', 'other'];

// Forward-only pipeline. "closed" is allowed from any open step.
// Booking can be skipped (walk-in visit) but a visit is required before
// surgery is advised or done.
const ALLOWED_STATUS_TRANSITIONS = {
  received: ['contacted', 'appointment_booked', 'visited', 'closed'],
  contacted: ['appointment_booked', 'visited', 'closed'],
  appointment_booked: ['visited', 'closed'],
  visited: ['surgery_advised', 'closed'],
  surgery_advised: ['surgery_done', 'closed'],
  surgery_done: [],
  closed: [],
};

// Column stamped with the time a referral reaches each status.
const STATUS_TIMESTAMP_COLUMNS = {
  contacted: 'contacted_at',
  appointment_booked: 'appointment_booked_at',
  visited: 'visited_at',
  surgery_advised: 'surgery_advised_at',
  surgery_done: 'surgery_done_at',
  closed: 'closed_at',
};

const OPEN_REFERRAL_STATUSES = ['received', 'contacted', 'appointment_booked', 'visited', 'surgery_advised'];

const EYE_CAMP_TYPES = [
  'general_screening', 'cataract_screening', 'diabetic_eye_screening',
  'school_screening', 'corporate_screening', 'community_outreach',
];
const EYE_CAMP_STATUSES = ['planned', 'ongoing', 'completed', 'cancelled'];
const ALLOWED_CAMP_STATUS_TRANSITIONS = {
  planned: ['ongoing', 'completed', 'cancelled'],
  ongoing: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};
const EYE_CAMP_STAFF_ROLES = ['coordinator', 'doctor', 'optometrist', 'counsellor', 'volunteer', 'other'];

// Lead source codes seeded in lead_sources.
const LEAD_SOURCE_CODES = { referrer: 'referral', eye_camp: 'eye_camp' };

// Hours a new referral may wait before the coordinator is alerted.
const FIRST_CONTACT_ALERT_HOURS = { referrer: 24, eye_camp: 48 };

// A referrer with no referral in this many days is reported as inactive.
const INACTIVE_REFERRER_DAYS = 60;

const MAX_CAMP_IMPORT_ROWS = 1000;

module.exports = {
  MODULE_CODES,
  MENU_KEY,
  SUBMENU_KEYS,
  AUDIT_MODULE,
  REFERRER_TYPES,
  REFERRER_STATUSES,
  SERVICE_CATEGORIES,
  PRIORITIES,
  GENDERS,
  REFERRAL_SOURCES,
  REFERRAL_STATUSES,
  CLOSED_REASONS,
  ALLOWED_STATUS_TRANSITIONS,
  STATUS_TIMESTAMP_COLUMNS,
  OPEN_REFERRAL_STATUSES,
  EYE_CAMP_TYPES,
  EYE_CAMP_STATUSES,
  ALLOWED_CAMP_STATUS_TRANSITIONS,
  EYE_CAMP_STAFF_ROLES,
  LEAD_SOURCE_CODES,
  FIRST_CONTACT_ALERT_HOURS,
  INACTIVE_REFERRER_DAYS,
  MAX_CAMP_IMPORT_ROWS,
};
