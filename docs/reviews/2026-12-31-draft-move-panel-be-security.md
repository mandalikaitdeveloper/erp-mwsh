# Backend security review of the move with a quantity per line (draft-move-panel, be)

Scope: apps/api/src/modules/application/purchase/po (supplier-change, split, draft-action), packages/shared/src/purchase/po
Skill: backend-security-review
Findings: 1 medium (S05, AB4). See Findings by rule.
Remediation: F1 fixed test-first in T11 (`3b987bc8b` has the test, `bfa12d5d0` has the check).
Re-review: API tests of `purchase/po` 2385 pass, 0 fail after the fix. API typecheck 0. `check:conventions` 0 error, 1 warning that predates the change. `check:arch` 130 pass.
Status: PASS

## Routes reviewed

No route is new. The change extends two request bodies.

- `GET /api/app/purchase/po/:slug/supplier-options` → `requireAnyPerm(purchase:po:{fragrance,import,local}:write)`
- `POST /api/app/purchase/po/:slug/supplier-change/preview` → the same keys
- `POST /api/app/purchase/po/:slug/supplier-change` → the same keys
- `POST /api/app/purchase/po/:slug/split` and `/split/preview` → the same keys; only shared helpers moved, the behavior stays

## Business rules without a test

None in the backend. BR4–BR13 have tests in `supplier-change.plan.test.ts`, `supplier-change.lines.test.ts`, `supplier-change.races.test.ts`, and
`supplier-change.routes.test.ts`. BR1–BR3, BR14, and BR15 are UI rules of the `fe` track.

## Findings by rule

- F1 (medium, S05, AB4). The write answered 403 for a destination draft of a category without the `:write` key. The preview answered 404.
  The 403 told the caller that the draft exists. Disposition: accepted, fixed. The write now checks the category before the locks and answers 404.
- S10. A row of `lines[]` holds only `line_slug` and `quantity` (strict schema). The server computes the price, the totals, the sign-off, and the Priority.
- S11. The key row, the request hash, and the replay do not change. The hash covers `lines`. A request without `lines` keeps its old hash (L464).
- S12, D13. A quantity is above 0, has at most 2 decimals, and is at most the line quantity. All arithmetic uses `Decimal`.
  `assertWorkOrderSumsUnchanged` compares the total per WO before the commit. The unique key on PO, item, and unit refuses a second line of one item.
- D12, D14. The path (whole draft or move) comes from the locked quantities. The lock order does not change. A stale version answers 409.
- D09. Each write is one batch per kind. No statement runs per line.
- S14, BR11. Another supplier needs a note. The history rows of both drafts name the divided line, so the approver sees the change.
- S02. One activity log row per save. The text names the move when the supplier stays. It holds slugs and counts only.

## Coverage (owasp.md)

- Idempotency: not found. Checked: two parallel saves and one later replay give one move (`supplier-change.races.test.ts`, AB5).
- Race conditions: not found. Checked: two parallel moves of one line give one success and one 409 (AB6); a held-lock test changes the draft under a waiting save.
- N+1: not found. Checked: `writePartMoves`, `moveAndJoinLines`, and `createDraftCopies` write in batches.
- A01 Access control / API1 / API5 / API7: found F1, fixed. 401, 403, and 404 have route tests. No outbound call.
- A02 Misconfiguration / API8: n/a. No configuration, CORS, or header change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret, token, or password code.
- A05 Injection: not found. Raw queries are tagged templates. User text goes into history columns, not into a log message.
- A06 Insecure design / API6: not found. AB1–AB7 each have a test.
- A07 Authentication / API2: n/a. Authentication code does not change.
- A08 Data integrity: not found. History rows are inserts only. The move writes `DRAFT` rows only.
- A09 Logging and alerting: not found. Activity log on the write, none on a replay. No alerting rule exists.
- A10 Exceptional conditions: not found. Typed errors only; a throw rolls the transaction back, and the tests compare a snapshot.
- API3 Object properties: not found. The response schemas do not change; forged keys answer 400 (AB2).
- API4 Resource consumption: not found. `lines` holds 1 to 100 rows. The result limit of a draft stays.
- API9 Inventory: not found. No new route. The Postman example follows in T21.
- API10 Third-party APIs: n/a. The exchange rate path does not change.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST supplier-change | ok (AB2, 400) | ok (AB5, AB6) | ok (403) | ok (AB3 403 on the supplier category, AB4 404 after F1) | ok (AB1 422, AC6 400) | ok (`DRAFT` only, paid term refused) | n/a |
| POST supplier-change/preview | ok (400) | ok (writes nothing) | ok (403) | ok (404) | ok (cause or 400) | ok | n/a |
