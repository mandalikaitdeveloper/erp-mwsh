# Frontend security evidence — unit conversion

Skill: frontend-security-review
Scope: apps/web changes in `971a65c6e..56de4b56f`, their item and master unit callers, and the planned API contract.
Findings: F1–F4 medium; F5–F6 low. Backend route enforcement remains unverified until the backend merge.
Remediation: Pending. This checkpoint makes no source changes.
Re-review: Checklist and UI mapping reviewed against `56de4b56f`; no fixes were applied. Typecheck passed; logic tests passed 441; UI tests passed 397; parity passed with one expected orphan module warning.

## Findings

1. **Medium F1 — Cek hitung excludes the base unit (BR5, BR15, AC4).** `apps/web/src/features/master/unit-conversion/components/unit-conversion-check.tsx:16` builds both selectors solely from `detail.units`. `docs/modules/master/unit-conversion/api.md` states that `units[]` excludes the base. The user cannot convert to or from KG in the documented example. Include `detail.base_unit` in both selectors and test with a contract-shaped response.
2. **Medium F2 — Cek hitung loses decimal precision (BR5, FA10).** `apps/web/src/features/master/unit-conversion/components/unit-conversion-check.tsx:44` converts the server decimal string to `Number`. Large permitted conversion paths can exceed safe integer precision or become infinity. Format the decimal string directly and test large values and six-place fractions.
3. **Medium F3 — Item panels can show stale conversion values after a save (BR9, FD05).** `apps/web/src/features/master/unit-conversion/use.unit-conversion.ts:21` invalidates only the master key. Item detail and list use a different key at `apps/web/src/features/item/item-unit-conversion.queries.ts:5`. The default query stale time is 15 minutes in `apps/web/src/lib/query.ts:14`. A subsequent item panel can show old ratios or options after a conversion changes. Invalidate both key families on create, update, and delete, and test the next read.
4. **Medium F4 — Unit lookup silently omits units beyond the first page (AC1, AC14).** `apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:27` requests only 500 units. The level and base selectors receive only those items. A larger catalog makes other existing units unavailable and may hide values on edit. Use a searchable or paginated lookup and test an item outside the first page.
5. **Low F5 — Unknown errors are rendered verbatim (FS06).** `apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:51` displays any `Error.message`. A non-API exception can expose technical details. Show the API message only for `ApiClientError`, and use a generic Indonesian message for other errors.
6. **Low F6 — The edit panel omits the documented item count.** `apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:55` renders the name and form but not `item_count`. Add the count or update the approved UI decision through its owner.

Section result: FAIL — four medium and two low findings remain open.

## UI Elements coverage (L230)

Backend route permissions are planned, not verified in this FE worktree. Paths are relative to `apps/web/src/`.

| Element | Component path:line | Result |
|---|---|---|
| Conversion table row | `features/master/unit-conversion/components/table/columns.tsx:19` | Match |
| Conversion search | `features/master/unit-conversion/components/unit-conversion-list.tsx:20` | Match |
| Tambah Konversi | `features/master/unit/components/index.tsx:66` | Match |
| Ubah / Lihat | `features/master/unit-conversion/components/table/columns.tsx:12` | Match |
| Hapus row action | `features/master/unit-conversion/components/table/columns.tsx:13` | Match |
| Load edit | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:26` | Mismatch: item count absent (F6) |
| Nama | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:57` | Match |
| Satuan dasar | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:27` | Mismatch: first 500 only (F4) |
| Level rows | `features/master/unit-conversion/components/unit-conversion-level-rows.tsx:16` | Mismatch: first 500 only (F4) |
| Tambah create | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:38` | Match; route enforcement pending |
| Simpan edit | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:40` | Match; route enforcement pending |
| Cek hitung | `features/master/unit-conversion/components/unit-conversion-check.tsx:16` | Mismatch: base omitted and precision loss (F1, F2) |
| Conversion field errors | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:44` | Match for mapped details |
| Delete confirm message | `features/master/unit-conversion/components/table/columns.tsx:14` | Match |
| Delete confirm action and 409 | `features/master/unit-conversion/use.unit-conversion.ts:36` | Match; route enforcement pending |
| Item conversion select | `features/item/components/item-unit-conversion-field.tsx:30` | Mismatch: cached options can remain stale (F3) |
| Item unit lines | `features/item/components/item-unit-conversion-field.tsx:15` | Mismatch: cached ratios can remain stale (F3) |
| Item Simpan | `features/item/rm/rm-item-form.schema.ts:25`; `features/item/fg/builder/builder.utils.ts:24` | Match; backend integrity pending |
| Item field errors | `features/item/rm/components/rm-item-form-sheet.tsx:116`; `features/item/fg/builder/components/fg-builder-form.tsx:138` | Match |
| Unit delete row and bulk | `features/master/unit/components/table/columns.tsx:75`; `features/master/unit/use.unit.ts:82` | Match for server message; backend conflict check pending |

