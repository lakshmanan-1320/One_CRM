const router = require('./auth.routes');
const authService = require('./auth.service');
const authRepository = require('./auth.repository');

module.exports = {
  router,
  authService,
  authRepository
};
