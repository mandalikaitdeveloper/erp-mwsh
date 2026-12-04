# Plan: CSV import compatibility for Excel and Google Sheets

Date: 2026-12-02 · Approved: user 2026-12-02 (start bundle) · Branch: `bugfix/csv-excel-sheets-compat` (flow §2.0) · Tier: Full (escalated from Bug, user 2026-12-02) · Job: bugfix
Modules: platform (`apps/api/src/lib/csv.ts`, `apps/api/src/lib/get.file.ts`, `packages/shared/src/lib/sanitize-number.ts`) and the import screens of suppliers, inventory, warehouse, and forecast

## Change brief

- What: one CSV decoder and `,`/`;` detection in `apps/api/src/lib/csv.ts`, a wider upload gate in
  `apps/api/src/lib/get.file.ts`, one number rule in `@erp/shared` (`parseCsvNumber`, used by
  `sanitizeNumber`, FG recipe, and stock opname count), and one shared `CsvRulesAlert` on the 8
  import screens.
- Why: Excel files (`;`, Windows-1252, `application/vnd.ms-excel`, decimal comma) fail or import
  wrong values; `1,5` imports as 15 today (`## Discovery` → Codebase findings).
- Design: [ADR 0024](../architecture/0024-csv-import-excel-sheets.md) §1–§8 (DESIGN review
  APPROVED at `d0cf3a9fc`; §8 S7d merge rules added at `1c0b4c2bd`, reviewed with this plan).
  Delta: [stock opname Count CSV](../modules/warehouse/stock-opname/api.md).
- Contract: no Prisma change (inspected: no table or column changes; the imports write the same
  rows). No wire shape change: the shared import schemas change their preprocess behavior only.
- Non-goals: `.xlsx` import, tab-separated files, JSON uploads, CSV export, Google Sheets sync,
  the S7d import (`feature/item-stock-opening-import`, base `staging`; ADR 0024 §8), the unused
  `packages/shared/src/lib/ambiguous-number.ts` and
  `packages/shared/src/inventory/fg/issuance/import/import.schema.ts`.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one holder for every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (`3fbde3ba6`); `self-review SA` row | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T17–T18 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green. Records: ADR Accepted, stock opname delta implemented | BE, FE (Mikael Aditya N); after T18: QA |
