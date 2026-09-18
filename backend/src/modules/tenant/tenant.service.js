const tenantRepository = require('./tenant.repository');
const { audit } = require('../../common/services/audit.service');

async function getProfile(auth) {
  const r = await tenantRepository.findTenantById(auth, auth.tenantId);
  return r.rows[0];
}

async function updateProfile(auth, data) {
  const r = await tenantRepository.updateTenant(auth, auth.tenantId, data);
  await audit(auth, 'update', 'tenant', 'tenant', auth.tenantId);
  return r.rows[0];
}

async function getFeatures(auth) {
  const r = await tenantRepository.findTenantFeatures(auth, auth.tenantId);
  return r.rows;
}

module.exports = {
  getProfile,
  updateProfile,
  getFeatures
};
