# Frontend security evidence — unit conversion

Skill: frontend-security-review
Scope: apps/web, `1b53ef7c9..e4f3c6356`; related backend routes and tests at merged HEAD.
Findings: F1–F3 fixed; F4 rejected by the orchestrator; F5–F6 fixed. No new security finding.
Remediation: F1–F3 and F5–F6 were fixed in `ed7cc45a8`; F4 remains an accepted lookup limit.
Re-review: `bun run --cwd apps/web test:ui src/test/master-unit-conversion src/test/item` exit 0 (28 files, 442 tests); `git fetch origin main staging` exit 0; `bun run check:security -- --base 1b53ef7c9 --head HEAD` exit 0: `security-quality: PASS (109 changed files, 2 security scope(s))`.
Re-review: final head after the merge of origin/staging (`a1ba20539`, review record `afa4be5e6`). No code changed after `e4f3c6356` except the merge. `git fetch origin main staging` exit 0; `bun run check:security -- --base d178e31a6 --head HEAD` exit 0: `security-quality: PASS (112 changed files, 2 security scope(s))`.

## Findings and dispositions

These findings preserve the review checkpoint at `56de4b56f`. Final paths below refer to the merged code.

1. **Medium F1, fixed** (BR5, BR15): the calculation selectors omitted the base. Both now include it (`apps/web/src/features/master/unit-conversion/components/unit-conversion-check.tsx:20`).
2. **Medium F2, fixed** (BR5, FA10): numeric conversion lost precision. The result uses the decimal string formatter (`apps/web/src/features/master/unit-conversion/components/unit-conversion-check.tsx:74`).
3. **Medium F3, fixed** (BR9, FD05): item queries could remain stale. Both query families share the root and mutations invalidate it (`apps/web/src/features/item/item-unit-conversion.queries.ts:5`; `apps/web/src/features/master/unit-conversion/use.unit-conversion.ts:21`).
4. **Medium F4, rejected by orchestrator** (AC1, AC14): the editor requests at most 500 units (`apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:33`). Units beyond that page remain unavailable. The orchestrator accepted this limit based on the existing picker and catalog size.
5. **Low F5, fixed** (FS06): unknown errors could expose details. The sheet and calculation use generic messages (`apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:64`; `apps/web/src/features/master/unit-conversion/components/unit-conversion-check.tsx:73`).
6. **Low F6, fixed**: the edit panel omitted the item count. It now renders the count (`apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:70`).

Section result: PASS — no accepted finding remains open; F4 is a documented accepted limitation.

## UI Elements coverage (L230)

Paths are relative to `apps/web/src/`.

| Element | Final component path:line | Result |
|---|---|---|
| Conversion table row; Ubah/Lihat; Hapus | `features/master/unit-conversion/components/table/columns.tsx:11` | Match; delete uses confirmation. |
| Conversion search | `features/master/unit-conversion/components/unit-conversion-list.tsx:30` | Match; bounded URL input in `app/(application)/master/unit/index.tsx:19`. |
| Tambah Konversi | `features/master/unit/components/index.tsx:72`; `features/master/unit-conversion/components/unit-conversion-list.tsx:45` | Match; create permission. |
| Load edit; item count; Nama | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:69` | Match. |
| Satuan dasar; level rows | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:72`; `features/master/unit-conversion/components/unit-conversion-level-rows.tsx:1` | Match with accepted F4 limit. |
| Tambah; Simpan; field errors | `features/master/unit-conversion/components/unit-conversion-sheet.tsx:44` | Match; backend validates and enforces write keys. |
| Cek hitung | `features/master/unit-conversion/components/unit-conversion-check.tsx:13` | Match; base and precise decimal included. |
| Delete confirmation and 409 | `features/master/unit-conversion/components/table/columns.tsx:16`; `features/master/unit-conversion/use.unit-conversion.ts:36` | Match; server conflict test at `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:417`. |
| Item conversion select and lines | `features/item/components/item-unit-conversion-field.tsx:13` | Match; numeric selection and paged options. |
| Item Simpan and errors | `features/item/rm/rm-item-form.schema.ts:28`; `features/item/fg/builder/builder.utils.ts:24`; `features/item/rm/components/rm-item-form-sheet.tsx:223` | Match; backend checks base unit and missing conversion. |
| Unit delete row and bulk | `features/master/unit/components/table/columns.tsx:75`; `features/master/unit/use.unit.ts:82` | Match; backend conflict tests at `apps/api/src/test/master/unit/unit.routes.test.ts:179` and `apps/api/src/test/master/unit/unit.service.test.ts:215`. |

Section result: PASS — final components and server conflict behavior checked.

## Permission matrix coverage (L230)