| BE | Mikael Aditya N | T7–T12 | `be` tasks in the ledger, affected API tests and API typecheck green, security evidence file, track merged into the branch | ARC (records) |
| FE | Mikael Aditya N | T13–T16 | `fe` tasks in the ledger, UI tests and web gate green, security self-review, track merged into the branch | ARC (records) |
| QA | Mikael Aditya N | T19–T22 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/plans/2026-12-02-csv-excel-sheets-compat.md` → `## Discovery` | `feature-discovery` | – | Ready stop recorded 2026-12-02 (`3fbde3ba6`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC; BR5 and BR8 have negative ACs; AC15 names its screens | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off: commit `3fbde3ba6`, next ARC (Mikael Aditya N). SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/lib/csv-number.ts` (new), `packages/shared/src/lib/csv-number.test.ts` (new), `packages/shared/src/lib/sanitize-number.ts`, `packages/shared/src/lib/sanitize-number.test.ts`, `packages/shared/src/forecast/recipe/import/import.schema.ts`, `packages/shared/src/forecast/recipe/import/import.schema.test.ts`, `packages/shared/src/inventory/issuance/fg/import/import.schema.test.ts`, new `import.schema.test.ts` next to `packages/shared/src/inventory/{fg,rm}/import/import.schema.ts` and `packages/shared/src/inventory/issuance/rm/import/import.schema.ts` | `backend-dev-flow`, `backend-testing`, `import-pipeline` | H01, H06, H07, G12, G13, E01 | `cd packages/shared && bun test src/lib/csv-number.test.ts src/lib/sanitize-number.test.ts src/forecast/recipe/import src/inventory` (fails first; see N1, N2); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every BR and AC maps to a Verification, ownership has no shared path | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; next BE and FE (Mikael Aditya N). ARC stops until T12 and T16 | T4, T5 |
| T7 | be | BE | lib | `apps/api/src/lib/csv.ts`, `apps/api/src/test/lib/csv.test.ts` | `backend-dev-flow`, `backend-testing`, `import-pipeline` | A08, E01, E04, S19, S22, G11, G13 | `bun run --cwd apps/api test src/test/lib/csv.test.ts` (new cases fail first: N3); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | lib | `apps/api/src/lib/get.file.ts`, `apps/api/src/test/lib/get.file.test.ts` | `backend-dev-flow`, `backend-testing`, `file-upload`, `import-pipeline` | S06, S19, E01, G13 | `bun run --cwd apps/api test src/test/lib/get.file.test.ts` (AC6, AC7, AC17 fail first: N4); `bun run --cwd apps/api typecheck` | T6 |
| T9 | be | BE | service | `apps/api/src/modules/application/forecast/recipe/import/import-parse.shared.ts`, `apps/api/src/modules/application/warehouse/stock-opname/count/count-csv.utils.ts`, `apps/api/src/test/forecast/recipe/import/import.preview.test.ts`, `apps/api/src/test/warehouse/stock-opname/count.service.test.ts` | `backend-endpoint`, `backend-testing`, `import-pipeline` | A02, A04, E01, S12, G13 | `bun run --cwd apps/api test src/test/forecast/recipe/import src/test/warehouse/stock-opname` (AC13, AC14, and a `;` recipe file fail first: N5); `bun run --cwd apps/api typecheck` | T7 |
| T10 | be | BE | tests | `apps/api/src/test/inventory/fg/import/`, `apps/api/src/test/inventory/rm/import/`, `apps/api/src/test/inventory/issuance/fg/import/`, `apps/api/src/test/inventory/issuance/rm/import/`, `apps/api/src/test/suppliers/import/`, `apps/api/src/test/suppliers/fragrance/import/` | `backend-testing`, `import-pipeline` | T07, E04, S19 | `bun run --cwd apps/api test src/test/inventory src/test/suppliers src/test/forecast/recipe/import src/test/warehouse/stock-opname src/test/lib` (route-level AC cases of N6 green; each existing test that asserted the old number rule is updated and named in the report); `bun run --cwd apps/api typecheck` | T7, T8, T9 |
| T11 | be | BE | self-review | `docs/reviews/2026-12-02-csv-compat-be-security.md` | `backend-security-review` | S06, S19, S22, E04 | Ledger row `self-review BE`; security evidence file written and committed before `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track `be` settled (`Outcome: succeeded`), next ARC records. BE stops | T11 |
| T13 | fe | FE | ui | `apps/web/src/components/import/csv-rules-alert.tsx` (new), `apps/web/src/test/components/import/csv-rules-alert.test.tsx` (new) | `frontend-design`, `frontend-ui`, `frontend-testing`, `import-pipeline` | FU01, FU02, FT04, FT06, FA08 | `bun run --cwd apps/web test:ui -- src/test/components/import` (fails first: the title and the five lines of ADR 0024 §7); `bun run --cwd apps/web typecheck` | T6 |
| T14 | fe | FE | ui | the 8 upload areas of ADR 0024 §7 (`apps/web/src/features/suppliers/import/components/index.tsx`, `apps/web/src/features/suppliers/fragrance/import/components/index.tsx`, `apps/web/src/features/inventory/fg/import/components/sections/upload-section.tsx`, `apps/web/src/features/inventory/rm/import/components/index.tsx`, `apps/web/src/features/inventory/issuance/fg/import/components/upload-panel.tsx`, `apps/web/src/features/inventory/issuance/rm/import/components/upload-panel.tsx`, `apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx`, `apps/web/src/features/forecast/recipe/import/components/sections/upload-section.tsx`); tests: `apps/web/src/test/inventory/issuance/fg/import/components/index.test.tsx`, `apps/web/src/test/inventory/issuance/rm/import/components/index.test.tsx`, `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx`, and new `*.test.tsx` files under `apps/web/src/test/suppliers/import/`, `apps/web/src/test/suppliers/fragrance/import/`, `apps/web/src/test/inventory/fg/import/`, `apps/web/src/test/inventory/rm/import/`, `apps/web/src/test/forecast/recipe/import/` | `frontend-ui`, `frontend-testing`, `import-pipeline` | FU01, FA08, FT04 | `bun run --cwd apps/web test:ui -- src/test/suppliers src/test/inventory src/test/warehouse/stock-opname src/test/forecast/recipe` (AC15: one case per screen, fails first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; check each ADR 0024 §7 screen row against its component (rule 9) | T13 |
| T15 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`: static text only, no new data flow; `bun run check:parity` | T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | Track `fe` settled, next ARC records. FE stops | T15 |
| T17 | docs | ARC | docs | `docs/architecture/0024-csv-import-excel-sheets.md` (Status Accepted), `docs/architecture/README.md` (row status), `docs/modules/warehouse/stock-opname/api.md` (planned → implemented), the plan ledger | `module-documentation` | – | `rg -n -e "planned \(\[plan\]\(../../../plans/2026-12-02" docs/modules` prints nothing; ADR status line reads Accepted; no Postman change (no endpoint or response change) | T12, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit, next QA (Mikael Aditya N). ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-12-02-csv-excel-sheets-compat.md` → Black box | `backend-testing`, `frontend-testing`, `import-pipeline` | – | One BB case per AC1–AC17 (AC11b, AC11c, AC12b, AC12c included) with the real Excel and Sheets sample files of N7; every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-12-02-csv-excel-sheets-compat.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR9 with `path:line` and its test; security evidence PASS; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-12-02-csv-excel-sheets-compat.md` → Sign-off | none (hand-off) | – | QA sign-off (solo: the user signs the black box part at the end stop), then `branch-finish`. QA stops | T21 |

T4 is the contract lock: one commit with the shared number rule and its schema tests. No Prisma
change (change brief).

Notes:
- N1 (T4): consumers import `@erp/shared/lib/csv-number` through the `./*` export of
  `packages/shared/package.json:8`, as `@erp/shared/lib/period-month` does; no root re-export.
  When S7d (ADR 0024 §8) has committed `csv-number.ts`, T4 starts from that exact text.
  `parseCsvNumber` follows ADR 0024 §6 steps 1–4 exactly. Test cases, each a separate
  `test`: `1,5`→1.5, `1.5`→1.5, ` 2,5 `→2.5, `10000`→10000, `1000,500`→1000.5, `0,125`→0.125,
  `-0,5`→-0.5, `.5` and `,5`→0.5, empty→`undefined`; invalid: `1.500,25`, `10,000.5`,
  `1.000.000`, `1 000`, `abc`, `1e2`, `0x10`, `1,`; ambiguous: `1,500`, `10.000`, `-999,999`,
  `999.999`. The message text is the one of ADR 0024 §6 table; the ambiguous message for
  `10.000` reads `Tulis 10000 atau 10.`
- N2 (T4): `sanitizeNumber(value, ctx)` calls `parseCsvNumber` for a string, adds one issue and
  returns `z.NEVER` on a refusal (probe 2026-12-02: one message, also for an optional inner
  schema). A `number` input passes through. The existing case `" 1,250.50 "` → 1250.5
  (`sanitize-number.test.ts:6`) becomes a refusal test (BR5). Each of the four inventory schema
  tests has one case per BR4, BR5, BR8 on one numeric column, and one optional column case
  (`SAFETY` of FG or `MOQ` of RM: `abc` is an error, not 0). FG recipe QUANTITY uses
  `parseCsvNumber` and keeps its 6-decimal and range checks.
