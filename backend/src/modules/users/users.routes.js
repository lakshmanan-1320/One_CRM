const express = require('express');
const usersController = require('./users.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { createRoleSchema, createUserSchema, updateStatusSchema, validate } = require('./users.validation');

const router = express.Router();

router.use(auth, requirePanel('client_admin', 'manager'));

router.get('/', usersController.listUsers);
router.get('/roles', requirePanel('client_admin'), usersController.listRoles);
router.post('/roles', requirePanel('client_admin'), validate(createRoleSchema), usersController.createRole);
router.post('/', requirePanel('client_admin', 'manager'), validate(createUserSchema), usersController.createUser);
router.patch('/:id/status', validate(updateStatusSchema), usersController.updateStatus);

module.exports = router;
