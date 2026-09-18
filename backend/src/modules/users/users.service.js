const bcrypt = require('bcryptjs');
const usersRepository = require('./users.repository');
const { audit } = require('../../common/services/audit.service');
const ApiError = require('../../common/errors/ApiError');

async function listUsers(auth) {
  const r = await usersRepository.findUsers(auth);
  return r.rows;
}

async function listRoles(auth) {
  const r = await usersRepository.findRoles(auth);
  return r.rows;
}

async function createRole(auth, body) {
  const r = await usersRepository.createRole(auth, body);
  const created = r.rows[0];
  await audit(auth, 'create', 'roles', 'role', created.id);
  return created;
}

async function createUser(auth, body) {
  if (auth.panel === 'manager' && body.reportsToUserId && body.reportsToUserId !== auth.userId) {
    throw ApiError.forbidden('Managers may create users under their own team', 'INVALID_REPORTING_MANAGER');
  }

  const role = await usersRepository.findRoleById(auth, body.roleId);
  if (!role.rowCount) {
    throw ApiError.badRequest('Role not found', 'ROLE_NOT_FOUND');
  }

  if (role.rows[0].is_client_admin && auth.panel !== 'client_admin') {
    throw ApiError.forbidden('Only Client Admin can create Client Admin users', 'ROLE_FORBIDDEN');
  }

  const hash = body.password ? await bcrypt.hash(body.password, 12) : null;
  const reports = body.reportsToUserId || auth.userId;

  const r = await usersRepository.createUser(auth, {
    roleId: body.roleId,
    reportsToUserId: reports,
    name: body.name,
    email: body.email,
    mobile: body.mobile,
    passwordHash: hash,
    status: hash ? 'active' : 'invited'
  });

  const created = r.rows[0];
  await audit(auth, 'create', 'users', 'user', created.id);
  return created;
}

async function updateStatus(auth, userId, status) {
  const r = await usersRepository.updateUserStatus(auth, userId, status);
  if (!r.rowCount) {
    throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  }
  const updated = r.rows[0];
  await audit(auth, 'update', 'users', 'user', userId, { status });
  return updated;
}

module.exports = {
  listUsers,
  listRoles,
  createRole,
  createUser,
  updateStatus
};
