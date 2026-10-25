const dotenv = require('dotenv');
const path = require('path');

// Load this backend's .env regardless of the directory used to start the server.
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Master DB is mandatory — all other env vars are validated in their respective modules
const required = ['MASTER_DATABASE_URL', 'JWT_ACCESS_SECRET'];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}

module.exports = {
  nodeEnv:               process.env.NODE_ENV || 'development',
  port:                  Number(process.env.PORT || 5000),
  // Master DB
  masterDatabaseUrl:     process.env.MASTER_DATABASE_URL,
  // Legacy alias — some older modules still reference databaseUrl
  databaseUrl:           process.env.MASTER_DATABASE_URL || process.env.DATABASE_URL,
  // JWT
  jwtSecret:             process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET,
  jwtExpiresIn:          process.env.JWT_ACCESS_EXPIRES_IN || process.env.JWT_EXPIRES_IN || '15m',
  refreshTokenExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || process.env.REFRESH_TOKEN_EXPIRES_IN || '7d',
  // App
  corsOrigin:            process.env.CORS_ORIGIN || '*',
  appBaseDomain:         process.env.APP_BASE_DOMAIN || 'yourcrm.com',
  // Optional services
  redisUrl:              process.env.REDIS_URL,
  rabbitmqUrl:           process.env.RABBITMQ_URL,
  // Email (ticket notifications via transactional outbox)
  mail: {
    enabled:           process.env.MAIL_ENABLED === 'true',
    host:              process.env.MAIL_HOST || '',
    port:              Number(process.env.MAIL_PORT || 465),
    // MAIL_ENCRYPTION=ssl -> implicit TLS (465); tls/starttls -> upgrade on 587; none
    // These MAIL_* values are fallbacks: Super Admin → System Settings → Email overrides them.
    secure:            (process.env.MAIL_ENCRYPTION || 'ssl').toLowerCase() === 'ssl',
    user:              process.env.MAIL_USERNAME || '',
    pass:              process.env.MAIL_PASSWORD || '',
    fromAddress:       process.env.MAIL_FROM_ADDRESS || process.env.MAIL_USERNAME || '',
    fromName:          (process.env.MAIL_FROM_NAME || 'Support').replace(/^"|"$/g, ''),
    // Non-production safety: every message goes here instead of the real recipient.
    redirectTo:        (process.env.MAIL_REDIRECT_TO || '').trim(),
    // Only a worker with the same tag may deliver a row (stops stale/foreign jobs).
    envTag:            process.env.MAIL_ENV_TAG || process.env.NODE_ENV || 'development',
    workerIntervalMs:  Number(process.env.MAIL_WORKER_INTERVAL_MS || 15000),
    batchSize:         Number(process.env.MAIL_BATCH_SIZE || 10),
    maxAttempts:       Number(process.env.MAIL_MAX_ATTEMPTS || 5),
    maxJobAgeHours:    Number(process.env.MAIL_MAX_JOB_AGE_HOURS || 24),
    lockTimeoutMs:     Number(process.env.MAIL_LOCK_TIMEOUT_MS || 5 * 60 * 1000),
    // Links in emails (never derived from request headers)
    platformAppUrl:    (process.env.PLATFORM_APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
    clientPortalProtocol: process.env.CLIENT_PORTAL_PROTOCOL || (process.env.NODE_ENV === 'production' ? 'https' : 'http'),
    clientPortalPort:  process.env.CLIENT_PORTAL_PORT || '',
  },
};
