# Database recovery runbook

The operator responsible for releases should review backup availability daily and record a recovery exercise after major schema changes and at least quarterly. Confirm acceptable data loss and downtime with the operator before selecting a restore point.

## Confirm coverage

1. Select sightseeing-shkodra-webapp in Supabase. Check Database → Backups for successful completion time in UTC, retention and the available recovery window. Record the actual newest usable backup and any point-in-time coverage. Escalate a missing or overdue backup to the owner and Supabase support. A healthy project is insufficient evidence of a usable backup.
2. Track the separate Live Map project independently. Back up Storage objects separately because a database backup contains their metadata only. Inventory migrations, roles, custom credentials, deployed versions, provider settings and scheduler definitions in secure locations. Never put dumps or secrets in Git.
3. Review [current provider documentation](https://supabase.com/docs/guides/platform/backups) before recovery. Pro projects normally have seven days of daily backups. Verify the project dashboard each time.

## Rehearsal without production access

Run npm run test:restore as a non-root user with matching PostgreSQL 17 server and client tools. It starts a private temporary cluster without TCP, creates synthetic records, dumps them, restores into an empty database and verifies seats, key constraints, identity continuation and the row-level policy. It cleans up on exit. It does not test provider snapshots or real application data.

## Operator-authorized incident recovery

1. Identify the incident window and stop writes, outgoing notifications, webhook processing and scheduled jobs under the incident plan. Preserve the current state and a record of unprocessed provider events. Record timestamps in UTC.
2. Obtain approval for the restore target, confidentiality controls, downtime and any cost. Prefer an isolated provider restore into a new project. Block outbound delivery and access to live payment, tracking and email services before allowing traffic. Never restore over the active project for a drill.
3. Match migrations to a compatible application revision. Check grants, RLS, auth and storage links. Compare counts and totals per operator for bookings, holds, departures, seats and settled payments. Test staff permissions and customer lookup with controlled fixtures. Verify uploaded files separately.
4. Reconcile transactions after the restore point against the provider ledger. Preserve idempotency keys and check the outbox for duplicates. Resolve any differences before resuming writes. Keep the original project available for rollback. Cut over only with owner approval, restore each worker once, and watch delivery and booking errors.
5. Record the backup identifier, restore timestamps, observed data loss, checks, responsible operator and rollback decision. Remove temporary customer data under the approved retention policy.
