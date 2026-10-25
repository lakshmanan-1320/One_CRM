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
};
