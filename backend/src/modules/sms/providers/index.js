/**
 * src/modules/sms/providers/index.js
 *
 * SMS provider registry. To add a provider: create providers/<key>/<key>.provider.js
 * implementing { key, name, featureCode, fields, validateCredentials, getTemplate,
 * send, fetchStatuses }, register it below and add its `featureCode` under
 * `comm_sms` in module_definitions.
 */

const ApiError = require('../../../common/errors/ApiError');
const msg91 = require('./msg91/msg91.provider');
const bulksms = require('./bulksms/bulksms.provider');
const mock = require('./mock/mock.provider');

const isProduction = () => process.env.NODE_ENV === 'production';

function registry() {
  const providers = { msg91, bulksms };
  if (!isProduction()) providers.mock = mock;
  return providers;
}

function getProvider(key) {
  const provider = registry()[key];
  if (!provider) throw ApiError.badRequest('This SMS provider is not available.', 'SMS_PROVIDER_UNKNOWN');
  return provider;
}

/** Public description used to build the setup form. */
function listProviders() {
  return Object.values(registry()).map(({ key, name, featureCode, fields }) => ({ key, name, featureCode, fields }));
}

module.exports = { getProvider, listProviders };
