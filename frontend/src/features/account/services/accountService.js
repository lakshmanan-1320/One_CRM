/**
 * frontend/src/features/account/services/accountService.js
 *
 * My Profile API for the signed-in client user: own name / mobile and own
 * password. Email and role are not editable here (the server refuses them).
 */

import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

const unwrap = (response) => response.data?.data ?? response.data;

export async function getMyProfile() {
  return unwrap(await axiosClient.get(ENDPOINTS.TENANT.MY_PROFILE));
}

/** @param {{ user_name?: string, mobile?: string }} changes */
export async function updateMyProfile(changes) {
  return unwrap(await axiosClient.patch(ENDPOINTS.TENANT.MY_PROFILE, changes));
}

/** Requires the current password; the original password is never readable. */
export async function changePassword({ currentPassword, newPassword }) {
  return unwrap(await axiosClient.put(ENDPOINTS.AUTH.CHANGE_PASSWORD, { currentPassword, newPassword }));
}

export const accountService = { getMyProfile, updateMyProfile, changePassword };

export default accountService;
