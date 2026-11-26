# One CRM Backend

Node.js + Express backend for the multi-tenant CRM. It implements the four panels in the CRM FRD:

- Super Admin: platform-wide clients, plans, modules, global users and audit visibility.
- Client Admin: company-wide CRM data, team, custom roles and module configuration.
- Manager: own + reporting-team data, team management and team performance.
- Employee: own assigned CRM data and personal activities.

The role hierarchy is data-driven. A tenant can create custom roles and set `parent_role_id` / `hierarchy_level`; users use `reports_to_user_id`. The backend does not hard-code Manager 1/Manager 2.

## Architecture

React frontend -> REST API -> Express middleware -> PostgreSQL/RLS
                                      |-> Redis (reserved for cache/session/queue consumers)
                                      |-> RabbitMQ (reserved for async jobs)
                                      |-> S3-compatible storage (reserved for files)

Every tenant request carries a tenant id in the signed JWT and the DB transaction sets `app.tenant_id` for PostgreSQL RLS. The API also applies role/visibility rules before queries.

## Quick start with your existing PostgreSQL 18 database

1. Create a database, for example `crm`.
2. Set `.env` from `.env.example`.
3. Use a dedicated PostgreSQL application role that is NOT the schema/table owner and does not have BYPASSRLS.
4. Run:

```bash
npm install
npm run migrate
npm run seed
npm run dev
```

If the schema has already been imported, do not run the baseline again on the same database. Start the API and run `npm run seed` only if the seed data is missing.

## Local Docker dependencies

```bash
docker compose up -d
```

The compose file starts PostgreSQL, Redis and RabbitMQ for local development. For your existing PostgreSQL instance, use its connection string instead.

## Main API

### Auth
- `POST /api/auth/register` — create a tenant + Client Admin + default Manager/Employee roles.
- `POST /api/auth/login` — platform or tenant login; response includes the panel.
- `POST /api/auth/refresh` — rotate an access token from a refresh token.

### Panel / access
- `GET /api/panel/me` — panel + menu configuration + enabled features.
- `GET /api/panel/permissions` — effective permissions for current tenant role.
- `GET /api/dashboard` — role-aware dashboard widgets.

### Client Admin / Manager
- `GET /api/users`
- `GET /api/users/roles`
- `POST /api/users/roles` (Client Admin)
- `POST /api/users`
- `PATCH /api/users/:id/status`
- `GET /api/crm/team`

### Core CRM
- `GET /api/crm/leads`, `POST /api/crm/leads`, `PATCH /api/crm/leads/:id`, `DELETE /api/crm/leads/:id`
- `GET /api/crm/contacts`, `POST /api/crm/contacts`
- `GET /api/crm/accounts`, `POST /api/crm/accounts`
- `GET /api/crm/deals`, `POST /api/crm/deals`
- `GET /api/crm/tasks`, `POST /api/crm/tasks`
- `GET /api/crm/calls`
- `POST /api/crm/activities`

### Platform / Super Admin
- `GET /api/platform/clients`
- `GET /api/platform/clients/:id`
- `PATCH /api/platform/clients/:id/status`
- `GET /api/platform/plans`, `POST /api/platform/plans`
- `GET /api/platform/modules`
- `PATCH /api/platform/clients/:id/modules`
- `GET /api/platform/users`
- `GET /api/platform/audit-logs`

### Industry modules
- Education: courses/applications endpoints.
- Banking: customer/KYC/loan endpoints.
- Field Sales: visits/orders/targets endpoints.

The module middleware checks `tenant_features` before allowing industry routes.

## Permission model

Permissions are system capabilities such as `leads.view`, `leads.create`, `leads.edit`, `leads.delete`, and `team.manage`. Clients define roles and hierarchy levels; role grants live in `role_permissions`. Per-user exceptions are stored separately and do not change the role policy.

Each tenant selects one workspace-wide hierarchy preference: `reporting` or `role`. The preference applies to record queries across modules, not just Leads. Policies expose the matching scopes alongside `own` and `all`:

- `own` includes records owned by the current user.
- Under `reporting`, `direct_reports` includes the current user and direct reports; `team` includes the full recursive `reports_to_user_id` tree.
- Under `role`, `role_tree` includes the current user and users in descendant roles from the custom role hierarchy.
- `all` includes every record in the tenant.

When the workspace preference changes, stored reporting/role scopes are interpreted through the selected hierarchy. The access policy UI only offers scopes supported by the selected preference.

The API applies the effective scope to record queries; hiding a page in navigation is not an authorization boundary. Tenant auth also derives its compatibility `manager` / `employee` panel from the configured hierarchy depth rather than a role name, while retaining the role code and name for role-specific behavior and display.

## Security notes

- Never use the PostgreSQL `postgres` superuser as the API runtime role in production.
- Use a separate DB role with RLS enforced.
- Use a strong random `JWT_SECRET` and short access-token lifetime.
- Store provider secrets in a secret manager; database `credentials_ref` fields should hold references only.
- Encrypt sensitive banking/KYC fields at application level.
- Add OTP/2FA, password-reset tokens, email/SMS providers, S3 uploads, Redis sessions and RabbitMQ workers before production rollout.
- Add object-level authorization to every new endpoint; tenant id alone is not sufficient for Manager/Employee visibility.

## Important implementation boundary

This package is a backend foundation wired to the supplied CRM schema and panel model. It intentionally keeps external integrations and long-running workers behind interfaces so they can be added without changing the tenant/RBAC core.
