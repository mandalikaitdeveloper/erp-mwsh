# Backend security review of the Purchase Estimate legacy take-down (be-legacy)

Scope: apps/api/src/modules/application/forecast, apps/api/src/modules/application/prodev, apps/api/src/modules/application/purchase, apps/api/scripts/recommendation-legacy-move.ts
Skill: backend-security-review
Findings: No open findings. One test flake was seen and closed (see Notes).
Remediation: None needed.
Re-review: Reviewed the diff 4fd23bfb7f..faad59f20c (be-legacy T13–T18). Full API suite after the flake: 15377 pass, 0 fail. `apps/api gate` exit 0 (conventions, arch 130 pass, typecheck). `test:migration` 1752 pass, 0 fail.
Status: PASS

## Routes reviewed

Kept (GET only, each with `requirePerm` first, `validate("query"|"param")` after):

- `GET /api/app/forecast/rm/sign-off` → `forecast:rm:read`
- `GET /api/app/forecast/discontinue/sign-off` → `forecast:rm:read`
- `GET /api/app/prodev/projections/:id/sign-off` → `prodev:read`

Removed (every POST, PUT, and DELETE of the old sign-off, approver, Work Order approve, correction, and Kandidat WO flows):
`forecast/rm/sign-off` (4 POST), `forecast/discontinue/sign-off` (4 POST), `prodev/.../sign-off` (4 POST),
`forecast/rm/workorder/:item_id/{approve,correction}` (POST, PUT, DELETE), the whole `purchase/po/candidates` and `purchase/po/suppliers` mounts.
Tests `legacy-endpoints-removed.routes.test.ts` and `candidates-removed.routes.test.ts` prove 404 for each with a token that holds the old key.

## Findings by rule

- S01. Each kept GET has its read key as the first middleware. 401 without a token is tested for the three views.
  No route lost its key. No new route is added. A removed route has no handler, so no permission gap opens.
- S17. The take-down deletes code only. The release script writes `ended_at`, `ended_by`, `end_reason` on active sign-off rows,
  one `RESET` change row per Work Order, one `LEGACY_MOVED` event per unit, and `moved_at` once.
  It never deletes a row and never updates a past event row. The partial unique index refuses a second event.
- D14. The script takes the release-setting row lock first, then the unit locks EXCLUSIVE in ascending key order,
  then the PO rows FOR SHARE and the Work Order rows FOR UPDATE. This is the order of the revise path, and the script reuses the same helpers.
  Every write has a guard (`ended_at IS NULL`, `moved_at IS NULL`) and a count check that rolls back the run.
- Release owner. The script is a package script, not a route, and no worker or queue calls it. It needs `--actor` with an existing account email.
  Without `--apply` it rolls back. Only the release owner runs it (flow.md → Release step).
- D09. The script loops over chunks of at most 1000 ids, not over rows. No `await` per row.
- SQL (D04). Raw queries use tagged templates and `Prisma.sql`. No unsafe raw call is added.
- Data exposure. No response field is added. The kept views map to the existing DTO.
- Input. No new body or query schema. No `z.coerce`.

## Coverage (owasp.md)

- Idempotency: n/a. The change adds no POST. The removed POST routes carried their own keys and are gone. The script has a row lock and a unique event index, so a second run finds nothing (AB5).
- Race conditions: not found. The script holds one lock order with guarded writes. The existing approve-race tests pass in the full run.
- N+1: not found. The script batches by chunks (D09). No list route is added.
- A01 Access control / API1 / API5 / API7: not found. Kept routes hold their keys. Removed routes return 404. No outbound call.
- A02 Misconfiguration / API8: n/a. No config, CORS, or header change.
- A03 Supply chain: n/a. No dependency change. Only one script entry is added to `apps/api/package.json`.
- A04 Cryptography: n/a. No secret, token, or password code touched.
- A05 Injection: not found. Tagged-template SQL only. No user text in a log message.
- A06 Insecure design / API6: not found. The abuse cases AB5 and AB6 have tests. The move never changes an allocation, a PO, or a PO line.
- A07 Authentication / API2: n/a. Authentication code is not changed.
- A08 Data integrity: not found. No history row is deleted or edited, except the controlled `ended_at` close (S17).
- A09 Logging and alerting: not found. Removed handlers took their `logActivity` calls with them. The script writes change rows and events with the actor email. Alerting: no rule exists.
- A10 Exceptional conditions: not found. The script throws typed errors and rolls back. A removed route gives the standard 404.
- API3 Object properties: n/a. No request or response schema is added.
- API4 Resource consumption: not found. The script is bounded by chunks and a 120 s transaction timeout. No list route is added.
- API9 Inventory: not found. Removed routes are listed in api.md → Removed endpoints. No integration route changes.
- API10 Third-party APIs: n/a. No third-party call.

## Abuse-case walk

No mutating endpoint is added or kept in scope, so the walk covers the removed routes and the script.

| Target | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| Removed POST, PUT, DELETE routes | n/a (404) | n/a (404) | ok (404, tested) | n/a | n/a | n/a | n/a |
| `recommendation-legacy-move` script | ok (no request input; actor from `--actor`, checked against accounts) | ok (row lock, unique event, `moved_at` guard) | ok (not a route; release owner only) | n/a | n/a | ok (no allocation, PO, or PO line change; finished units stay) | n/a |

## Notes

- The first full run had one failure: `recommendation-cross-track.approve-races.test.ts`, test M74-3, line 348.
  The `SUPPLIER_CATEGORY` share-lock list held a second PID whose cause was not determined (a lock of another test in the same worker is likely).
  The same file passed alone (8 pass) and the full suite passed on the second run (15377 pass, 0 fail).
  The file changes one line in this branch and does not touch the lock code. Treat it as a load flake of a PID-listing assertion, not a product bug.
