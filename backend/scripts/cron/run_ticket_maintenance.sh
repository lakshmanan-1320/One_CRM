#!/usr/bin/env bash
# ==============================================================================
# Hostinger Scheduled Task Runner: Ticket Inactivity Auto-Close
#
# Recommended Hostinger hPanel Cron Schedule:
#   Every hour: 0 * * * *
#   Command: /bin/bash /home/uXXXXX/public_html/backend/scripts/cron/run_ticket_maintenance.sh
# ==============================================================================

# Move to the backend root directory where package.json and .env live
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${BACKEND_DIR}" || exit 1

# Ensure logs directory exists
mkdir -p logs

# Execute the standalone Node.js ticket maintenance script
node scripts/cron/auto_close_resolved_tickets.js >> logs/cron_ticket_auto_close.log 2>&1
