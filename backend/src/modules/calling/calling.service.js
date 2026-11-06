/**
 * src/modules/calling/calling.service.js
 *
 * Facade bridge re-exporting modular services from ./services/.
 * Kept for backward compatibility with existing controllers, workers, and tests.
 */

module.exports = require('./services');