- N3 (T7): cases in `csv.test.ts`: `;` header (AC1 data), `,` header (AC2), `;` file with an
  unquoted comma in a cell (AC3), Windows-1252 `0xD1` (AC4), UTF-8 BOM (AC5), a quoted
  multiline header cell, empty lines before the header, a `,`/`;` tie picks `,`, a record of
  40,000 `€` in Windows-1252 is refused, an unequal column count throws
  `BadRequestError` with code `INVALID_CSV_FORMAT`. The existing source-row cases stay green.
  Export the decode-and-delimiter helper of ADR 0024 §4. Keep the `ParseCSV(buffer, onRecord?)`
  signature (ADR 0024 §8: no `options` on this branch).
- N4 (T8): `application/vnd.ms-excel` is accepted (AC6); `application/pdf` keeps the current 400
  text (AC7); a body that starts with `50 4B 03 04` gets 400 with code `XLSX_NOT_SUPPORTED`
  and the ADR 0024 §5 text (AC17).
- N5 (T9): recipe parser calls the T7 helper and passes its delimiter; it keeps `trim: false`
  and its messages. `parseCountedQty` calls `parseCsvNumber`, then the existing FG or RM
  schema; its "Jumlah hitung" message stays for a value out of range, and a refusal of N1 uses
  the §6 message.
- N6 (T10): route tests through `app.request` with a PASETO token as the neighbour tests do:
  FG preview with a `;` file (AC1) equals the `,` file (AC2); RM issuance preview QTY `1,5`
  (AC8), `1.5` (AC9), `1,500` invalid (AC11b), `1000,500` (AC11c), `1.500,25` invalid (AC12),
  ` 2,5 ` (AC12c); RM preview PRICE `10000` (AC10), `10.000` invalid (AC11), MOQ `1 000` invalid
  (AC12b); supplier preview with a row longer than the header → 400, not 500 (AC16); an `.xlsx`
  body to one import → 400 (AC17).
- N7 (T19): QA builds the sample files with real tools when available (Excel with the Indonesian
  regional setting; Google Sheets download as CSV) and stores no file in the repo; it records
  the file bytes (first 64 bytes as hex) in the report.

## Amendment 2026-12-02 (T11 security findings)

- Trigger: T11 security evidence `docs/reviews/2026-12-02-csv-compat-be-security.md` (commit 34dbcaddd on the be track), Status OPEN.
- F-01 (medium, pre-existing): accepted, fixed on this branch (no deferred follow-up). Five CSV upload routes have no `bodyLimit`, so `c.req.formData()` buffers a chunked body of any size before the 10 MB check of `GetUploadedFile` (`apps/api/src/lib/get.file.ts:31`): `apps/api/src/modules/application/{suppliers/import,suppliers/fragrance/import,inventory/fg/import,inventory/rm/import,forecast/recipe/import}/import.route.ts`. Fix: the existing pattern of `apps/api/src/modules/application/inventory/issuance/rm/import/import.route.ts:20` (`bodyLimit`, `MAX_FILE_BYTES + 1 MiB`, 413 "Ukuran multipart melebihi batas 10 MB") on each `POST /preview`, with one 413 route test per route. Owner: be (continuation of T11). The be ownership row adds these five route files.
- F-02 (low): accepted, fixed. `GetUploadedFile` also refuses the OLE2 signature `D0 CF 11 E0 A1 B1 1A E1` (a legacy `.xls`, which now passes the widened MIME list) with the same `XLSX_NOT_SUPPORTED` code and message as ADR 0024 §5. One test.
- F-03 (low): accepted risk. `csvNumberMessage` echoes the cell; the size is bounded by the 10 MB upload and the 100 KiB record limit. Truncating it would change `csv-number.ts`, which the S7d branch holds byte-equal (ADR 0024 §8).
- F-04 (low, pre-existing, not in this diff): accepted risk for this branch; FG and RM master numeric fields have no upper bound in `@erp/shared`. Recorded for the PR and as a GitHub follow-up issue at the finish.
- Approved under execution mode 1 (orchestrator decision, recorded here; flow §5 allows fixes of accepted security findings without a user stop).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (ARC) | `bugfix/csv-excel-sheets-compat` (feature worktree) | `packages/shared/src/lib/csv-number.ts`, `csv-number.test.ts`, `sanitize-number.ts`, `sanitize-number.test.ts`, `packages/shared/src/forecast/recipe/import/`, `packages/shared/src/inventory/fg/import/`, `packages/shared/src/inventory/rm/import/`, `packages/shared/src/inventory/issuance/fg/import/`, `packages/shared/src/inventory/issuance/rm/import/` | `apps/`, other `packages/shared/src/` paths |
| be | claude:haiku (BE) | `bugfix/csv-excel-sheets-compat-be` | the five `import.route.ts` files of the amendment (F-01), `apps/api/src/lib/csv.ts`, `apps/api/src/lib/get.file.ts`, `apps/api/src/modules/application/forecast/recipe/import/import-parse.shared.ts`, `apps/api/src/modules/application/warehouse/stock-opname/count/count-csv.utils.ts`, `apps/api/src/test/lib/csv.test.ts`, `apps/api/src/test/lib/get.file.test.ts`, the test folders of T9 and T10, `docs/reviews/2026-12-02-csv-compat-be-security.md` | `apps/web/`, `packages/`, other `apps/api/src/` paths |
| fe | codex:gpt-6.1-terra (FE) | `bugfix/csv-excel-sheets-compat-fe` | `apps/web/src/components/import/`, the 8 component files of T14, `apps/web/src/test/components/import/`, the test files and folders of T14 | `apps/api/`, `packages/`, other `apps/web/src/` paths |
| docs | claude:opus-5.5 orchestrator (ARC) | `bugfix/csv-excel-sheets-compat`, after the tracks merge | `docs/architecture/0024-csv-import-excel-sheets.md`, `docs/architecture/README.md`, `docs/modules/warehouse/stock-opname/api.md`, the plan | `apps/`, `packages/` |
| qa | Mikael Aditya N (QA) with claude:opus-5.5 | `bugfix/csv-excel-sheets-compat`, after the records commit | `docs/qa/2026-12-02-csv-excel-sheets-compat.md`, its review records in `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

No §6.3 single-writer file is touched (`app.routes.ts`, `routeTree.gen.ts`, `permission-scopes.ts`,
`schema.prisma`, `enums.ts`, `permissions.ts`): no route, permission, or enum changes.

## Execution Context

- Execution mode: 1 (Full execution; user 2026-12-02, start bundle)
- Transport: orca (Orca chat; parent `orca-provider-exec`, Orca 1.4.285, run `run_8397f6d26352`)
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna, effort high
- Main executor (contract): claude:sonnet (user 2026-12-02)
- Parallel executors: be = claude:haiku (user 2026-12-02; risk accepted: `roster.md` §2 Haiku note, the orchestrator reads every test file); fe = codex:gpt-6.1-terra (user 2026-12-02; needs the sandbox bypass to commit, L092, L093)
- Code reviewer: codex:gpt-6-luna, effort medium, slices of at most 5 files, for contract, be, and the whole branch; fe track: claude:claude-opus-5-5 (this session, read-only; user 2026-12-02). Fallback: antigravity:gemini-4-neon-high
- Review cap: 5
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: `docs/qa/2026-12-02-csv-excel-sheets-compat.md` (AC1–AC17 from `## Discovery`; 8 screens change); result PASS, black box signed by the user 2026-12-02
- Contract SHA: 2026a8d07 (T4, claude:sonnet)
- Fork SHA (track worktrees start here): 2026a8d07
- Base commit: 7e39c6787
- Environment per track: contract = feature worktree, no database; be = `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/csv-compat-be`, dev DB `flamboyan_csvcompat_be`, test DB `flamboyan_csvcompat_be_test`, test Redis 6380 index 15 (dbsize 0 at O3), scoped serial runs only; fe = `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/csv-compat-fe`, no database, no API or Vite port (Vitest only)

