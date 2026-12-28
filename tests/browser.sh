#!/usr/bin/env bash
set -euo pipefail
export CHROMIUM=${CHROMIUM:-$(node -p 'require("playwright").chromium.executablePath()')}
fixtures=$(mktemp -d)
trap 'rm -rf "$fixtures"' EXIT

node tests/appearance.cjs
node tests/workspace.cjs
node tests/catalog.cjs
node tests/health.cjs
node tests/ergonomics.cjs
node tests/agenda.cjs
node tests/date-time.cjs
node tests/assistant.cjs
node tests/assistant-storage.cjs
node tests/technical.cjs
node tests/messages.cjs
node tests/money-ui.cjs
node tests/card-ui.cjs
node tests/benefits.cjs
node tests/receivables.cjs
node tests/appointment-ui.cjs
node tests/personal.cjs
node tests/cashflow.cjs
node tests/customer-profile.cjs
node tests/smart-entry.cjs
node tests/soft-luxury.cjs
node tests/rank-settings.cjs
node tests/identity.cjs
node tests/customer-workflow.cjs
EXPORT_071=1 BACKUP_OUTPUT="$fixtures" node tests/refunds.cjs
BACKUP_OUTPUT="$fixtures" node tests/refunds.cjs
node tests/restore.cjs "$fixtures"
node tests/backup.cjs
node tests/recovery.cjs
node tests/integrity.cjs
node tests/legacy-audit.cjs
node tests/safety.cjs
UPDATE_073=1 node tests/refunds.cjs
UPDATE_074=1 node tests/refunds.cjs
node tests/update-safety.cjs
node tests/release.cjs
