# 24/7 support (support hours + shifts + departments)

Two separate concepts:

| Concept | Decides | Configured in |
|---|---|---|
| **Support hours** (calendar) | When a department's SLA clock runs | Shift Management → **Support Hours (SLA)**, then per department |
| **Shifts** | Who is on duty (assignment, handover, escalation) | Shift Management → Shift Master / Roster |

## Setting up 24/7 for a department
1. **Shift Management → Shift Master:** create shifts that cover 24 hours, e.g. Morning 06–14, Evening 14–22, Night 22–06 (overnight is supported), all 7 days.
2. **Roster:** assign the department's members to those shifts.
3. **Departments → Edit:**
   - **Support hours:** "24×7 Support".
   - **Shift handover:** "Reassign Urgent & High" with a 15-minute grace period.
4. **Departments → Coverage:** confirm there are no red gap hours.

## How tickets behave
- **SLA:** deadlines use the ticket department's calendar. If the priority's policy is **Always 24×7** (SLA Policies page), that wins. The calendar is saved on the ticket (`sla_calendar`), so editing a calendar or policy later never moves deadlines on open tickets.
- **Pause/resume (waiting for client):** the remaining *working* minutes are re-applied from the moment the ticket resumes.
- **At risk:** set when 75% of working time has been used (`*_at_risk_at`).
- **Assignment:** unchanged. Round robin picks an on-shift member, otherwise the ticket goes to the Concern Queue.
- **Handover** (`shiftHandover.cron.js`, every 60 s):
  - after the assignee has been off shift for the grace period, their open (OPEN/IN_PROGRESS) tickets covered by the department's policy move to an on-duty member;
  - each move logs a `SHIFT_HANDOVER` activity and sends an email plus an in-app notification;
  - with nobody on duty, the ticket stays put and Super Admins are alerted once (`SHIFT_HANDOVER_NO_COVERAGE`).
- **First-response escalation:** goes to the first on-duty person in this order: reporting manager → seniors in the reporting chain → supervisory members of the department → Super Admin Concern Queue (`SLA_FIRST_RESPONSE_BREACHED_NO_ON_DUTY_MANAGER`).
- **Staff without an assigned shift:** they follow the **default** support hours (no longer "the newest shift").

## Defaults after migration 045
- **"Standard Business Hours"** is created from the shift the SLA used before, and becomes the default. Existing behaviour is unchanged until you switch a department.
- **"24×7 Support"** is created but not assigned to any department.
- **Handover** is off for every department.

## Tests
`npm run test:sla` covers:
- calendar maths, including exact parity with the old algorithm, holidays, overnight ranges and DST;
- department calendars and the policy override;
- deadline snapshots and resume;
- handover: grace period, priority filter, paused tickets, single alert when no one is on duty;
- the on-duty escalation chain;
- the coverage grid;
- the on-duty fallback.

It runs in a rolled-back transaction.