## GitHub

- Milestone: #59
- Issues: contract #666, be #667, fe #668, docs #669, qa #670
- Branch cleanup: ask after merge (repo `delete_branch_on_merge` is off, `POLICY.md:41`)

## Discovery

### Problem and impact

- Problem: a CSV file saved by Microsoft Excel fails or imports wrong values, while the same data
  exported from Google Sheets imports correctly.
- Who: every user who imports master or stock data from a CSV file (suppliers, fragrance
  suppliers, FG, RM, FG issuance, RM issuance, stock opname count, FG recipe).
- Outcome: a CSV file from Excel (any common save option) and from Google Sheets gives the same
  import result for the same data.
- Success signal: the same rows, saved from Excel with the Indonesian regional setting and from
  Google Sheets, give an identical import preview on every import screen.
- Non-goals: `.xlsx` import, JSON uploads (outlet sales), CSV export format, and the Google Sheets
  sync (`sheet-sync`).
- Affected data: supplier and fragrance supplier master, FG and RM master (with stock fields),
  FG and RM issuance quantities, stock opname counted quantities, FG recipe quantities.

### Codebase findings

Exists:
- `apps/api/src/lib/csv.ts:6` `ParseCSV`: csv-parse with the default delimiter `,` only, `bom: true`,
  UTF-16LE detection by BOM, UTF-8 otherwise.
- `apps/api/src/lib/get.file.ts:6` `ALLOWED_CSV_MIME`: `text/csv`, `application/csv`, `text/plain`,
  `application/octet-stream`. Every CSV upload goes through `GetUploadedFile`.
- `packages/shared/src/lib/sanitize-number.ts:5` `sanitizeNumber` removes every comma and every
  space, then reads `.` as the decimal mark. Used by the import schemas of FG
  (`packages/shared/src/inventory/fg/import/import.schema.ts:51`), RM
  (`packages/shared/src/inventory/rm/import/import.schema.ts:49`), FG issuance
  (`packages/shared/src/inventory/issuance/fg/import/import.schema.ts:19`), and RM issuance
  (`packages/shared/src/inventory/issuance/rm/import/import.schema.ts:14`).
- `packages/shared/src/lib/ambiguous-number.ts:12` `isAmbiguousNumberText`: no production caller.
- FG recipe import has its own parser (`apps/api/src/modules/application/forecast/recipe/import/import-parse.shared.ts:26`)
  and a dot-only quantity regex (`packages/shared/src/forecast/recipe/import/import.schema.ts:42`).
- Stock opname count: dot-only quantity regex (`apps/api/src/modules/application/warehouse/stock-opname/count/count-csv.utils.ts:64`).
- The supplier, fragrance supplier, FG, and RM previews call `ParseCSV` without a `try`
  (`apps/api/src/modules/application/inventory/fg/import/import.service.ts:21`); a csv-parse error
  reaches `errorHandler` as a 500.
- Import screens check only the `.csv` extension on the client
  (`apps/web/src/features/inventory/rm/import/components/index.tsx:73`). The FG upload shows
  "Format: CSV (Max 10MB)" (`apps/web/src/features/inventory/fg/import/components/sections/upload-section.tsx:56`).
  No screen states the delimiter or the number rule.
- CSV exports write raw numbers with a dot decimal and no thousands separator (no
  `toLocaleString` or `Intl.NumberFormat` in the export paths).

Probe (`/tmp/csv-compat/probe.ts`, 2026-12-02, against the real `ParseCSV` and `sanitizeNumber`):

