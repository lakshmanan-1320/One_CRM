const express = require('express');
const authController = require('./auth.controller');
const { loginSchema, registerSchema, refreshSchema, validate } = require('./auth.validation');

const router = express.Router();

router.post('/login', validate(loginSchema), authController.login);
router.post('/refresh', validate(refreshSchema), authController.refresh);
router.post('/register', validate(registerSchema), authController.register);

module.exports = router;
