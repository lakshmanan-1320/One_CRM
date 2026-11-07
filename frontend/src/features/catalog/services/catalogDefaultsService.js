/**
 * frontend/src/features/catalog/services/catalogDefaultsService.js
 *
 * Super Admin API: each industry's default catalogue setup.
 */

import { axiosClient } from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';

const unwrap = (response) => response.data?.data ?? response.data;
const P = ENDPOINTS.PLATFORM;

export const catalogDefaultsService = {
  /** { templates, currencies, lookupSources } */
  async getOverview() {
    return unwrap(await axiosClient.get(P.CATALOG_DEFAULTS));
  },

  async createTemplate(data) {
    return unwrap(await axiosClient.post(P.CATALOG_DEFAULTS, data));
  },

  async updateTemplate(industryKey, data) {
    return unwrap(await axiosClient.put(P.CATALOG_DEFAULT(industryKey), data));
  },
};

export default catalogDefaultsService;