| Input | Result now |
|---|---|
| Google Sheets: UTF-8, `,`, CRLF | correct |
| Excel "CSV UTF-8": BOM, `,` | correct |
| Excel, Indonesian regional setting: `;`, decimal `1,5` | `Invalid Record Length` (500), or "Header wajib … tidak ditemukan" |
| Excel "CSV (Comma delimited)": Windows-1252 | `Ñ` becomes `�` |
| Excel for Mac: CR line ends | correct |
| `sanitizeNumber("1,5")` | `15` (silent, ten times too big) |
| `sanitizeNumber("1.500,25")` | `1.50025` (silent) |
| `sanitizeNumber("10,000")` | `10000` |

Practice:
- Practice: Excel writes CSV with the Windows list separator. Where the decimal symbol is a comma,
  the list separator is a semicolon. Source: Microsoft Support, "Import or export text (.txt or
  .csv) files", <https://support.microsoft.com/office/import-or-export-text-txt-or-csv-files-5250ac4c-663c-47ce-937b-339e391393ba> (read 2026-12-02).
- Practice: on Windows with Excel installed, the registry maps `.csv` to `application/vnd.ms-excel`,
  and Chrome, Edge, and Firefox send that type for a `.csv` upload. Sources: Chromium issue 139105,
  <https://groups.google.com/a/chromium.org/g/chromium-bugs/c/-jnVNx-p6jA>; Mozilla bug 1801755,
  <https://bugzilla.mozilla.org/show_bug.cgi?id=1801755>; E. Lawrence, "Be skeptical of
  client-reported MIME Content-Types", <https://textslashplain.com/2018/07/26/be-skeptical-of-client-reported-mime-content-types/>.
- Practice: Excel "CSV UTF-8 (Comma delimited)" writes UTF-8 with a BOM; the plain "CSV (Comma
  delimited)" option writes the ANSI code page (Windows-1252 on Western and Indonesian Windows).
  Sources: Ablebits, "How to convert Excel files to CSV", <https://www.ablebits.com/office-addins-blog/convert-excel-csv/>;
  Microsoft Q&A, <https://learn.microsoft.com/en-us/answers/a/11400786>. [Likely]: no official
  Microsoft page states the code page.
- Practice: RFC 4180 defines the comma as the field separator; a semicolon file is outside the
  RFC, so the parser must detect it. Source: <https://www.rfc-editor.org/rfc/rfc4180>.
- Library: csv-parse takes one `delimiter` (or a list that splits on each of them); `TextDecoder`
  with `fatal: true` throws on invalid UTF-8, and Bun decodes `windows-1252` (probe 2026-12-02).
  Source: <https://csv.js.org/parse/options/delimiter/>, <https://developer.mozilla.org/en-US/docs/Web/API/TextDecoder/fatal>.

Recommendation: fix the parser once in `src/lib/csv.ts` (delimiter and encoding), widen the MIME
allowlist in `get.file.ts`, change the number rule once in `sanitizeNumber`, move FG recipe and
stock opname count onto the same rules, and add one shared note to the import screens.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | An import CSV may separate columns with a comma (`,`) or a semicolon (`;`). The header row sets the separator for the whole file. | User 2026-12-02 |
| BR2 | An import CSV may be UTF-8 (with or without BOM), UTF-16LE with BOM, or Windows-1252. A file that is not valid UTF-8 and has no UTF-16 BOM is read as Windows-1252. | User 2026-12-02 |
| BR3 | A `.csv` upload is accepted with the MIME type `application/vnd.ms-excel` too. | Practice (MIME), finding `get.file.ts:6` |
| BR4 | In a numeric cell, both `,` and `.` are the decimal mark. A number has no thousands separator: ten thousand is `10000`. Spaces at the start and the end of a cell are removed. | User 2026-12-02 |
| BR5 | A numeric cell with more than one separator (`1.500,25`, `10,000.5`, `1.000.000`) or with a space inside (`1 000`) is refused with a row error that states BR4. | User 2026-12-02 (Q1, Q2) |
| BR8 | A numeric cell is ambiguous when its integer part has 1–3 digits and does not start with `0`, followed by one separator and exactly 3 digits (`1,500`, `10.000`, `-999,999`). An ambiguous cell is refused with a row error that names both readings. `0,125` and `1000,500` are not ambiguous. | User 2026-12-02 (Q5) |
| BR9 | A file that starts with the ZIP signature (`PK\x03\x04`, an `.xlsx` file) is refused with 400 "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." | User 2026-12-02 (Q4) |
| BR6 | Every CSV import screen shows one shared info Alert with the CSV rules (BR1, BR4, BR8, BR9) in the upload area, visible before a file is chosen. | User 2026-12-02 (Q3) |
| BR7 | A malformed CSV (unequal column count, unclosed quote) is refused with 400 and a message, never 500. | Finding `fg/import/import.service.ts:21` |

### Acceptance criteria

