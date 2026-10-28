/**
 * frontend/src/features/sms/services/smsSetupService.js
 *
 * Super Admin SMS setup API: one SMS account per company plus its templates.
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

const unwrap = (response) => response.data?.data ?? response.data;
const P = ENDPOINTS.PLATFORM;

/** @returns {Promise<{ providers: Array, variableSources: Array }>} */
export async function getOptions() {
  return unwrap(await axiosClient.get(P.SMS_OPTIONS));
}

/** Companies with the SMS module turned on, with their setup status. */
export async function listTenants() {
  return unwrap(await axiosClient.get(P.SMS_TENANTS));
}

/** @returns {Promise<{ tenant, smsEnabled, config, templates }>} */
export async function getTenantSetup(tenantId) {
  return unwrap(await axiosClient.get(P.SMS_TENANT(tenantId)));
}

/**
 * Saves and checks the account. A blank `authKey` keeps the saved one.
 * @returns {Promise<{ config, check: { ok: boolean, message: string|null } }>}
 */
export async function saveConfig(tenantId, config) {
  return unwrap(await axiosClient.put(P.SMS_CONFIG(tenantId), config));
}

export async function recheckConfig(tenantId) {
  return unwrap(await axiosClient.post(P.SMS_CONFIG_RECHECK(tenantId)));
}

export async function setPaused(tenantId, paused) {
  return unwrap(await axiosClient.patch(P.SMS_CONFIG_PAUSE(tenantId), { paused }));
}

export async function removeConfig(tenantId) {
  return unwrap(await axiosClient.delete(P.SMS_CONFIG(tenantId)));
}

/** @param {{ providerTemplateId: string, name?: string, dltTemplateId?: string }} template */
export async function addTemplate(tenantId, template) {
  return unwrap(await axiosClient.post(P.SMS_TEMPLATES(tenantId), template));
}

/** @param {{ name?, dltTemplateId?, variables?, isActive? }} changes */
export async function updateTemplate(tenantId, templateId, changes) {
  return unwrap(await axiosClient.patch(P.SMS_TEMPLATE(tenantId, templateId), changes));
}

export async function removeTemplate(tenantId, templateId) {
  return unwrap(await axiosClient.delete(P.SMS_TEMPLATE(tenantId, templateId)));
}

export const smsSetupService = {
  getOptions,
  listTenants,
  getTenantSetup,
  saveConfig,
  recheckConfig,
  setPaused,
  removeConfig,
  addTemplate,
  updateTemplate,
  removeTemplate,
};

export default smsSetupService;
