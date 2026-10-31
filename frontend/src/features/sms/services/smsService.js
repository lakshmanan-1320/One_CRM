/**
 * frontend/src/features/sms/services/smsService.js
 *
 * Workspace SMS API: status, turning SMS on/off (Client Admin), templates,
 * sending to a lead and message history.
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

const unwrap = (response) => response.data?.data ?? response.data;
const T = ENDPOINTS.TENANT;

/** @returns {Promise<{ enabled, status, senderId, templateCount, canSend, canActivate, message }>} */
export async function getStatus() {
  return unwrap(await axiosClient.get(T.SMS_STATUS));
}

export async function activate() {
  return unwrap(await axiosClient.post(T.SMS_ACTIVATE));
}

export async function deactivate() {
  return unwrap(await axiosClient.post(T.SMS_DEACTIVATE));
}

/** Templates; with a lead each one comes pre-filled with `values` and a `preview`. */
export async function getTemplates(leadId) {
  return unwrap(await axiosClient.get(T.SMS_TEMPLATES, { params: leadId ? { leadId } : {} }));
}

/** @param {{ leadId, templateId, variables, mobile? }} message */
export async function sendMessage(message) {
  return unwrap(await axiosClient.post(T.SMS_MESSAGES, message));
}

/** @param {{ leadIds: string[], templateId: string, customVariables?: object }} payload */
export async function sendBulkMessage(payload) {
  return unwrap(await axiosClient.post(T.SMS_SEND_BULK, payload));
}

/** @param {{ mobile, templateId, variables }} message */
export async function sendTest(message) {
  return unwrap(await axiosClient.post(T.SMS_TEST, message));
}

/** @returns {Promise<{ messages: Array, pagination: Object }>} */
export async function getMessages(params) {
  const response = await axiosClient.get(T.SMS_MESSAGES, { params });
  return { messages: response.data?.data || [], pagination: response.data?.pagination || null };
}

/** Templates for Client Admin management (all templates + variableSources). */
export async function getManagedTemplates() {
  return unwrap(await axiosClient.get(T.SMS_TEMPLATES_MANAGE));
}

/** @param {{ providerTemplateId: string, name?: string, body?: string, dltTemplateId?: string }} template */
export async function addTemplate(template) {
  return unwrap(await axiosClient.post(T.SMS_TEMPLATES, template));
}

/** @param {{ name?, body?, dltTemplateId?, variables?, isActive? }} changes */
export async function updateTemplate(templateId, changes) {
  return unwrap(await axiosClient.patch(T.SMS_TEMPLATE(templateId), changes));
}

export async function removeTemplate(templateId) {
  return unwrap(await axiosClient.delete(T.SMS_TEMPLATE(templateId)));
}

export const smsService = {
  getStatus,
  activate,
  deactivate,
  getTemplates,
  sendMessage,
  sendBulkMessage,
  sendTest,
  getMessages,
  getManagedTemplates,
  addTemplate,
  updateTemplate,
  removeTemplate,
};

export default smsService;
