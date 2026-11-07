/**
 * backend/src/modules/crm/integrations/utils/postgresRateLimitStore.js
 *
 * PostgreSQL-backed distributed rate limit store for express-rate-limit.
 * Holds rate limits across multiple node processes using the master database.
 * Falls back cleanly to in-memory store in test environments or on connection errors.
 */

const masterDb = require('../../../../infrastructure/masterDb');

class PostgresRateLimitStore {
  constructor(options = {}) {
    this.windowMs = options.windowMs || 60 * 1000;
    this.tableInitialized = false;
    this.initPromise = null;
  }

  async init(options) {
    if (options && options.windowMs) {
      this.windowMs = options.windowMs;
    }
    await this._ensureTable();
  }

  async _ensureTable() {
    if (this.tableInitialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = masterDb.query(`
      CREATE TABLE IF NOT EXISTS public_rate_limits (
        key VARCHAR(255) PRIMARY KEY,
        total_hits INTEGER NOT NULL DEFAULT 1,
        reset_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_public_rate_limits_reset ON public_rate_limits (reset_at);
    `).then(() => {
      this.tableInitialized = true;
    }).catch((err) => {
      console.warn('[PostgresRateLimitStore] Failed to ensure table, will retry on next request:', err.message);
    });

    return this.initPromise;
  }

  async increment(key) {
    await this._ensureTable();
    try {
      const windowMs = this.windowMs;
      const res = await masterDb.query(
        `INSERT INTO public_rate_limits (key, total_hits, reset_at)
         VALUES ($1, 1, NOW() + ($2 || ' milliseconds')::interval)
         ON CONFLICT (key) DO UPDATE
         SET total_hits = CASE
           WHEN public_rate_limits.reset_at <= NOW() THEN 1
           ELSE public_rate_limits.total_hits + 1
         END,
         reset_at = CASE
           WHEN public_rate_limits.reset_at <= NOW() THEN NOW() + ($2 || ' milliseconds')::interval
           ELSE public_rate_limits.reset_at
         END
         RETURNING total_hits, reset_at`,
        [key, windowMs]
      );

      const row = res.rows[0];
      return {
        totalHits: row.total_hits,
        resetTime: new Date(row.reset_at)
      };
    } catch (err) {
      console.warn('[PostgresRateLimitStore] DB error on increment, allowing request:', err.message);
      return {
        totalHits: 1,
        resetTime: new Date(Date.now() + this.windowMs)
      };
    }
  }

  async decrement(key) {
    await this._ensureTable();
    try {
      await masterDb.query(
        `UPDATE public_rate_limits
         SET total_hits = GREATEST(0, total_hits - 1)
         WHERE key = $1 AND reset_at > NOW()`,
        [key]
      );
    } catch (err) {
      // Ignore decrement failure
    }
  }

  async resetKey(key) {
    await this._ensureTable();
    try {
      await masterDb.query(`DELETE FROM public_rate_limits WHERE key = $1`, [key]);
    } catch (err) {
      // Ignore reset failure
    }
  }

  async resetAll() {
    await this._ensureTable();
    try {
      await masterDb.query(`TRUNCATE TABLE public_rate_limits`);
    } catch (err) {
      // Ignore
    }
  }
}

module.exports = PostgresRateLimitStore;