| ID | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1 | Given a FG import file `CODE;NAME;GENDER;SIZE` with one row `A001;Kopi;UNISEX;100`, when the user uploads it, then the preview shows 1 valid row with CODE `A001` and SIZE 100. |
| AC2 | BR1 | Given the same data with `,` separators, when the user uploads it, then the preview equals AC1. |
| AC3 | BR1 | Given a `;` file whose NAME cell is `Kopi, Susu` without quotes, when the user uploads it, then NAME is `Kopi, Susu` (the comma stays text). |
| AC4 | BR2 | Given a Windows-1252 file with the NAME `Kopi Ñ` (byte `0xD1`), when the user uploads it, then NAME is `Kopi Ñ`. |
| AC5 | BR2 | Given a UTF-8 file with BOM and the NAME `Kopi Ñ`, when the user uploads it, then NAME is `Kopi Ñ` and the first header is `CODE` (no BOM in it). |
| AC6 | BR3 | Given a `.csv` file sent with the type `application/vnd.ms-excel`, when the user uploads it, then the server accepts the file. |
| AC7 | BR3 | Given a `.pdf` file sent with the type `application/pdf`, when the user uploads it, then the server refuses it with 400 "Format file tidak valid. Hanya .csv yang diterima". |
| AC8 | BR4 | Given an RM issuance row with QTY `1,5`, when the user uploads it, then the preview QTY is 1.5. |
| AC9 | BR4 | Given an RM issuance row with QTY `1.5`, when the user uploads it, then the preview QTY is 1.5. |
| AC10 | BR4 | Given an RM row with PRICE `10000`, when the user uploads it, then PRICE is 10000. |
| AC11 | BR8 | Given an RM row with PRICE `10.000`, when the user uploads it, then the row is invalid with a message that names `10000` and `10`. |
| AC11b | BR8 | Given an RM issuance row with QTY `1,500`, when the user uploads it, then the row is invalid as ambiguous. |
| AC11c | BR4 | Given an RM issuance row with QTY `1000,500`, when the user uploads it, then QTY is 1000.5. |
| AC12b | BR5 | Given an RM row with MOQ `1 000`, when the user uploads it, then the row is invalid with a message that states the BR4 rule (the invalid message of ADR 0024 §6). |
| AC12c | BR4 | Given an RM issuance row with QTY ` 2,5 ` (spaces around), when the user uploads it, then QTY is 2.5. |
| AC17 | BR9 | Given an `.xlsx` file renamed to `stock.csv`, when the user uploads it to any import, then the server answers 400 "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." |
| AC12 | BR5 | Given an RM issuance row with QTY `1.500,25`, when the user uploads it, then the row is invalid with a message that states the BR4 rule (the invalid message of ADR 0024 §6). |
| AC13 | BR4 | Given a stock opname count row with counted_qty `2,5` for an RM item, when the user uploads it, then the counted quantity is 2.5. |
| AC14 | BR4 | Given an FG recipe row with QUANTITY `0,125`, when the user uploads it, then the quantity is 0.125. |
| AC15 | BR6 | Given any of the 8 import screens, when the user opens the upload step, then the info Alert "Aturan file CSV" is visible before a file is chosen. |
| AC16 | BR7 | Given a supplier import file with a row that has more columns than the header, when the user uploads it, then the server answers 400 with a message, not 500. |

### Abuse cases

| ID | Misuse | Expected |
|---|---|---|
| AB1 | A file with `,` and `;` in the header, crafted to split columns another way | The header separator count decides; a tie picks `,`; required headers still gate the file (BR1, BR7) |
| AB2 | A binary or `.xlsx` file renamed to `.csv`, sent as `application/vnd.ms-excel` | `.xlsx` gets the BR9 message; other binary data never crashes decoding and the header check refuses it with 400 |
| AB3 | A number with two separators, an inner space, or a 3-digit group to slip a wrong amount past review | Refused per row (BR5, BR8) |
| AB4 | A file larger than 10 MB or a record larger than 100 KiB after transcoding | The existing limits refuse it (`get.file.ts:5`, `csv.ts:4`) |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User 2026-12-02, probe |
| C2 | Actors, permissions, scope | N/A | No permission change; each import keeps its `requirePerm` |
| C3 | Scope and non-goals | Clear | Problem and impact |
| C4 | Rules and examples | Clear | User 2026-12-02 (Q1, Q2, Q5) |
| C5 | Data, lifecycle, delete strategy | N/A | No new entity |
| C6 | States and transitions | N/A | Import states unchanged |
| C7 | UX flow and list mode | Clear | Q3: shared info Alert; no list screen added |
| C8 | Edge, failure, and abuse cases | Clear | Q4, AB1–AB4 |
| C9 | Integrations and background work | Clear | Workers read the parsed preview; no queue change |
| C10 | Non-functional, privacy, compliance | Clear | Limits unchanged (`get.file.ts:5`, `csv.ts:4`) |
| C11 | Impact on modules and the contract | Clear | `sanitizeNumber` changes 4 shared import schemas; FG recipe schema regex; no wire shape change; English thousands input (`10,000`) is refused from now on (BR8) |
| C12 | Terminology | Clear | No new domain term |
| C13 | Completion signal | Clear | AC1–AC17 as tests; AC15 as a component test |

### Clarifications

#### Session 2026-12-02

- Q: Which symptom did the user see? → A: the Sheets file uses `,` and the Excel file uses `;`.
- Q: How does the ERP read `1,5` and `1.500`? → A: `,` and `.` are both decimal marks; no thousands separator (10 ribu = `10000`); always show the rule clearly on the import screen.
- Q: Non-UTF-8 Excel file? → A: fall back to Windows-1252.
- Q: Tier? → A: Full, one branch, pipeline over Orca.
- Q5: A cell with exactly 3 digits after one separator? → A: refuse as ambiguous (BR8).
- Q1: A cell with more than one separator? → A: refuse per row (BR5).
- Q2: A cell with an inner space? → A: refuse per row (BR5).
- Q4: An `.xlsx` file renamed to `.csv`? → A: a specific 400 message (BR9).
- Q3: How does the rule note show? → A: one shared info Alert in the upload area of every import screen (BR6).

### Ready

