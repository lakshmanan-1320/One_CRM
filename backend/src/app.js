const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { corsOrigin } = require('../config/env');
const { health } = require('../config/db');
const { notFound, errorHandler } = require('./common/middlewares/error');

// Feature Modules
const authModule = require('./modules/auth');
const panelModule = require('./modules/panel');
const dashboardModule = require('./modules/dashboard');
const tenantModule = require('./modules/tenant');
const usersModule = require('./modules/users');
const crmModule = require('./modules/crm');
const platformModule = require('./modules/platform');
const industryModule = require('./modules/industry');

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  cors({
    origin: corsOrigin === '*' ? '*' : corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Health Check
app.get('/health', async (req, res) => {
  try {
    await health();
    res.json({
      success: true,
      status: 'ok',
      service: 'one-crm-backend',
      time: new Date().toISOString(),
    });
  } catch (e) {
    res.status(503).json({
      success: false,
      status: 'unhealthy',
      message: e.message,
    });
  }
});

// Auth Routes (with Rate Limiting)
app.use(
  '/api/auth',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  authModule.router
);

// Module Routes
app.use('/api/panel', panelModule.router);
app.use('/api/dashboard', dashboardModule.router);
app.use('/api/tenant', tenantModule.router);
app.use('/api/users', usersModule.router);
app.use('/api/crm', crmModule.router);
app.use('/api/platform', platformModule.router);
app.use('/api/industry', industryModule.router);

// Global Error Handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;
