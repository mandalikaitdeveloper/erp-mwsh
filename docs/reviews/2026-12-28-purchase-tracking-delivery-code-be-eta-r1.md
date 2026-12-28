# CODE review r1 — purchase-tracking-delivery be-eta

- Reviewed commit: `21ef101cad` (diff `d293fa81dc..21ef101cad`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca worker)

## Reply — pu4-beeta-c1-s1

Verdict: APPROVED  
Summary: No high or medium findings were identified in the be-eta slice. The ETA revision path uses permission checks, scoped PO lookup, a version guard, an idempotent command, and transactional journal writes.

Findings:
- None.

Coverage: Reviewed the required project instructions and product context; tracking-simplify module docs and the full plan, including be-eta ownership and ledger sections; the saved diff; the ETA helper, PO amend and approval writers, ETA history helper, tracking controller, route, and service paths; the listed security and code-review guidance; and the testing policy. Checked the ETA routes for explicit permissions and activity logging, ETA write scope and validation, history construction, and transaction/version handling. Integrity classes: Idempotency — checked command key, request hash, replay behavior, and journal transaction. Race conditions — checked PO locking and version-guarded update. N+1 — checked history’s batched SQL and unshipped quantity’s grouped read. OWASP coverage: A01 Access control / API1 / API5 / API7 — not found: checked route guards, service PO lookup, and no user-supplied URL in the reviewed ETA paths. A02 Misconfiguration / API8 — not found: checked the route body limit; broader app configuration was outside the slice. A03 Supply chain — n/a: no dependency changes in the reviewed slice. A04 Cryptography — n/a: no credential or cryptographic changes. A05 Injection — not found: checked tagged SQL in the ETA history helper and no raw request SQL. A06 Insecure design / API6 — not found: checked ETA eligibility, server-derived actor, and write constraints. A07 Authentication / API2 — n/a: no authentication changes. A08 Data integrity — not found: checked ETA history writes and transactional updates; no posted-record mutation path was identified. A09 Logging and alerting — not found: checked mutation activity logging; alerting was outside the slice. A10 Exceptional conditions — not found: checked validation and conflict paths in the ETA mutation. API3 Object properties — not found: checked validated request DTOs and service-derived actor. API4 Resource consumption — not found: checked request body limiting and paginated ETA history. API9 Inventory — n/a: no public or integration routes changed. API10 Third-party APIs — n/a: no third-party API calls changed.

Limitations: Tests and gates were not run, as instructed.

## Reply — pu4-beeta-c1-s2

Verdict: APPROVED  
Summary: No high or medium findings are open in Slice 2. The PO ETA cleanup additions preserve the required delete order for the restrictive foreign key, and the approval tests add coverage for ETA-row creation, the null-ETA case, and conflict preservation.

Findings:
- None.

Coverage:
### Coverage (owasp.md)
- Idempotency: not found; Slice 2 changes add no idempotent mutation path.
- Race conditions: not found; reviewed the approval race test and ETA-row approval cases.
- N+1: not found; Slice 2 changes add no query loop.
- A01 Access control / API1 / API5 / API7: n/a; Slice 2 adds no route or authorization behavior.
- A02 Misconfiguration / API8: n/a; Slice 2 changes no runtime configuration.
- A03 Supply chain: n/a; Slice 2 changes no dependencies.
- A04 Cryptography: n/a; Slice 2 changes no cryptographic behavior or secrets.
- A05 Injection: not found; reviewed cleanup predicates and the added approval tests; no dynamic SQL or user-controlled query construction was added.
- A06 Insecure design / API6: not found; the approval tests cover ETA initialization and existing-row preservation.
- A07 Authentication / API2: n/a; Slice 2 changes no authentication behavior.
- A08 Data integrity: not found; cleanup deletes the ETA row before PO cleanup, and the approval path tests cover the new row’s lifecycle.
- A09 Logging and alerting: n/a; Slice 2 changes no logging behavior.
- A10 Exceptional conditions: not found; no new error handling or exposed error text was added.
- API3 Object properties: n/a; Slice 2 changes no request or response properties.
- API4 Resource consumption: n/a; Slice 2 changes no endpoint or resource bounds.
- API9 Inventory: n/a; Slice 2 adds no route.
- API10 Third-party APIs: n/a; Slice 2 adds no outbound API use.

Limitations: Tests and gates were not run, as instructed. The review is limited to Slice 2’s PO test and fixture changes, with the plan and module documentation used for context.

## Reply — pu4-beeta-c1-s4

Verdict: APPROVED

Summary: **[Certain]** Lima berkas memenuhi cakupan T13 yang diminta, termasuk guard, error utama, konflik versi, aturan reason, urutan history, dan pagination. Fixture menghapus baris ETA sebelum PO; inventaris memuat 17 route dengan dua route ETA dan urutan guard yang sesuai.

Findings:
- None.

Coverage: Membaca kelima berkas sesuai rentang yang diminta dan diff `d293fa81dc..HEAD`; memeriksa baris AC11, AC12, AC26, AC28, BR7, BR8, BR19, BR20, BR22, kontrak API, kebijakan tes, serta task T13. Tidak menjalankan tes atau mengubah berkas. **[Certain]** `team:whoami` gagal memeriksa mode karena `origin/staging` tidak terjangkau.

## Dispositions

- Slices 1 and 2: APPROVED, 0 findings.
- Slice 3 gave no verdict three times (inputs cut, then a refusal on the security wording). The orchestrator checked mechanically that the slice's seven po.* test files only add `purchaseTrackingPoEta.deleteMany` lines, and replaced the slice with slice 4: a narrow test-quality review of the five substantive ETA test files. Slice 4: APPROVED, 0 findings.
- Security evidence: T25 (442496db53) full form, Status PASS; 1 low (eta_date has no upper bound) rejected: locked contract, data quality only.
Track be-eta settled.
