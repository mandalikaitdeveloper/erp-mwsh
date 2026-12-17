# Security review: be track of the QC final decision (T2–T5)

Date: 2026-12-17
Branch: feature/qc-receiving-final-decision
Plan: docs/plans/2026-12-17-qc-final-decision.md
Position: BE

Scope: apps/api (QC count, quality check, final decision, BA of a count, shared posting of a Penyerahan) and packages/shared/src/qc/incoming
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: `bun run check:security` on the merge base with `origin/main` (result in the plan ledger, row T10).
Status: PASS

## Scope of the walk

New route: `POST /api/app/qc/incoming/:slug/final-decisions`. Changed: the count and the decision requests, and the attachment owner `COUNT`.

- The final decision needs `qc:incoming:decide` and the PO category `read` key. With samples it also needs `qc:issue:write`.
- It makes a `Penyerahan` without `qc:penyerahan:submit`. That is the decision of the user ("langsung otomatis", BR19), not a gap. A reversal still needs its own key.
- A BA of a count needs `qc:incoming:count` and the PO category `receive` key to write. It needs `qc:incoming:read` and the category `read` key to read.

### Coverage (owasp.md)

- Idempotency: not found. The count, the check, and the final decision store scope, key, and hash in their transaction. The scope `QC_INCOMING_FINAL_DECIDE` is its own. AB2 sends the same body twice in parallel.
- Race conditions: not found. Order: PO, Incoming, lot, document numbers, warehouses in id order, stock. The limit of 3 Cek ulang is read under the lot lock (AB5).
- N+1: not found. The final decision reads one lot with fixed queries. One loop awaits per sample, at most 10.
- A01 Access control / API1 / API5 / API7: not found. Checked the keys above, 401 and 403 tests, and no outbound request to a user address.
- A02 Misconfiguration / API8: not found. The final decision has a body limit of 2 MiB before the parse.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. No new raw query. The table name of the attachment owner comes from a constant map.
- A06 Insecure design / API6: not found. See the walk below. A Release at or above Re is allowed by the user with a reason, which the print shows (BR12).
- A07 Authentication / API2: n/a, no change.
- A08 Data integrity: not found. Counts and decisions have no update path. CHECKs hold that a Cek ulang, a HOLD, and a quality Release move no quantity, and that only a HOLD has a BA number.
- A09 Logging and alerting: not found. Each write has an activity log with slugs and document numbers, not the typed reasons.
- A10 Exceptional conditions: not found. A refused destination or a frozen warehouse rolls back the decision, the samples, and the stock (AC19).
- API3 Object properties: not found. Strict requests: a total, a defect source, or a warehouse in the body answers 422 (AB1, AB6).
- API4 Resource consumption: not found. At most 50 lines, 30 photos of 10 MiB, 10 samples, and 5 BA files.
- API9 Inventory: not found. The Postman collection has the new requests.
- API10 Third-party APIs: n/a.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/incoming/:slug/counts` | ok, 422 | ok (AB5) | ok, 403 | ok, 403 of the category | ok: limits of the shared schema | ok: a correction is the only way back | n/a |
| POST `/incoming/:slug/decisions` | ok, 422 (AB7) | ok (AB5) | ok, 403 | ok | ok: at most the undecided quantity | ok | ok: the bytes decide the type |
| POST `/incoming/:slug/final-decisions` | ok, 422 (AB1, AB6) | ok (AB2) | ok, 403 (AB4) | ok, 403 (AB4) | ok: samples at most Good | ok: refused without a quality Release (AB3) | n/a |
| POST, DELETE `/attachment/COUNT/:slug` | ok | ok | ok, 403 | ok | n/a | ok: only while the HOLD is open | ok: size and content |

## Rules and tests

Each rule BR2–BR7 and BR10–BR20 has an API or shared test. BR1, BR8, BR9, BR15, and BR21 live in the form: their tests are in the web track.
Each abuse case AB1–AB7 has an API test.

## Delta: boxes of the Packing List (T13)

- `POST /qc/incoming/:slug/receive` keeps its permission keys and its locks. The request gets `items[].packing_lines`, at most 20 lines per item.
- S10: the server refuses lines whose total differs from `received_qty` (422). S11: the lines are part of the request hash when they are sent.
- S13: a trigger refuses an update and a delete of a saved line. D13: a CHECK refuses a line without boxes or contents.
- S22: the `payload` part grows from 16 KiB to 128 KiB on this route only. 100 items with 20 lines each fit. The two writes are `createMany`.
- Tests: `incoming.receive.test.ts`, `incoming.routes.test.ts`, `incoming.security-review.test.ts`, `qc-check-outcome.migration.test.ts`.

## Delta: Packing List required, opened boxes from the formula (T16)

- `POST /qc/incoming/:slug/receive` keeps its keys, locks, and body limit. The new part `packing_list_files` uses the same size, count, and content checks (S19, S22).
- S11: the hash covers each file with its document type. The same key with the same file as another type answers 409 (AB11).
- D13: the check runs under the row lock, and a constraint trigger repeats it at commit. The check also covers a delete of the last file.
- S10: the server refuses each number other than the formula, also with a typed reason (AB10). The request has no reason field.
- The dropped CHECK on the SJ number removes no row. The SJ is evidence for a claim, so its absence is a decision of the user (README → W5).
- S03: the audit event names the attachments by slug and type, without file content.
- Tests: `incoming.receive.test.ts`, `incoming.count.test.ts`, `incoming.routes.test.ts`, `qc-arrival-document.migration.test.ts`.

## Delta: the release key (BR36)

- S01: `POST /qc/incoming/:slug/final-decisions` needs `qc:incoming:release` instead of `qc:incoming:decide`.
- S01: the service asserts the same key for `REJECT_LOT`, for `RELEASED` on a held lot without a new sample, and for a count Release with the quantity of the open HOLD.
- S14: the release is a separate key, so QC staff who check a lot cannot release it. One account can still hold both keys.
- Accepted: staff can end a Hold with a new check. That check posts no GOOD, because the final decision needs the key.
- S05: `GET /qc/penyerahan/lots` still leaves out the PO categories that the account cannot read. The new status reads only the newest count and check of each lot.
- Deploy: no role gets the key from a migration. Until an administrator grants it, only a system account can release a lot.
- Tests: `incoming.final-decision.test.ts`, `incoming.decision-hold.test.ts`, `incoming.count-outcome.test.ts`, `penyerahan.list.test.ts`.

## Delta: the receipt by the warehouse (BR37–BR40)

- S01: `POST /qc/penyerahan/:slug/receive` needs the new key `qc:penyerahan:receive`. No role gets it from a migration.
- S05: the destination warehouse must be in the warehouse scope of the actor, else 404. The list and the detail show a receiver only the documents of their own warehouses.
- Accepted: a receiver reads the PO number, the item, and the batch of those documents without a PO category key. The answer has no price and no supplier.
- S14: the sender and the person who released a lot cannot receive it. A system account has no exception. A CHECK repeats the rule for the sender.
- S10: the request has no status, receiver, warehouse, or difference. The server computes them. S12: CHECK 0 to the sent quantity.
- S11, D12, D14: the key and the hash are stored with the effect. The document lock comes first in a receipt and in a reversal, so one of the two wins (AB15).
- S13: a posted document never changes. A reversal gives back the received quantity with its own posting.
- D13: `allocated_good_qty` has the CHECK "at most GOOD", so reserved goods cannot leave twice.
- D09: the receipt updates its lines with one statement.
- Tests: `penyerahan.receive.test.ts`, `penyerahan.create.test.ts`, `penyerahan.reverse.test.ts`, `incoming.final-decision.test.ts`, `qc-handover-receipt.migration.test.ts`.
