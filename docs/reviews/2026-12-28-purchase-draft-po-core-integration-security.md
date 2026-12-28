# Security Review — Draft PO core, integration (T59–T60)

Scope: the merged branch at head 1f6177b05b against the PR base 6649d73614. New code of this step: `apps/api/src/test/purchase/po/po.draft-core.cross-track.test.ts` (T59, test only, no production change). Review focus: the seams between the seven merged tracks (route order and mounts in `po.route.ts`, the bulk submit and the history read on a draft saved through `POST /`, the Recommendation approve history row, the purchase totals route). The track reviews hold the per-track walks (`*-be-basis`, `be-draft`, `be-read`, `be-submit`, `be-totals`, `fe-*` security files).
Skill: backend-security-review
Findings: 0 must fix, 0 should fix
Remediation: none needed (no finding)
Re-review: n/a (no finding)
Status: PASS

## Backend Security Review — integration (apps/api)

Routes reviewed at the seams: `POST /`, `PUT /:slug`, `GET /:slug`, `GET /:slug/history`, `POST /bulk-submit`, `POST /recommendation-approval/approve`, `GET /forecast/recommendation/unit/purchase-totals`. T59 adds no route, no permission key, no migration, no dependency, and no environment variable.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Seam walk
1. Route order (N2, N8): `historyRoute` and `approvalRoute` (with `POST /bulk-submit`) mount before the `/:slug` handlers of `po.route.ts`. The new cross-track test calls `/:slug/history` and `/bulk-submit` through `app.request` on the merged branch; a probe that removed the `historyRoute` mount made 5 of its 7 tests fail with 404, and the mount was restored (nothing from the probe is committed).
2. Permission at each seam: `POST /` and `PUT /:slug` use `requireAnyPerm(...writePermissions)`. `GET /:slug` and `GET /:slug/history` use the three read keys, and the history service checks the category of the PO (`assertPurchaseOrderPermission(..., "read")`, S05). `POST /bulk-submit` uses `requireAnyPerm(...orderPermissions)` then `forbidActAs`, and the service checks the `:order` key of each draft. The purchase totals route needs `forecast:rm:submit` or `forecast:rm:approve`, then `requireReleased`.
3. Forged keys on the draft save: the create and replace schemas are `.strict()`; `source`, `before`, `after`, `type`, actor keys, `status`, and `version` answer 400 (be-draft tests). The history row actor comes from the token, never from the body (S10). The cross-track test shows the actor of `DRAFT_UPDATED` equals the token email.
4. A draft saved through `POST /` flows to the bulk submit unchanged: an incomplete draft fails with `PO_INCOMPLETE` and stays `DRAFT` (no state change on a failed draft); a complete draft reaches `PENDING_APPROVAL` and its history carries `SUBMITTED`. No path skips the completeness gate or the `:order` key.
5. Recommendation approve history (BR20): the first row is written by the system actor in the same transaction as the Draft PO. The read shows `unit_label` and `approver_name` only on `DRAFT_GENERATED` rows. No internal id or token reaches the response (`ResponsePurchaseOrderHistoryRowSchema`).
6. Data from the staging merge (stock opname, T58) is outside the PU1 scope; the staging reviews cover it.

### Coverage (owasp.md)
- A01 Access control / API1 / API5: not found — key per action on every seam route; the category of the PO decides the read (S05); out-of-scope PO is 403/404 by the existing service checks.
- A05 Injection: not found — the new test uses Prisma calls only; no raw SQL is added by this step.
- A06 Insecure design / API6: not found — the bulk submit and the single submit share one gate; the bulk adds no shortcut.
- A08 Data integrity: not found — history rows are written in the transaction of the change; replay and conflict cases sit in the be-submit and be-draft tests.
- A09 Logging: not found — one activity log per bulk request, slugs stripped of control characters (be-submit F2).
- A02, A03, A04, A07, A10, API2–API4, API7–API10: n/a for this step — no config, dependency, crypto, authentication, resource-limit, or third-party change.

## Scan output

Committed source and this file first, then the scan (L158).

```
$ bun run check:security -- --base 6649d73614 --head HEAD
$ bun scripts/check-security-quality.ts --base "6649d73614" --head HEAD
security-quality: PASS (283 changed files, 2 security scope(s))
```
