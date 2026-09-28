# Purchase P2 Permissions UI Rollout Runbook

**Status:** PREPARED — deployment blocked pending real-role UAT, local service
availability, authorized commit, and human release sign-off.

**Inspected:** 2026-09-28 · **Target:** local/test first, then the normal matched
API/web release pipeline. No production operation was performed.

## Release scope

- Shared Purchase capability dependency metadata and strict Supplier source
  filter contract.
- Supplier General/Fragrance lookup routing and authenticated 404 retirement of
  the PO Supplier-options endpoint.
- Locked ETA/payment-term amend diff, no-op 422 guard, and timeline snapshots.
- RBAC scope navigation, search, dependency warning, dirty-session protection,
  and self-lockout confirmation.
- Supplier partial source/name index migrations:
  `20260928140000_supplier_source_list_index` and
  `20260928150000_supplier_source_partial_index`.

## Preconditions and safety gate

1. Confirm the intended database is local and non-production. Record only host,
   database name, SQL identity, and proxy/tunnel status; never record a URL,
   password, token, or connection string.
2. Stop API, web, workers, and sheet-sync processes that target the same local
   database. Inspect queued work and preserve a private backup/restore point.
3. Confirm the backup is restorable before any reset or migration. A restore
   acknowledges write loss after the backup and required downtime; it is never
   an automatic rollback.
4. Keep test suite targets separate from the UAT database. Do not flush shared
   Redis or copy production data into local fixtures.

Example read-only target probe (run from `apps/api` only after confirming the
shell has loaded the intended environment):

```bash
bun -e 'const u=new URL(process.env.DATABASE_URL ?? ""); if(!["localhost","127.0.0.1","[::1]"].includes(u.hostname)) throw new Error("Local DB required"); console.log(JSON.stringify({host:u.hostname,database:u.pathname.slice(1)}));'
```

## Migration and compatibility checks

- Run `bunx prisma migrate status` and inspect the applied migration names and
  checksums before release. Resolve the known historical checksum discrepancy
  for the first Supplier index migration before authorizing a migration commit.
- Apply migrations through the normal release process after the safety gate;
  never edit an applied migration in place.
- Before release, run the read-only legacy audit against the deployed schema and
  verify table/column names first:

```sql
SELECT count(*) AS incompatible_amended_rows
FROM purchase_order_changes
WHERE type = 'AMENDED'
  AND (
    jsonb_typeof("before"::jsonb) IS DISTINCT FROM 'object'
    OR jsonb_typeof("after"::jsonb) IS DISTINCT FROM 'object'
    OR NOT ("before"::jsonb ? 'expected_delivery_date')
    OR NOT ("after"::jsonb ? 'expected_delivery_date')
  );
```

Any nonzero result, invalid ETA/version payload, mixed API/web contract, or
unknown legacy route behavior blocks release for an explicit compatibility
decision. Do not delete or backfill rows automatically.

## RBAC and application deployment

- Apply no new permission keys or seed grants. Configure named non-system UAT
  positions through the existing RBAC admin flow with exact registered keys:
  complete buyers per category, approver, reader, missing-master roles,
  payment, receive/reverse, and own-position admin.
- Refresh/re-login each account after assignment and record sanitized role and
  permission snapshots. Never use a system account to prove a denial case.
- Deploy API and web as a matched pair. Invalidate only the normal application
  query/cache entries after deployment; do not perform a blanket Redis flush.
- Smoke-check Supplier source filtering, Purchase list/detail/create guards,
  amend ETA/terms, and Permissions dialog loading/error states after both sides
  are live.

## Rollback triggers and procedure

Trigger rollback review for migration failure, incompatible AMENDED snapshots,
unexpected 4xx/5xx increase, authorization bypass, stale-version overwrite,
or loss of Supplier/PO list behavior. First stop rollout and preserve logs and
request IDs. Roll back the matched API/web release only after confirming the
older mapper can safely read the deployed ETA snapshots. Restore the private
backup only under an explicit operator decision acknowledging post-backup write
loss and downtime; never silently reset or erase production data.

## Verification and sign-off

- Automated evidence: see
  [`purchase-p2-permissions-ui-verification.md`](../testing/purchase-p2-permissions-ui-verification.md).
- Browser UAT: not run in this continuation per user instruction; real-role
  fixtures and screenshots remain required before release.
- CI/remote review: not available in this workspace.
- Operator/PIC: **UNASSIGNED — deploy blocked**
- UAT approver: **UNASSIGNED — deploy blocked**
- Release approver: **UNASSIGNED — deploy blocked**

This runbook is preparation evidence only. It does not authorize migration,
reset, deployment, commit, push, PR, merge, or production sign-off.