| Action | UI and backend evidence | Result |
|---|---|---|
| Open unit page | `apps/web/src/app/(application)/master/unit/index.tsx:28`; `apps/web/src/components/layout/sidebar.config.ts:202` | unitRead guard and sidebar. |
| List conversions | `apps/web/src/features/master/unit-conversion/components/unit-conversion-list.tsx:18`; `apps/api/src/modules/application/master/unit-conversion/unit-conversion.route.ts:24` | Global lookup exception; app authentication and active checks in `apps/api/src/modules/application/app.routes.ts:23`. |
| Detail | `apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:32`; `apps/api/src/modules/application/master/unit-conversion/unit-conversion.route.ts:31` | unitRead or FG/RM write; 200/403 tests at `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:177`. |
| Calculate | `apps/web/src/features/master/unit-conversion/components/unit-conversion-check.tsx:19`; `apps/api/src/modules/application/master/unit-conversion/unit-conversion.route.ts:37` | unitRead; denied item-write-only test at `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:214`. |
| Create, update, delete | `apps/web/src/features/master/unit/components/index.tsx:72`; `apps/web/src/features/master/unit-conversion/components/unit-conversion-sheet.tsx:30`; `apps/web/src/features/master/unit-conversion/components/table/columns.tsx:15`; `apps/api/src/modules/application/master/unit-conversion/unit-conversion.route.ts:44` | Matching unitCreate, unitUpdate, unitDelete; denial tests at `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:269`, `:327`, `:406`. |
| Item selection and save | `apps/web/src/features/item/components/item-unit-conversion-field.tsx:41`; `apps/api/src/modules/application/item/fg/fg.route.ts:89`; `apps/api/src/modules/application/item/rm/rm.route.ts:76` | FG/RM write keys and validated bodies; base match tests at `apps/api/src/test/item/item-unit-conversion.test.ts:100`. |

Section result: PASS — route tests cover 401, inactive account, lookup exception, and permission denials (`apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:122`). These tests were inspected, not rerun in this dispatch.

## Checklist and coverage (owasp.md)

- Authorization / A01 / API1 / API5 / API7: checked above. Backend is the authority; tenant isolation is outside this feature.
- Tokens and session / A07 / API2: no changed token, guard bootstrap, storage, or authentication code. No new storage or inline super-admin bypass in the reviewed feature.
- Transport and auth errors / A02 / API8: services use `apiFetch` (`apps/web/src/features/master/unit-conversion/unit-conversion.service.ts:1`; `apps/web/src/features/item/item-unit-conversion.service.ts:1`). Existing refresh, 401, 403 and 429 handling is unchanged.
- Environment and bundle / A02: no new environment variables or client secrets in the diff.
- Rendering / A05: React renders user text. No new raw HTML, dynamic external links, print builder, eval, or string timer found.
- Redirects / FS04: no new user-controlled redirect. Unit route validates panel and id (`apps/web/src/app/(application)/master/unit/index.tsx:17`).
- Errors / A10 / FS06: generic unknown errors and API messages are used; no stack or request-body logging found.
- Integrity / A06 / A08 / API3: server validates conversion bodies and item base matches (`apps/api/src/modules/application/item/shared/item.shared.ts:162`). Computed-field rejection tests are at `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:291`. Conversion writes log activity (`apps/api/src/modules/application/master/unit-conversion/unit-conversion.controller.ts:61`).
- Idempotency and race conditions / FS10 / FS12: conversion requests have no idempotency key. Unique-name enforcement handles duplicate create; version-guarded transactional update prevents stale overwrite (`apps/api/src/modules/application/master/unit-conversion/unit-conversion.service.ts:279`, `:304`). Parallel create and stale-version route tests are at `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:307`, `:358`. A lost response may produce a conflict on retry; conversion does not implement replay. Item forms retain their existing uncertain-outcome flow.
- Delete integrity: the transaction and composite foreign key prevent deletion of a used conversion (`apps/api/src/modules/application/master/unit-conversion/unit-conversion.service.ts:338`); conflict test at `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:417`.
- N+1 / API4: lists fetch pages and selected details on demand; no per-row request was added. Service call tests exist at `apps/web/src/test/master-unit-conversion/unit-conversion.service.test.ts:1`.
- URLs / FS11: new search stores a conversion filter, tab, panel, and numeric id; no personal field was added.
- Uploads, downloads, third-party APIs / API10: no new flow.
- Supply chain / A03: no dependency or lockfile change; audit not applicable.
- Cryptography / A04: no cryptographic change.
- Logging / A09: conversion writes use activity logging; route tests cover log rows and control character removal (`apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts:463`).
- API inventory / API9: merged routes and their permissions are enumerated above.

Section result: PASS — no new high or medium security finding identified.

Status: PASS
