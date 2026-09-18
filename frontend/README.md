# One CRM Frontend

React + Vite + JavaScript frontend for the One CRM Node.js backend.

## Run

```bash
npm install
cp .env.example .env
npm run dev
```

Windows CMD:

```cmd
copy .env.example .env
npm install
npm run dev
```

Default API URL: `http://localhost:5000/api`

## Connected backend endpoints

- POST `/auth/login`
- GET `/panel/me`
- GET `/dashboard`
- GET `/crm/leads`
- GET `/crm/contacts`
- GET `/crm/deals`
- GET `/users`
- GET `/platform/clients`
- GET `/platform/plans`
- GET `/platform/modules`

The UI uses the backend panel response to determine Super Admin, Client Admin, Manager or Employee navigation. If the API is not running, the dashboard/list screens retain basic sample data so the visual design can still be reviewed.
