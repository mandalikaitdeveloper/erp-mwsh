# Security review of RM history revocations

Scope: apps/api/src/modules/application/forecast/recommendation, packages/shared/src/forecast/recommendation, apps/web/src/features/forecast/recommendation
Skills: backend-security-review, frontend-security-review
Findings: No open security findings.
Remediation: None required.
Re-review: Checked read scope, SQL, event fields and rendered actor through b9149871a8.
Status: PASS

## Backend

- The route requires the existing read keys, release and validated query. The service checks the requested scope before querying.
  Unit matching includes group, month and year. Only RM rows qualify for the additional event.
- Static SQL inside the tagged template uses the stored two-role enum. Both count and page use the same relation.
  The API tests cover unauthenticated, forbidden and invalid requests, page boundaries and fixed query counts.
- The end email is the recorded actor. No signature URL or new personal field is returned.
  This read introduces no mutation, lock, retry, audit write, permission, background work, token, secret or configuration change.

## Frontend

- The shared decoder validates both new events. React renders text, including the end email, without HTML injection.
  No client-side merge, URL change, storage, logging or extra request is involved.
- Other events keep the existing name and email fallback. Route access, sessions, loading and retry behavior are unchanged.
- Targeted verification covers both roles with display names, the WIB timestamp and the existing history tab tests.
  The user deferred the full suite until push.
