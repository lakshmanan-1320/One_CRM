const referralReportsService = require('./referralReports.service');
const { REFERRAL_VISIBILITY_COLUMN } = require('./referrals.repository');
const { visibleOwnerSql } = require('../../../common/middlewares/permissions');
const { ok } = require('../../../common/utils/http');

function sendCsv(res, fileName, csv) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  // BOM so Excel opens the file as UTF-8.
  return res.status(200).send(`﻿${csv}`);
}

function reportDate() {
  return new Date().toISOString().slice(0, 10);
}

async function getSummary(req, res, next) {
  try {
    return ok(res, await referralReportsService.getSummary(req.auth, req.query));
  } catch (err) { return next(err); }
}

async function getReferrerPerformance(req, res, next) {
  try {
    const report = await referralReportsService.getReferrerPerformance(req.auth, req.query);
    if (req.query.format === 'csv') {
      return sendCsv(res, `referrer-performance-${reportDate()}.csv`, referralReportsService.referrerPerformanceCsv(report));
    }
    return ok(res, report);
  } catch (err) { return next(err); }
}

async function getEyeCampPerformance(req, res, next) {
  try {
    const rows = await referralReportsService.getEyeCampPerformance(req.auth, req.query);
    if (req.query.format === 'csv') {
      return sendCsv(res, `eye-camp-performance-${reportDate()}.csv`, referralReportsService.eyeCampPerformanceCsv(rows));
    }
    return ok(res, rows);
  } catch (err) { return next(err); }
}

async function getPendingFirstContact(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, REFERRAL_VISIBILITY_COLUMN, [], 1);
    const report = await referralReportsService.getPendingFirstContact(req.auth, visibility);
    if (req.query.format === 'csv') {
      return sendCsv(res, `referrals-awaiting-contact-${reportDate()}.csv`, referralReportsService.pendingFirstContactCsv(report));
    }
    return ok(res, report);
  } catch (err) { return next(err); }
}

async function getTrend(req, res, next) {
  try {
    return ok(res, await referralReportsService.getTrend(req.auth, req.query));
  } catch (err) { return next(err); }
}

module.exports = {
  getSummary,
  getReferrerPerformance,
  getEyeCampPerformance,
  getPendingFirstContact,
  getTrend,
};
