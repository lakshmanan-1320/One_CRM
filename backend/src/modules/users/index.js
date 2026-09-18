const router = require('./users.routes');
const usersService = require('./users.service');
const usersRepository = require('./users.repository');

module.exports = {
  router,
  usersService,
  usersRepository
};
