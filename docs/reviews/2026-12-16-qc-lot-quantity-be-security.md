# Security review: be track of the QC lot quantity plan (T8–T17)

Date: 2026-12-16
Branch: feature/qc-lot-inspection
Plan: docs/plans/2026-12-16-qc-lot-quantity.md
Position: BE
Checkpoint: T18

Scope: apps/api (QC incoming count, count correction, Terima Fisik; purchase tracking reads; purchase coverage; notifications)
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: `bun run check:security` on the merge base with `origin/main` (result in the plan ledger, row T18).
Status: PASS

## After the CODE review (commit `ebe1fe2cf` and `58f7a753c`)

The author walked the changed files again. No new finding.

- Idempotency: a stored response from before the release now gets its missing fields from a default, so a replay answers 200 again. The hash, the key, and the actor scope did not change. A test uses one key with two actors.
- Data integrity: an edit of a shipment on its way is allowed on a PO that a surplus completed. The shipment room and the stale version check still limit it.
- Object properties: a notification row holds the source of its own type only, and the shared schema checks it.

## Scope of the walk

No route is new. Every route of `qc/incoming`, `purchase/tracking`, and `me/notification` keeps its gate.

- The count needs `qc:incoming:count` and the PO category `read` and `receive` keys. The service checks the category under the PO lock.
- The correction route keeps its union gate. The service checks the key of the correction kind before any write.
- `Terima Fisik` needs `qc:incoming:receive` and the same category keys.
- The tracking reads need `purchase:tracking:read`. The category filter applies before the page, the count, and the new flags.
- The bell reads only the rows of the token account, in the categories that the token can still read.

### Coverage (owasp.md)

- Idempotency: not found. The hash of a count covers every field of the box entry, and the key is stored in the transaction of the count. A replay writes no count, posting, or notification (AB3).
- Race conditions: not found. The order stays PO, shipment, Incoming, lot, warehouse, stock. The remainder of BR24 is read after the PO lock, so two counts of one PO item run one after the other (AB4).
- N+1: not found. A test counts the queries of both tracking lists and of the shipment page: one PO and three POs give the same number. A count writes its lines and its findings with one statement each.
- A01 Access control / API1 / API5 / API7: not found. Checked the gates above, 404 outside the category (AB7), and no outbound request.
- A02 Misconfiguration / API8: not found. The 2 MiB body limit of the count and the correction stays.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. The new raw query (`loadShortItemIds`) is a tagged template with bound ids.
- A06 Insecure design / API6: not found. See the walk below.
- A07 Authentication / API2: n/a, no change.
- A08 Data integrity: not found. Counts, lines, and findings have no update path, and a trigger refuses one (BR13). A correction adds rows.
- A09 Logging and alerting: not found. The activity log of each write stays. It holds the slug, not the typed reasons.
- A10 Exceptional conditions: not found. Each refusal is an `AppError`, and a refusal after the reversal rolls the reversal back.
- API3 Object properties: not found. The request objects are strict, so a computed value in the body answers 422 (AB1). Purchasing reads the note and the typed reasons of a count, as BR32 says. It reads no name of the person who counted.
- API4 Resource consumption: not found. At most 20 baris isi, 500 findings, 500 weights, and one lot per request. Each tracking page keeps its `take` limit.
- API9 Inventory: n/a, no new route. The Postman examples change in the docs task (T34).
- API10 Third-party APIs: n/a.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/:slug/counts` | ok, 422 (AB1) | ok (AB3) | ok, 403 | ok, 403 of the category | ok: 0 or more, at most 1.000.000.000; above 110% needs the confirmation (AB2) | ok: a counted lot is refused (BR7) | n/a |
| POST `/:slug/corrections` (COUNT) | ok, 422 | ok | ok, 403 | ok | ok: stock below 0 is refused (AB8) | ok: only the last count, and no decision after it | n/a |
| POST `/:slug/receive` | ok | ok | ok, 403 | ok | ok: above 110% of its own shipment is refused (AC29) | ok: only `AWAITING_RECEIPT`, and no cancelled PO | unchanged |

The receive no longer reads the PO remainder (BR26). The own shipment is the limit instead. The shipment save still checks
its quantity against the shipment room, and QC cannot edit the items of an Incoming that comes from a shipment.

## Rules and tests

Each rule of this plan (BR1–BR34, BR43) and each abuse case AB1–AB4 and AB6–AB8 has a test. AB5 belongs to the second plan.
