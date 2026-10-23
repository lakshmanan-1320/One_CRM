# Ticket email notifications

Ticket events send email through a **transactional outbox** in the master database, delivered by a background worker in the backend process. In-app notifications (`notifications.service.js`) are unchanged and independent.

## Configuration (plug & play)

Super Admin → **System Settings → Email** configures everything without code or restarts:

- enable/disable delivery
- SMTP host, port, encryption, username, password, from address and name
- redirect inbox
- portal link settings

The card also has **Test connection** (SMTP login only), **Send test email** (5 per 10 min) and 24-hour delivery stats.

- **Where it's stored:**
  - Non-secret values go in `platform_settings.email_settings`.
  - The password goes in `platform_settings.email_smtp_password`, encrypted with AES-256-GCM.
  - The generic `/platform/settings` endpoints can't read or write these keys.
- **Precedence:** portal value → `.env` `MAIL_*` value → built-in default. A field never saved in the portal falls back to `.env`, and "Remove saved password" falls back to `MAIL_PASSWORD`.
- **When changes apply:** saving refreshes the in-memory cache. Other backend instances refresh every 30 s. The SMTP connection is rebuilt when host, port, encryption or credentials change.
- **One server secret:** `SETTINGS_ENCRYPTION_KEY` (64 hex chars) encrypts the stored password. If it changes, the saved password becomes unreadable. The portal flags this, and the password must be re-entered.
- **Guard rails:** outside production, delivery can't be enabled without a redirect inbox. Enabling also requires host, username, password and from address. Every save is audited, without the password.

## Flow

```
ticket transaction ─┬─ ticket change + activity row
                    └─ ticketEmails.<event>(client)  → INSERT platform_email_outbox (PENDING)
                       (SAVEPOINT-isolated; same COMMIT / ROLLBACK as the ticket change)

email.worker (every MAIL_WORKER_INTERVAL_MS)
  1. recover SENDING rows whose lock expired   → PENDING (or FAILED if out of attempts)
  2. expire PENDING rows from another env_tag or older than MAIL_MAX_JOB_AGE_HOURS → EXPIRED
  3. claim due rows (FOR UPDATE SKIP LOCKED)  → SENDING, attempts + 1, lock
  4. send via SMTP                              → SENT | PENDING (backoff) | FAILED
```

## Delivery guarantee

- **No lost emails for committed changes.** The outbox row is written in the same PostgreSQL transaction as the ticket change. If the process crashes after `COMMIT`, the row is already durable and the worker delivers it. A rolled-back change never creates a row.
- **At-least-once handoff to SMTP, not exactly-once.** If the worker crashes after the SMTP server accepted a message but before the row is marked `SENT`, the lock expires and the message is sent again. Every attempt for a row reuses the same `Message-ID` (`<email_id@domain>`), so most mail clients collapse the duplicate.
- **No duplicate rows per business event.** `dedupe_key = event_type:event_id:recipient` is unique. Event IDs are stable:

  | Source | event_id |
  |---|---|
  | Ticket created / assigned / escalated / reopened / closed | `platform_ticket_activities.activity_id` |
  | Agent reply, client reply, waiting-for-client from a reply | `platform_ticket_messages.message_id` |
  | Status change (resolved / waiting) | `tx:<txid_current()>` of the ticket transaction |
  | SLA escalations (cron) | `ticket_id:reason:<breached deadline>` |

  Cron re-runs and retried code paths therefore insert nothing new.
- **SMTP acceptance is not inbox delivery.** Bounces after acceptance are not tracked.
- **SMTP failures never affect tickets.** SMTP is only used by the worker. An outbox insert failure is rolled back to its savepoint and logged, and the ticket operation still commits.

Retry backoff after attempt N: 1 min, 5 min, 15 min, 1 h, 6 h (up to `MAIL_MAX_ATTEMPTS`, default 5). Authentication errors (535) are retried. Permanent recipient/message rejections (550–554) fail immediately.

## Events and recipients

| Event | Recipients |
|---|---|
| Ticket received (client created) | Requester |
| Needs review ("Other") | Active Super Admins |
| Assigned / reassigned (auto or manual; classify → auto-assign) | Assignee |
| Escalated to Concern Queue | Active Super Admins |
| SLA first-response breach | Reporting manager |
| SLA escalations (grace expired, resolution breached, no manager) | Active Super Admins (+ manager on resolution breach) |
| Client replied | Assignee; if unassigned, department members with **Unassigned reply emails** enabled; if none, active Super Admins |
| Agent public reply | Requester. **Internal notes never send email.** |
| Waiting for client | Requester |
| Resolved | Requester |
| Reopened / closed by client | Assignee |

Only active platform users receive staff emails. Placeholder or non-routable addresses (`.internal`, `.local`, `.test`, …) are skipped.

## Links

- Staff: `PLATFORM_APP_URL/platform/tickets`.
- Clients: the ticket tenant's own active `tenant_domains` record (primary first), as `CLIENT_PORTAL_PROTOCOL://domain[:CLIENT_PORTAL_PORT]/support/tickets`. It is never taken from a request `Host` header. With no active domain, the email has no link.

## Safety outside production

- `MAIL_ENABLED=false` → rows are recorded as `SUPPRESSED (MAIL_DISABLED)` and are **never** sent, even after enabling.
- Non-production without `MAIL_REDIRECT_TO` → `SUPPRESSED (NO_DEV_REDIRECT)`.
- With `MAIL_REDIRECT_TO`, every message goes to that inbox. The subject shows the intended recipient, and `delivered_to` records the redirect.
- Rows carry `env_tag` (`MAIL_ENV_TAG` or `NODE_ENV`). A worker only delivers its own tag. Other rows, and rows older than `MAIL_MAX_JOB_AGE_HOURS`, become `EXPIRED`.

## Operations

```sql
-- Recent failures
SELECT created_at, event_type, to_email, attempts, status_reason, last_error
FROM platform_email_outbox WHERE status = 'FAILED' ORDER BY created_at DESC LIMIT 50;

-- Queue health
SELECT status, count(*) FROM platform_email_outbox GROUP BY status;

-- Manually retry a failed row
UPDATE platform_email_outbox
SET status = 'PENDING', attempts = 0, next_attempt_at = NOW(), status_reason = 'MANUAL_RETRY'
WHERE email_id = '<id>';
```

## Tests

`npm run test:email` runs against `MASTER_DATABASE_URL` inside one transaction that is always rolled back. It covers transaction rollback, duplicate cron events, worker crash recovery, retry exhaustion, permanent rejection, tenant isolation, dev-safety rules, outbox-failure resilience and the internal-note exclusion. `MAIL_LIVE_TEST=1` adds a real SMTP login with a wrong password, which only verifies the retry path and sends nothing.
