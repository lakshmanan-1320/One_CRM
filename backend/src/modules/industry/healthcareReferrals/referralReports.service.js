/**
 * "Referral & camp ROI" reports: referrer performance, eye camp performance,
 * referrals waiting for first contact, and trends.
 */

const referralReportsRepository = require('./referralReports.repository');
const { FIRST_CONTACT_ALERT_HOURS, INACTIVE_REFERRER_DAYS } = require('./referral.constants');
const { percentage, divideMoney, toCsv } = require('./referral.helpers');

function withConversionRates(row) {
  return {
    ...row,
    contactRate: percentage(row.contacted, row.total_referrals),
    visitRate: percentage(row.visited, row.total_referrals),
    surgeryRate: percentage(row.surgery_done, row.total_referrals),
  };
}

async function getSummary(auth, filters) {
  const summary = await referralReportsRepository.getReferralSummary(auth, filters);
  return withConversionRates(summary);
}

async function getReferrerPerformance(auth, filters) {
  const rows = await referralReportsRepository.getReferrerPerformance(auth, filters, INACTIVE_REFERRER_DAYS);
  return {
    inactiveAfterDays: INACTIVE_REFERRER_DAYS,
    rows: rows.map(withConversionRates),
  };
}

async function getEyeCampPerformance(auth, filters) {
  const rows = await referralReportsRepository.getEyeCampPerformance(auth, filters);
  return rows.map((row) => ({
    ...row,
    advisedRate: percentage(row.hospital_visit_advised, row.registrations),
    hospitalVisitRate: percentage(row.visited, row.hospital_visit_advised),
    surgeryRate: percentage(row.surgery_done, row.hospital_visit_advised),
    costPerRegistration: divideMoney(row.camp_cost, row.registrations),
    costPerHospitalVisit: divideMoney(row.camp_cost, row.visited),
    costPerSurgery: divideMoney(row.camp_cost, row.surgery_done),
  }));
}

async function getPendingFirstContact(auth, visibility) {
  const rows = await referralReportsRepository.getPendingFirstContact(auth, {
    referrerHours: FIRST_CONTACT_ALERT_HOURS.referrer,
    eyeCampHours: FIRST_CONTACT_ALERT_HOURS.eye_camp,
  }, visibility);
  return { thresholdsInHours: FIRST_CONTACT_ALERT_HOURS, rows };
}

async function getTrend(auth, filters) {
  const trend = await referralReportsRepository.getReferralTrend(auth, filters);
  return { ...trend, byServiceCategory: trend.byServiceCategory.map(withConversionRates) };
}

// ---------- CSV exports ----------

const REFERRER_CSV_COLUMNS = [
  ['Referrer ID', 'referrer_code'], ['Referrer', 'referrer_name'], ['Type', 'referrer_type'],
  ['Organisation', 'organisation_name'], ['City', 'city'], ['Relationship owner', 'relationship_owner_name'],
  ['Referrals', 'total_referrals'], ['Contacted', 'contacted'], ['Appointment booked', 'appointment_booked'],
  ['Visited', 'visited'], ['Surgery advised', 'surgery_advised'], ['Surgery done', 'surgery_done'],
  ['Closed', 'closed'], ['Visit rate %', 'visitRate'], ['Surgery rate %', 'surgeryRate'],
  ['Consultation revenue', 'consultation_revenue'], ['Last referral', 'last_referral_date'],
  ['Inactive', 'is_inactive_referrer'],
];

const EYE_CAMP_CSV_COLUMNS = [
  ['Camp ID', 'eye_camp_code'], ['Camp', 'camp_name'], ['Type', 'camp_type'], ['Date', 'camp_date'],
  ['City', 'city'], ['Status', 'camp_status'], ['Coordinator', 'coordinator_name'],
  ['Registrations', 'registrations'], ['Screened', 'screened'], ['Advised hospital visit', 'hospital_visit_advised'],
  ['Consented to contact', 'consented'], ['Contacted', 'contacted'], ['Appointment booked', 'appointment_booked'],
  ['Visited', 'visited'], ['Surgery done', 'surgery_done'], ['Hospital visit rate %', 'hospitalVisitRate'],
  ['Camp cost', 'camp_cost'], ['Cost per registration', 'costPerRegistration'],
  ['Cost per surgery', 'costPerSurgery'], ['Consultation revenue', 'consultation_revenue'],
];

const PENDING_CSV_COLUMNS = [
  ['Referral ID', 'referral_code'], ['Source', 'referral_source'], ['Patient', 'patient_name'],
  ['Mobile', 'mobile_number'], ['Service', 'service_category'], ['Priority', 'referral_priority'],
  ['Referral date', 'referral_date'], ['Hours waiting', 'hours_waiting'], ['Referrer', 'referrer_name'],
  ['Eye camp', 'camp_name'], ['Coordinator', 'assigned_to_name'],
];

function referrerPerformanceCsv(report) {
  return toCsv(report.rows, REFERRER_CSV_COLUMNS);
}

function eyeCampPerformanceCsv(rows) {
  return toCsv(rows, EYE_CAMP_CSV_COLUMNS);
}

function pendingFirstContactCsv(report) {
  return toCsv(report.rows, PENDING_CSV_COLUMNS);
}

module.exports = {
  getSummary,
  getReferrerPerformance,
  getEyeCampPerformance,
  getPendingFirstContact,
  getTrend,
  referrerPerformanceCsv,
  eyeCampPerformanceCsv,
  pendingFirstContactCsv,
};
