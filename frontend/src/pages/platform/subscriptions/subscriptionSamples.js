/**
 * Sample subscription data for the Super Admin subscription screens.
 * There is no subscription API yet; replace these with service calls when it lands.
 */

export const PLANS = [
  {
    code: 'starter',
    name: 'Starter',
    price: 29,
    seats: 10,
    blurb: 'Core CRM for small teams getting organised.',
    modules: ['Leads', 'Contacts', 'Tasks'],
  },
  {
    code: 'growth',
    name: 'Growth',
    price: 79,
    seats: 50,
    blurb: 'Pipeline, communication and reporting for scaling teams.',
    modules: ['Leads', 'Contacts', 'Tasks', 'Deals', 'Mail', 'Reports'],
    featured: true,
  },
  {
    code: 'enterprise',
    name: 'Enterprise',
    price: 149,
    seats: 250,
    blurb: 'Every module, SSO, audit retention and priority support.',
    modules: ['Leads', 'Contacts', 'Tasks', 'Deals', 'Mail', 'Reports', 'Calling', 'WhatsApp', 'Field force'],
  },
];

export const MODULE_ADDONS = [
  { code: 'calling', name: 'Calling', price: 12 },
  { code: 'whatsapp', name: 'WhatsApp', price: 9 },
  { code: 'sms', name: 'SMS', price: 6 },
  { code: 'healthcare', name: 'Healthcare', price: 18 },
  { code: 'field_force', name: 'Field force', price: 15 },
];

const day = (offset) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d.toISOString();
};

export const SUBSCRIPTIONS = [
  { id: 'SUB-1042', client: 'Acme Health', plan: 'enterprise', cycle: 'yearly', seats: 180, used: 164, status: 'active', renews_at: day(12), mrr: 26820 },
  { id: 'SUB-1038', client: 'Bluewave Retail', plan: 'growth', cycle: 'monthly', seats: 40, used: 38, status: 'active', renews_at: day(3), mrr: 3160 },
  { id: 'SUB-1035', client: 'Northwind Logistics', plan: 'growth', cycle: 'yearly', seats: 50, used: 31, status: 'active', renews_at: day(41), mrr: 3950 },
  { id: 'SUB-1031', client: 'Orbit Finance', plan: 'enterprise', cycle: 'monthly', seats: 120, used: 118, status: 'past_due', renews_at: day(-4), mrr: 17880 },
  { id: 'SUB-1027', client: 'Greenleaf Foods', plan: 'starter', cycle: 'monthly', seats: 10, used: 9, status: 'trial', renews_at: day(6), mrr: 0 },
  { id: 'SUB-1024', client: 'Helix Labs', plan: 'growth', cycle: 'monthly', seats: 25, used: 22, status: 'active', renews_at: day(19), mrr: 1975 },
  { id: 'SUB-1019', client: 'Summit Realty', plan: 'starter', cycle: 'yearly', seats: 10, used: 4, status: 'cancelled', renews_at: day(-20), mrr: 0 },
  { id: 'SUB-1016', client: 'Pioneer Schools', plan: 'growth', cycle: 'monthly', seats: 45, used: 45, status: 'active', renews_at: day(8), mrr: 3555 },
  { id: 'SUB-1011', client: 'Vertex Motors', plan: 'enterprise', cycle: 'yearly', seats: 200, used: 141, status: 'active', renews_at: day(87), mrr: 29800 },
];

export const INVOICES = [
  { id: 'INV-2024-118', client: 'Acme Health', amount: 26820, issued_at: day(-2), due_at: day(12), status: 'pending', method: 'Card •• 4242' },
  { id: 'INV-2024-117', client: 'Orbit Finance', amount: 17880, issued_at: day(-18), due_at: day(-4), status: 'overdue', method: 'Bank transfer' },
  { id: 'INV-2024-116', client: 'Bluewave Retail', amount: 3160, issued_at: day(-27), due_at: day(-13), status: 'paid', method: 'Card •• 1881' },
  { id: 'INV-2024-115', client: 'Vertex Motors', amount: 29800, issued_at: day(-31), due_at: day(-17), status: 'paid', method: 'Bank transfer' },
  { id: 'INV-2024-114', client: 'Helix Labs', amount: 1975, issued_at: day(-35), due_at: day(-21), status: 'paid', method: 'Card •• 5100' },
  { id: 'INV-2024-113', client: 'Pioneer Schools', amount: 3555, issued_at: day(-38), due_at: day(-24), status: 'failed', method: 'Card •• 0077' },
  { id: 'INV-2024-112', client: 'Northwind Logistics', amount: 3950, issued_at: day(-44), due_at: day(-30), status: 'paid', method: 'UPI' },
  { id: 'INV-2024-111', client: 'Summit Realty', amount: 290, issued_at: day(-60), due_at: day(-46), status: 'refunded', method: 'Card •• 3008' },
];

export const planByCode = (code) => PLANS.find((p) => p.code === code) || PLANS[0];

export const money = (value, currency = 'USD') =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(value) || 0);

export const shortDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const daysFromNow = (iso) => Math.round((new Date(iso) - new Date().setHours(0, 0, 0, 0)) / 86400000);