Section result: 14 match, 6 mismatch. Route enforcement and backend behavior require verification after merge.

## Permission matrix coverage (L230)

| Action | UI evidence | Result |
|---|---|---|
| Open unit page and tab | `app/(application)/master/unit/index.tsx:11`; `components/layout/sidebar.config.ts:202` | Match: unit read guard; backend pending |
| Read conversion and calculate | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:26`; `features/item/components/item-unit-conversion-field.tsx:15` | Partial: planned detail access represented; calculate excludes base (F1); backend pending |
| Create conversion | `features/master/unit/components/index.tsx:66`; `features/master/unit-conversion/components/unit-conversion-sheet.tsx:25` | Match for UI gate; backend pending |
| Change conversion | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:25` | Match for UI gate; backend pending |
| Delete conversion | `features/master/unit-conversion/components/table/columns.tsx:13` | Match for UI gate; backend pending |
| Read global picker list | `features/item/item-unit-conversion.queries.ts:7` | Match for client; global backend exception pending |
| Select on item | `features/item/components/rm-item-list.tsx:53`; `app/(application)/item/fg/index.tsx:11` | Match for UI access; backend pending |

Section result: six UI matches and one partial. Backend permission checks remain pending.

## Coverage (owasp.md)

- Idempotency: not found: conversion schemas have no idempotency key; writes rely on server uniqueness and version checks, pending backend verification. Item forms use their existing uncertain-outcome handling.
- Race conditions: not found: update sends the loaded version; server atomicity and parallel tests require backend verification. The conversion submit has no synchronous single-flight guard; server uniqueness and version enforcement remain authoritative.
- N+1: not found: conversion lists use one paged request; detail queries are keyed per selected conversion. Service tests assert calls.
- A01 Access control / API1 / API5 / API7: not found: UI permission layers checked above; backend route checks pending. Tenant isolation is n/a under S09. No new user-provided URL.
- A02 Misconfiguration / API8: not found: transport and configuration unchanged; existing CSP gap is outside this diff.
- A03 Supply chain: n/a: no dependencies changed.
- A04 Cryptography: n/a: no cryptography or credential storage changed.
- A05 Injection: not found: React text rendering used; no new raw HTML or print builder.
- A06 Insecure design / API6: found: F1–F4 can misstate or prevent conversion work. Server validation and permission enforcement require backend verification.
- A07 Authentication / API2: n/a: no authentication or token logic changed.
- A08 Data integrity: found: F2 and F3 can display inaccurate or stale values; activity logging remains a backend check.
- A09 Logging and alerting: n/a: no logging or alerting changes; backend logging requires verification.
- A10 Exceptional conditions: found: F5 exposes unknown error messages.
- API3 Object properties: not found: request DTOs carry user-entered data and version; backend validation and field authorization remain pending.
- API4 Resource consumption: not found: list pages and levels are bounded; F4 identifies an incomplete lookup rather than an unbounded fetch.
- API9 Inventory: n/a: backend routes and Postman inventory are outside this FE checkpoint.
- API10 Third-party APIs: n/a: no third-party integration changed.

Section result: FAIL — F1–F4 remain open; backend verification is pending.

Status: FAIL
