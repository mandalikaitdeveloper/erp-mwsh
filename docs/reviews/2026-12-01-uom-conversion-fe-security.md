# Frontend security evidence — unit conversion

Skill: frontend-security-review
Scope: apps/web changes in `971a65c6e..ed7cc45a8`, their item and master unit callers, and the planned API contract.
Findings: F1, F2, F3, F5, and F6 fixed; F4 rejected by the orchestrator. Backend route enforcement remains unverified until the backend merge.
Remediation: F1, F2, F3, F5, and F6 fixed in `ed7cc45a8`. F1 adds the base to both selectors. F2 shares one exact decimal formatter across both features. F3 uses the shared `master.unit-conversion` query root. F5 shows a generic message for unknown errors. F6 shows the item count. F4 rejected: the existing unit picker requests 100, the contract caps requests at 500, and development had four units on 2026-12-01 (orchestrator evidence).
Re-review: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (4,963 logic tests; one existing F005 warning); `bun run --cwd apps/web test:ui src/test/master-unit-conversion src/test/master-unit src/test/item` exit 0 (401 tests); `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` exit 0 (no hit); `bun run check:parity` exit 0 (one expected orphan warning).

## Findings

The descriptions below record the checkpoint state at `56de4b56f`.

1. **Medium F1 (fixed `ed7cc45a8`) — Cek hitung excludes the base unit (BR5, BR15, AC4).** `apps/web/src/features/master/unit-conversion/components/unit-conversion-check.tsx:16` builds both selectors solely from `detail.units`. `docs/modules/master/unit-conversion/api.md` states that `units[]` excludes the base. The user cannot convert to or from KG in the documented example. Include `detail.base_unit` in both selectors and test with a contract-shaped response.
2. **Medium F2 (fixed `ed7cc45a8`) — Cek hitung loses decimal precision (BR5, FA10).** `apps/web/src/features/master/unit-conversion/components/unit-conversion-check.tsx:44` converts the server decimal string to `Number`. Large permitted conversion paths can exceed safe integer precision or become infinity. Format the decimal string directly and test large values and six-place fractions.
3. **Medium F3 (fixed `ed7cc45a8`) — Item panels can show stale conversion values after a save (BR9, FD05).** `apps/web/src/features/master/unit-conversion/use.unit-conversion.ts:21` invalidates only the master key. Item detail and list use a different key at `apps/web/src/features/item/item-unit-conversion.queries.ts:5`. The default query stale time is 15 minutes in `apps/web/src/lib/query.ts:14`. A subsequent item panel can show old ratios or options after a conversion changes. Invalidate both key families on create, update, and delete, and test the next read.
4. **Medium F4 (rejected by orchestrator) — Unit lookup silently omits units beyond the first page (AC1, AC14).** `apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:27` requests only 500 units. The level and base selectors receive only those items. A larger catalog makes other existing units unavailable and may hide values on edit. Use a searchable or paginated lookup and test an item outside the first page.
5. **Low F5 (fixed `ed7cc45a8`) — Unknown errors are rendered verbatim (FS06).** `apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:51` displays any `Error.message`. A non-API exception can expose technical details. Show the API message only for `ApiClientError`, and use a generic Indonesian message for other errors.
6. **Low F6 (fixed `ed7cc45a8`) — The edit panel omits the documented item count.** `apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:55` renders the name and form but not `item_count`. Add the count or update the approved UI decision through its owner.

Section result: PASS — five findings fixed and one rejected. Backend verification remains pending.

## UI Elements coverage (L230)

Backend route permissions are planned, not verified in this FE worktree. Paths are relative to `apps/web/src/`.

