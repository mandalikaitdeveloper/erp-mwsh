# Security review: be track of the QC lot quality and release plan (T9–T24, T47, T48)

Date: 2026-12-16
Branch: feature/qc-lot-inspection
Plan: docs/plans/2026-12-16-qc-lot-quality-release.md
Position: BE
Checkpoint: T25

Scope: apps/api (QC decision, attachment, Goods Issue, Penyerahan, Terima Fisik, release step; PO reject follow-up; forecast stock reads)
Skill: backend-security-review
Findings: 1. `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts` (D13, E04), medium: a `Penyerahan` took the whole GOOD of a lot. It did not subtract GOOD that a draft of the removed handover still reserves. The CHECK `qc_lots_allocation_check` kept the data correct, but the answer was a 500. Severity count: High 0, Medium 1, Low 0.
Remediation: 1. The list and the save use the free GOOD (`freeOf`), as the Goods Issue does. Two tests failed first. AB10 of lot-release names the case.
Re-review: the Penyerahan suite passes (46 cases), and `bun run check:security` on the merge base with `origin/main` (result in the plan ledger, row T25).
Status: PASS

## Open question for the deploy

A lot with an old reservation can never hand over, issue, or correct the reserved part: no screen ends the old draft. The local copy of
production has no QC lot, so its age decides nothing. Count `allocated_good_qty > 0` on production before the deploy.

## Scope of the walk

New routes: five of `/api/app/qc/penyerahan`, `GET /qc/incoming/:slug/defect-photos/:photoSlug`, and
`GET /purchase/po/:slug/reject-followups/photos/:photoSlug`. Changed: the decision (multipart), the attachment owner `DECISION`.

- `Penyerahan` has one key per action: read, submit, reverse. The service checks the PO category of every lot, also for a replay.
- The decision needs `qc:incoming:decide`. The BA file needs the same key to write and `qc:incoming:read` to read.
- A photo link needs the read key and the PO category. It answers 404 for a photo of another Incoming or PO (AB12).
- The release step has no route. An operator runs it on the server, and it writes only with `--apply`.

### Coverage (owasp.md)

- Idempotency: not found. The decision, the BA upload and delete, the `Penyerahan`, and its reversal store scope, key, and hash in their transaction. The hash of a decision holds the SHA-256 of each photo. The release step ends each lot with one audit event, read again under the lot lock.
- Race conditions: not found. Order: PO, Incoming, lot, warehouses in id order, stock. Tests run two `Penyerahan`, a `Penyerahan` with a Goods Issue, and one with a correction at the same time (AB2, AB6, AB8, AB16).
- N+1: not found. The lists read one page with fixed queries. Two loops await per row, each with a reason: at most 10 samples of one decision, and one transaction per lot of the release step.
- A01 Access control / API1 / API5 / API7: not found. Checked the gates above, the category filter before the page and the count, and no outbound request to a user address.
- A02 Misconfiguration / API8: not found. The body limit of the decision (101 MiB) and of the BA (11 MiB) runs before the parse.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. Raw queries are tagged templates with bound values. The search escapes `%` and `_`. Table names of the attachment owner come from a constant map.
- A06 Insecure design / API6: not found. See the walk below.
- A07 Authentication / API2: n/a, no change.
- A08 Data integrity: not found after the fix. Decisions, baris cacat, and photos have no update path, and a trigger refuses one. A correction and a reversal add rows. CHECKs hold the status, the place, and the balance.
- A09 Logging and alerting: not found. Each write has an activity log with slugs and document numbers, not the typed reasons. The release step has no request, so its record is the audit event.
- A10 Exceptional conditions: not found after the fix. A failed photo store or a failed save removes the stored objects (AB9).
- API3 Object properties: not found. Strict requests: a warehouse, an FG, a recommendation, or a BA number in the body answers 422 (AB1, AB5). The timeline shows no audit payload, so the stored FG ids stay inside.
- API4 Resource consumption: not found. At most 50 baris cacat, 30 photos of 10 MiB, 10 samples, 50 lots per document, and 5 BA files.
- API9 Inventory: n/a for the code. The Postman folder comes in the docs task (T41).
- API10 Third-party APIs: n/a.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/incoming/:slug/decisions` | ok, 422 (AB5, AB15) | ok | ok, 403 | ok, 403 of the category | ok: at most the undecided quantity | ok: a correction is the only way back | ok: the bytes decide the type (AB10) |
| POST `/attachment/DECISION/:slug` | ok | ok | ok, 403 | ok (AB14) | n/a | ok: a corrected HOLD takes no file | ok: size and content |
| DELETE `/attachment/DECISION/:slug/:file` | ok | ok | ok, 403 | ok (AB14) | n/a | ok: only while the HOLD is open (AB17) | n/a |
| POST `/penyerahan` | ok, 422 (AB1, AB5) | ok (AB3) | ok, 403 | ok (AB4) | fixed: the free GOOD (AB10) | ok: only RELEASE in Gudang QC (AB7) | n/a |
| POST `/penyerahan/:slug/reverse` | ok | ok (AB3) | ok, 403 | ok (AB4) | ok: refused when the warehouse holds less | ok: once, with a reason | n/a |

## Rules and tests

Each rule of S2 (BR35–BR42, BR44, BR45, BR47–BR57) and S3 (BR1–BR6, BR11–BR22) has an API, shared, or web test. BR46 is a text of the
form, and S3 BR7–BR10 are prints: their tests are in the web track. Each abuse case AB5 and AB9–AB17 of S2, and AB1–AB10 of S3 has a test.
