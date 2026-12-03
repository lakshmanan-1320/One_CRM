const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { corsOrigin, appBaseDomain } = require('../config/env');
const masterDb = require('./infrastructure/masterDb');
const { notFound, errorHandler } = require('./common/middlewares/error');
const { getCacheStats } = require('./infrastructure/cache/tenantMetadataCache');
const { getPoolStats } = require('./infrastructure/tenant/TenantConnectionManager');

// Feature Modules
const authModule = require('./modules/auth');
const panelModule = require('./modules/panel');
const dashboardModule = require('./modules/dashboard');
const tenantModule = require('./modules/tenant');
const usersModule = require('./modules/users');
const crmModule = require('./modules/crm');
const platformModule = require('./modules/platform');
const industryModule = require('./modules/industry');
const reportsModule = require('./modules/reports');
const ticketsModule = require('./modules/tickets');
const notificationsModule = require('./modules/notifications/notifications.routes');
const catalogModule = require('./modules/catalog');

const app = express();

app.set('trust proxy', 1);
app.use(helmet());

// Public Integration Webhooks & Forms:
// Inbound lead form submissions and webhooks from external client websites and third-party services.
// CORS allows external origins to reach these endpoints; origin verification and HMAC signatures are validated by the adapters.
const publicIntegrationsRouter = require('./modules/crm/integrations/publicIntegrations.routes');
const publicJsonParser = express.json({
  limit: '256kb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
});
const publicUrlencodedParser = express.urlencoded({
  extended: true,
  limit: '256kb',
  verify: (req, res, buf) => {
    if (!req.rawBody) {
      req.rawBody = buf;
    }
  }
});
app.use('/api/v1/public/integrations', publicJsonParser, publicUrlencodedParser, publicIntegrationsRouter);
app.use('/api/public/integrations', publicJsonParser, publicUrlencodedParser, publicIntegrationsRouter);

app.use(
  cors({
    origin: async (origin, callback) => {
      if (!origin) return callback(null, true);

      if (corsOrigin === '*') {
        return callback(null, true);
      }

      const allowedList = corsOrigin
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (allowedList.includes(origin)) {
        return callback(null, true);
      }

      try {
        const url = new URL(origin);
        const hostname = url.hostname.toLowerCase();
        const baseDomain = (appBaseDomain || 'yourcrm.com').toLowerCase();

        // Allow the HTTPS frontend tunnel used by local Meta Embedded Signup testing.
        if (process.env.NODE_ENV !== 'production' && url.protocol === 'https:' && hostname.endsWith('.ngrok-free.dev')) {
          return callback(null, true);
        }

        // Local development (.localhost)
        if (
          hostname === 'localhost' ||
          hostname.endsWith('.localhost')
        ) {
          return callback(null, true);
        }

        // Subdomains of platform base domain (*.yourcrm.com)
        if (
          hostname === baseDomain ||
          hostname.endsWith(`.${baseDomain}`)
        ) {
          return callback(null, true);
        }

        // Custom client domains registered in Master DB tenant_domains
        const { resolveByDomain } = require('./infrastructure/tenant/TenantResolver');
        await resolveByDomain(hostname);
        return callback(null, true);
      } catch {
        // Domain not found or not allowed by CORS
      }

      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '12mb', verify: (req, _res, buffer) => { if (req.originalUrl?.startsWith('/api/platform/whatsapp/webhook')) req.rawBody = Buffer.from(buffer); } }));
app.use(express.urlencoded({ extended: true }));
app.use('/api/public/mail', require('./modules/platform/mail/mailCampaign.public.routes'));

// ── Health Check ──────────────────────────────────────────────────────────────
app.get('/health', async (req, res) => {
  try {
    await masterDb.healthCheck();
    res.json({
      success: true,
      status: 'ok',
      service: 'unified-crm-backend',
      architecture: 'database-per-tenant',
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

// ── Tenant Infrastructure Stats (internal monitoring) ─────────────────────────
app.get('/health/cache', (req, res) => {
  res.json({
    success: true,
    cache: getCacheStats(),
    pools: getPoolStats(),
  });
});

// ── Auth Routes (with Rate Limiting) ──────────────────────────────────────────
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

// ── Module Routes ─────────────────────────────────────────────────────────────
app.use('/api/panel', panelModule.router);
app.use('/api/dashboard', dashboardModule.router);
app.use('/api/branding', require('./modules/tenant/branding.routes'));
app.use('/api/tenant/tickets', ticketsModule.tenantTicketsRouter);
app.use('/api/tenant', tenantModule.router);
app.use('/api/users', usersModule.router);
app.use('/api/crm', crmModule.router);
app.use('/api/documents', require('./modules/documents/documents.routes'));
app.use('/api/platform', platformModule.router);
app.use('/api/industry', industryModule.router);
app.use('/api/field-force', require('./modules/fieldForce/fieldForce.routes'));
app.use('/api/reports', reportsModule.router);
app.use('/api/notifications', notificationsModule.router);
app.use('/api/catalog', catalogModule.router);
// TCN sign-in callback for "Connect my phone line" (public, state-checked).
app.use('/api/integrations/calling', require('./modules/calling').publicRouter);

// ── Global Error Handling ─────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