| Element | Component path:line | Result |
|---|---|---|
| Conversion table row | `features/master/unit-conversion/components/table/columns.tsx:19` | Match |
| Conversion search | `features/master/unit-conversion/components/unit-conversion-list.tsx:20` | Match |
| Tambah Konversi | `features/master/unit/components/index.tsx:66` | Match |
| Ubah / Lihat | `features/master/unit-conversion/components/table/columns.tsx:12` | Match |
| Hapus row action | `features/master/unit-conversion/components/table/columns.tsx:13` | Match |
| Load edit | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:26` | Match: item count shown (F6 fixed) |
| Nama | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:58` | Match |
| Satuan dasar | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:27` | Match with accepted limit: F4 rejected by orchestrator |
| Level rows | `features/master/unit-conversion/components/unit-conversion-level-rows.tsx:16` | Match with accepted limit: F4 rejected by orchestrator |
| Tambah create | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:38` | Match; route enforcement pending |
| Simpan edit | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:40` | Match; route enforcement pending |
| Cek hitung | `features/master/unit-conversion/components/unit-conversion-check.tsx:17` | Match: base selector and exact decimal format fixed (F1, F2) |
| Conversion field errors | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:44` | Match for mapped details |
| Delete confirm message | `features/master/unit-conversion/components/table/columns.tsx:14` | Match |
| Delete confirm action and 409 | `features/master/unit-conversion/use.unit-conversion.ts:36` | Match; route enforcement pending |
| Item conversion select | `features/item/components/item-unit-conversion-field.tsx:26` | Match: shared invalidation root (F3 fixed) |
| Item unit lines | `features/item/components/item-unit-conversion-field.tsx:11` | Match: shared invalidation root (F3 fixed) |
| Item Simpan | `features/item/rm/rm-item-form.schema.ts:25`; `features/item/fg/builder/builder.utils.ts:24` | Match; backend integrity pending |
| Item field errors | `features/item/rm/components/rm-item-form-sheet.tsx:116`; `features/item/fg/builder/components/fg-builder-form.tsx:138` | Match |
| Unit delete row and bulk | `features/master/unit/components/table/columns.tsx:75`; `features/master/unit/use.unit.ts:82` | Match for server message; backend conflict check pending |

Section result: 20 match, including two rows with the F4 rejection note. Route enforcement and backend behavior require verification after merge.

## Permission matrix coverage (L230)

| Action | UI evidence | Result |
|---|---|---|
| Open unit page and tab | `app/(application)/master/unit/index.tsx:11`; `components/layout/sidebar.config.ts:202` | Match: unit read guard; backend pending |
| Read conversion and calculate | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:26`; `features/item/components/item-unit-conversion-field.tsx:11` | Match for UI: base included (F1 fixed); backend pending |
| Create conversion | `features/master/unit/components/index.tsx:66`; `features/master/unit-conversion/components/unit-conversion-sheet.tsx:25` | Match for UI gate; backend pending |
| Change conversion | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:25` | Match for UI gate; backend pending |
| Delete conversion | `features/master/unit-conversion/components/table/columns.tsx:13` | Match for UI gate; backend pending |
| Read global picker list | `features/item/item-unit-conversion.queries.ts:7` | Match for client; global backend exception pending |
| Select on item | `features/item/components/rm-item-list.tsx:53`; `app/(application)/item/fg/index.tsx:11` | Match for UI access; backend pending |

Section result: seven UI matches. Backend permission checks remain pending.

## Coverage (owasp.md)

- Idempotency: not found: conversion schemas have no idempotency key; writes rely on server uniqueness and version checks, pending backend verification. Item forms use their existing uncertain-outcome handling.
- Race conditions: not found: update sends the loaded version; server atomicity and parallel tests require backend verification. The conversion submit has no synchronous single-flight guard; server uniqueness and version enforcement remain authoritative.
- N+1: not found: conversion lists use one paged request; detail queries are keyed per selected conversion. Service tests assert calls.
- A01 Access control / API1 / API5 / API7: not found: UI permission layers checked above; backend route checks pending. Tenant isolation is n/a under S09. No new user-provided URL.
- A02 Misconfiguration / API8: not found: transport and configuration unchanged; existing CSP gap is outside this diff.
- A03 Supply chain: n/a: no dependencies changed.
- A04 Cryptography: n/a: no cryptography or credential storage changed.
- A05 Injection: not found: React text rendering used; no new raw HTML or print builder.
- A06 Insecure design / API6: not found after fixes: F1–F3 fixed and F4 rejected. Server validation and permission enforcement require backend verification.
- A07 Authentication / API2: n/a: no authentication or token logic changed.
- A08 Data integrity: not found after fixes: F2 and F3 fixed; activity logging remains a backend check.
- A09 Logging and alerting: n/a: no logging or alerting changes; backend logging requires verification.
- A10 Exceptional conditions: not found after fix: F5 now uses a generic unknown-error message.
- API3 Object properties: not found: request DTOs carry user-entered data and version; backend validation and field authorization remain pending.
- API4 Resource consumption: not found: list pages and levels are bounded; F4 identifies an incomplete lookup rather than an unbounded fetch.
- API9 Inventory: n/a: backend routes and Postman inventory are outside this FE checkpoint.
- API10 Third-party APIs: n/a: no third-party integration changed.

Section result: PASS — no accepted finding remains open; backend verification is pending.

Status: PASS
