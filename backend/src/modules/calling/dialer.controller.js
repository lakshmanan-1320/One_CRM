/**
 * src/modules/calling/dialer.controller.js
 *
 * HTTP handlers for the auto dialer (Communication -> Auto Dialer), mounted on
 * the calling workspace router under /dialer.
 */

const multer = require('multer');
const dialerService = require('./dialer.service');
const ApiError = require('../../common/errors/ApiError');
const { asyncHandler: handle, ok, created } = require('../../common/utils/http');

const tenantId = (req) => req.auth.tenantId;
const userId = (req) => req.auth.userId;

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** One Excel/CSV file in memory (field "file"), at most 5 MB. */
const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    const ok = /\.(xlsx|csv)$/i.test(file.originalname || '');
    cb(ok ? null : ApiError.badRequest('Please upload an Excel (.xlsx) or CSV (.csv) file.', 'DIALER_FILE_TYPE'), ok);
  },
}).single('file');

/** multer errors (file too big ...) as normal API errors. */
function readFile(req, res, next) {
  uploadMiddleware(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(ApiError.badRequest('The file is larger than 5 MB.', 'DIALER_FILE_TOO_LARGE'));
    if (err instanceof ApiError) return next(err);
    return next(ApiError.badRequest('The file could not be uploaded.', 'DIALER_FILE_UPLOAD'));
  });
}

const getSetup = handle(async (req, res) => ok(res, await dialerService.getSetup(tenantId(req))));
const listCampaigns = handle(async (req, res) => ok(res, await dialerService.listCampaigns(req.tenantPool)));
const createCampaign = handle(async (req, res) =>
  created(res, await dialerService.createCampaign(tenantId(req), req.tenantPool, userId(req), req.body)));
const getCampaign = handle(async (req, res) => ok(res, await dialerService.getCampaign(req.tenantPool, req.params.campaignId)));
const archiveCampaign = handle(async (req, res) =>
  ok(res, await dialerService.archiveCampaign(req.tenantPool, req.params.campaignId)));
const listContacts = handle(async (req, res) =>
  ok(res, await dialerService.listContacts(req.tenantPool, req.params.campaignId, req.query)));
const readUploadFile = handle(async (req, res) =>
  created(res, await dialerService.readUploadFile(tenantId(req), req.tenantPool, userId(req), req.params.campaignId, req.file)));
const confirmUpload = handle(async (req, res) =>
  ok(res, await dialerService.confirmUpload(tenantId(req), req.tenantPool, req.params.campaignId, req.params.uploadId, req.body)));
const addLeads = handle(async (req, res) =>
  created(res, await dialerService.addLeads(tenantId(req), req.tenantPool, userId(req), req.params.campaignId, req.body)));
const addLeadsToNewCampaign = handle(async (req, res) =>
  created(res, await dialerService.addLeadsToNewCampaign(tenantId(req), req.tenantPool, userId(req), req.body)));
const exportContacts = handle(async (req, res) => {
  const { fileName, csv } = await dialerService.exportContacts(req.tenantPool, req.params.campaignId);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  return res.send(`﻿${csv}`);
});

module.exports = {
  readFile,
  getSetup,
  listCampaigns,
  createCampaign,
  getCampaign,
  archiveCampaign,
  listContacts,
  readUploadFile,
  confirmUpload,
  addLeads,
  addLeadsToNewCampaign,
  exportContacts,
};
