# CRM panel reference

This backend follows the supplied CRM FRD's four panels and visibility model.

## 1. Super Admin

Platform owner. Global visibility over client companies, subscriptions/billing, global users, module assignment, platform reports, system settings, audit and support.

## 2. Client Admin

Company owner. Company-wide leads, contacts, accounts, deals, enabled industry modules, activities, team management, reports and company configuration.

## 3. Manager

Team/department role. Own records plus records of users below the manager in the reporting tree. Can work team leads/deals, activities, team members, assignment and team reports according to permissions.

## 4. Employee

Front-line role. Own assigned leads, contacts, deals and activities, plus personal performance.

## Dynamic hierarchy

The backend never assumes only Manager 1 / Manager 2. Roles are tenant rows and users reference `reports_to_user_id`. Team visibility uses a recursive PostgreSQL CTE.

## Industry modules

- Education: courses, applications, counseling/admissions/fees/batches are represented by the schema.
- Banking: customers, onboarding, KYC, account/service requests, complaints, loans and recommendations are represented by the schema.
- Sales: opportunities, pipelines/stages, deals, quotations, proposals, forecasts and outcomes are represented by the schema.
- Field Sales: outlets, routes, visits, GPS check-ins, orders, stock, expenses and targets are represented by the schema.
