/**
 * backend/src/modules/tickets/index.js
 */

const { tenantTicketsRouter, platformTicketsRouter } = require('./tickets.routes');
const ticketsService = require('./tickets.service');
const ticketsRepository = require('./tickets.repository');

module.exports = {
  tenantTicketsRouter,
  platformTicketsRouter,
  ticketsService,
  ticketsRepository,
};
