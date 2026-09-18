const jwt = require('jsonwebtoken');
const { jwtSecret, jwtExpiresIn, refreshTokenExpiresIn } = require('../../../config/env');

function signAccess(payload) {
  return jwt.sign(payload, jwtSecret, { expiresIn: jwtExpiresIn });
}

function signRefresh(payload) {
  return jwt.sign({ ...payload, tokenType: 'refresh' }, jwtSecret, { expiresIn: refreshTokenExpiresIn });
}

function verify(token) {
  return jwt.verify(token, jwtSecret);
}

module.exports = { signAccess, signRefresh, verify };