Ready: 2026-12-02, user (solo; SA = Mikael Aditya N). Next: SA (ui requirements), then ARC.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | 35c7f9024 → – | detect CLIs and transport | 0 | claude 2.1.326, codex 0.172.0, agy 1.5.21, opencode 2.4.2; Orca 1.4.285 chat (orca-provider-exec) |
| self-review SA | – | claude:claude-opus-5-5 | 3fbde3ba6 | Definition of Ready (coverage.md §4) | pass | 13 categories Clear or N/A; 9 BR, 21 AC, 4 AB; 0 ASSUMPTION |
| review-DESIGN | r1 | codex:gpt-6-luna high | 493f501f4 | Orca dispatch ctx_7b5467165564 | REVISE, 2 medium | docs/reviews/2026-12-02-csv-compat-design-r1.md |
| review-DESIGN | r2 | codex:gpt-6-luna high | d0cf3a9fc | Orca dispatch ctx_abfe5cc72502 | APPROVED, 0 open | docs/reviews/2026-12-02-csv-compat-design-r2.md |
| self-review ARC | – | claude:claude-opus-5-5 | 1c0b4c2bd → plan commit | feature-plan checklist | pass | every task has Owner, REQUIRED SKILL, Rules, Verification; AC1–AC17 and BR1–BR9 map to T4, T7–T10, T13–T14; no shared path between tracks; no §6.3 file touched; executors copied from the roster; Execution mode PENDING |
| review-PLAN | r1 | codex:gpt-6-luna high | e018425d5 | Orca dispatch ctx_3f363dfb85a5 | REVISE, 2 medium 1 low (F1 rejected) | docs/reviews/2026-12-02-csv-compat-plan-r1.md |
| review-PLAN | r2 | codex:gpt-6-luna high | 83a107752 | Orca dispatch ctx_ffc91c7c3542 | APPROVED, 0 open | docs/reviews/2026-12-02-csv-compat-plan-r2.md |
| smoke | O3 | claude:sonnet (Claude 2.1.326, Orca 1.4.285) | probe branch | worker probe (transports.md §4) | pass | 2 commits, every exit 0, no file left |
| smoke | O3 | claude:haiku (Claude 2.1.326, Orca 1.4.285) | probe branch | worker probe | pass | 2 commits, every exit 0, no file left |
| smoke | O3 | codex:gpt-6.1-terra (Codex 0.172.0, Orca 1.4.285) | probe branch | worker probe | pass with deviation | every exit 0, no file left; 4 commit pairs instead of 1, messages not as asked: FE spec states the commit count, the orchestrator checks git log |
| Build | T4 | claude:sonnet | 7e39c6787 → 2026a8d07 | cd packages/shared && bun test src/lib/csv-number.test.ts src/lib/sanitize-number.test.ts src/forecast/recipe/import src/inventory | RED 1 → GREEN 0 | RED 347 pass, 31 fail, 1 error; GREEN 406 pass; orchestrator rerun 406 pass |
| Build | T4 | claude:sonnet | 2026a8d07 | bun run --cwd packages/shared gate | 0 | 2196 pass, 0 error |
| Build | T4 | claude:sonnet | 2026a8d07 | bunx turbo run typecheck --filter=@erp/api --filter=@erp/web | 0 | 3 of 3 tasks |
| Build | T4 | claude:sonnet | 2026a8d07 | bun run check:parity | 0 | 0 error, 0 warn |
| review-CODE contract | r1 | codex:gpt-6-luna medium | 2026a8d07 | Orca ctx_0aa79350fddd, ctx_1c802200f4ac | REVISE, 2 medium 2 low (A-F1 rejected) | docs/reviews/2026-12-02-csv-compat-code-contract-r1.md |
| Fix r1 | T4 | claude:sonnet | 34f7145b0 → 9b0a0a97a | shared tests; shared gate; turbo typecheck api+web | 0 | -0 RED 36 pass 1 fail → GREEN 415 pass; gate 2205 pass; orchestrator rerun csv-number 37 expects green |
| review-CODE contract | r2 | codex:gpt-6-luna medium | 9b0a0a97a | Orca ctx_d6acee5419ee, ctx_2a7de02a886e | APPROVED, 0 open | docs/reviews/2026-12-02-csv-compat-code-contract-r2.md |
| Build | T7 | claude:haiku | 2026a8d07 → f248ae4e1 | bun run --cwd apps/api test src/test/lib/csv.test.ts | RED 1 → GREEN 0 | RED 8 fail 8 pass; GREEN 19 pass (2 helper tests added after GREEN, not RED-verified); typecheck:heap 0; check:conventions 0; orchestrator rerun 19 pass |
| Build | T13 | codex:gpt-6.1-terra | 2026a8d07 → 71de197c2 | bun run --cwd apps/web test:ui -- src/test/components/import; typecheck | RED 1 → GREEN 0 | 1 test |
| Build | T14 | codex:gpt-6.1-terra | 71de197c2 → 4f07ea158 | test:ui suppliers, inventory, stock-opname, recipe; web gate; verify-greps | RED 1 → GREEN 0 | 8 cases RED → 477 tests; gate 4208 logic tests; history rebuilt with commit-tree (L3) |
| self-review FE | T15 | codex:gpt-6.1-terra | 4f07ea158 → afe0eafac | frontend-security-review; check:parity | 0 | docs/reviews/2026-12-02-csv-compat-fe-security.md Status PASS |
| review-CODE fe | r1 | claude:claude-opus-5-5 | afe0eafac | read-only review + test:ui rerun | APPROVED, 3 low accepted | docs/reviews/2026-12-02-csv-compat-code-fe-r1.md; 478 tests passed |
| Build | T8 | claude:haiku | f248ae4e1 → f607634f2 | bun run --cwd apps/api test src/test/lib/get.file.test.ts | RED 1 → GREEN 0 | AC17 RED (200 vs 400); AC6 and AC7 green before and after: Bun 1.4.5 formData sets File.type from the file extension, so the vnd.ms-excel symptom does not occur on this runtime (orchestrator answer: option 1); typecheck:heap 0; conventions 0; orchestrator rerun 4 pass |
| Build | T9 | claude:haiku | f607634f2 → 1dc4dc6ea | bun run --cwd apps/api test src/test/forecast/recipe/import src/test/warehouse/stock-opname | RED 1 → GREEN 0 | RED 5 fail; GREEN 213 pass; typecheck:heap 0; conventions 0; orchestrator rerun 213 pass |
| Fix | T13 follow-up | codex:gpt-6.1-terra | afe0eafac → 226166d92 | test:ui components/import + suppliers/import; web gate | 0 | info tokens on the Alert; one file |
| review-CODE fe | r2 | claude:claude-opus-5-5 | 226166d92 | read-only delta review; shasum vs S7d 48c4bcda6 (indent doubled) | APPROVED, 0 open | docs/reviews/2026-12-02-csv-compat-code-fe-r2.md |
| Build | T10 | claude:haiku | 1dc4dc6ea → 47683d2d4 | bun run --cwd apps/api test src/test/inventory src/test/suppliers src/test/forecast/recipe/import src/test/warehouse/stock-opname src/test/lib | 0 | 2068 pass; 14 new route cases, each proven by break → fail → restore (M1 delimiter 9 fail, M2 separators 8 fail, M3 column count AC16 fail, M4 ZIP AC17 fail); no existing test changed; typecheck:heap 0; conventions 0. AC12/AC12b wording clarified (option a) |
| security | T11 | claude:haiku | 47683d2d4 → 34dbcaddd | backend-security-review on git diff 7e39c6787..HEAD -- apps/api packages/shared | OPEN | 1 medium (F-01, pre-existing), 3 low; dispositions in the plan Amendment (T11) |
| Build | T11 cont. | claude:haiku | 34dbcaddd → f7b6adb21 | scoped tests six paths; be folders; api gate; check:parity; check:security | RED 1 → 0; 0; 0; 0; PASS | F-01 bodyLimit on 4 preview routes (recipe already under the parent 11 MiB limit of recipe.route.ts, test pins it); F-02 OLE2 refused; 2074 pass; security Status PASS; orchestrator rerun 30 pass |
| review-CODE be | r1 | codex:gpt-6-luna medium | f7b6adb21 | Orca, 4 slices (S2, S3, S4 retried once) | REVISE, 2 medium (S2-F1 rejected) | docs/reviews/2026-12-02-csv-compat-code-be-r1.md |
| Fix r1 | be | claude:haiku | f7b6adb21 → a33e0c440 | bun run --cwd apps/api test src/test/forecast/recipe/import; api gate | RED 1 → GREEN 0 | 3 new row_number tests RED → 46 pass |
| Fix r1b | be | claude:haiku | a33e0c440 → a3dbef18e | scoped tests lib, recipe import, stock-opname, issuance; api gate | 0 | TrackCsvSourceRows shared by ParseCSV and the recipe parser; 780 pass |
| review-CODE be | r2 | codex:gpt-6-luna medium | a3dbef18e | Orca ctx_9ac7b5219252 | APPROVED, 0 open | docs/reviews/2026-12-02-csv-compat-code-be-r2.md |
| integrate | O7 | claude:claude-opus-5-5 | 3e1105745 → 80f5ceaae | git merge --no-ff be (a3dbef18e), fe (226166d92) | 0 | no conflict |
| Build | T17 | claude:claude-opus-5-5 | 80f5ceaae → records commit | ADR 0024 Accepted (MIME correction, OLE2 and bodyLimit, 3-decimal round-trip exception, §8 item 10); README row; stock opname delta implemented | 0 | rg for planned plan links in docs/modules prints nothing |
| verify-baseline | O7 | claude:claude-opus-5-5 | 7888e9d68 | bun .agents/skills/backend-verify/scripts/backend-verify.ts | 0 | bun, prisma, migrate, conventions, arch, typecheck, shared, test 8795 pass, parity --strict, web, security PASS (64 files, 2 scopes) |
| verify-baseline | O7 | claude:claude-opus-5-5 | 7888e9d68 | web check; test:logic; test:ui; route tree; verify-greps --include-ui | 0 | conventions 0 error 1 warn (untouched F005); logic 4208 pass; ui 3210 pass; greps no hit (137 lines); build skipped (no route, config, or dependency change); contract and security reused from backend-verify at the same commit |
| review-CODE branch | r1 | codex:gpt-6-luna medium | 7888e9d68 | Orca ctx_b40287579238, ctx_9192e1968899, ctx_354cf11aa363 | APPROVED, 0 open | docs/reviews/2026-12-02-csv-compat-code-branch-r1.md; web covered by the fe reviews (0-line diff vs 226166d92) |
| qa | T19 | claude:haiku (Orca browser) + claude:claude-opus-5-5 | 26eb6284c | live preview QA on flamboyan_csvcompat_qa (copy), Orca dispatches ctx_127ed82d22e0, ctx_d31f88ee5b2e | PASS | 7 live rows PASS (screenshots checked; BB-L6 rerun by the orchestrator); 13 automated rows from the baseline |
| qa | T20 | claude:claude-opus-5-5 | 26eb6284c | white box per BR1–BR9 | PASS | 12 WB rows |
| self-review QA | T21 | claude:claude-opus-5-5 | 26eb6284c | docs/qa/README.md checklist | pass | every AC has a BB row, every BR a WB row, every finding a status |
| review-QA | r1 | codex:gpt-6-luna medium | 738c2b5e0 | Orca ctx_1b1624bf13f4 | REVISE, 1 medium (evidence path) | docs/reviews/2026-12-02-csv-compat-qa-r1.md |
| review-QA | r2 | codex:gpt-6-luna medium | c3465f369 | Orca ctx_98436e1ba055 | APPROVED, 0 open | docs/reviews/2026-12-02-csv-compat-qa-r2.md |
| close-out | lessons | claude:claude-opus-5-5 | – | lessons.ts new ×4; check | 0 | L402 (T8 MIME probe), L403 (be review retries), L404 (T11 F-01), L405 (be review S1-F1); renumbered from L371–L374 at the back-merge to staging (L371–L401 taken there). No lesson: contract A-F1 and be S2-F1 (rejected with evidence); terra extra commits and commit-tree rewrite (executor rating, recorded); spec builder `$`` replacement (one-step slip, covered by L119); DRY duplicate from the fix spec (one-step, fixed in a3dbef18e); QA evidence path (repeat of L208, owner line exists in docs/qa/README.md) |
| self-review QA | T22 | claude:claude-opus-5-5 | – | end stop: black box sign-off | Ya | QA report Result PASS; readiness Ready for PR |
