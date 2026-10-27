/**
 * frontend/src/features/company/services/companyProfileService.js
 *
 * Company Profile API for client users. Every client user can read it; only
 * the Client Admin can update the allowed fields or the logo (the server
 * enforces this).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

const unwrap = (response) => response.data?.data ?? response.data;

/** @returns {Promise<Object>} company profile + `can_edit` / `editable_fields` */
export async function getCompanyProfile() {
  return unwrap(await axiosClient.get(ENDPOINTS.TENANT.COMPANY_PROFILE));
}

/**
 * @param {Object} changes - only editable fields (company_email, company_phone, website,
 *   address, city, state, postal_code, country)
 */
export async function updateCompanyProfile(changes) {
  return unwrap(await axiosClient.patch(ENDPOINTS.TENANT.COMPANY_PROFILE, changes));
}

/** @param {{ file_name, file_type, file_content_base64 }} logo */
export async function uploadCompanyLogo(logo) {
  return unwrap(await axiosClient.put(ENDPOINTS.TENANT.COMPANY_PROFILE_LOGO, logo));
}

export async function removeCompanyLogo() {
  return unwrap(await axiosClient.delete(ENDPOINTS.TENANT.COMPANY_PROFILE_LOGO));
}

export const companyProfileService = {
  getCompanyProfile,
  updateCompanyProfile,
  uploadCompanyLogo,
  removeCompanyLogo,
};

export default companyProfileService;
