# Plan: qc-count-decision-ux

Date: 2026-11-23 · Branch: `feature/qc-count-decision-ux` (flow §2.0) · Tier: Full (escalated from `bug-fix`; touches `apps/api` and `apps/web`, L143)
Modules: [qc/count-decision-ux](../modules/qc/count-decision-ux/README.md) ([ui.md](../modules/qc/count-decision-ux/ui.md), [api.md](../modules/qc/count-decision-ux/api.md), [flow.md](../modules/qc/count-decision-ux/flow.md)); [purchase/receipt-flow data.md](../modules/purchase/receipt-flow/data.md) (recount sentence)

## Change brief

- The count dialog gets a per-lot result choice (ToggleGroup: "Sesuai SJ" or "Sesuai Diterima",
  and "Ada Selisih" with Kurang or Lebih and a live "Jumlah akhir"). Nothing is pre-selected
  (README BR1–BR4, ui.md → Hitung Kuantitas dialog).
- A count reason is required only when the actual quantity differs from the reference quantity.
  The rule moves from the shared validator to the service (BR5, api.md → Count request rules).
- `Hitung Kuantitas` shows only for uncounted lots, and the API refuses a count on a counted lot
  (409 `QC_LOT_ALREADY_COUNTED`). A changed count goes through `Koreksi` (BR6, BR7, flow.md → Lot count
  lifecycle).
- The decision dialog gets "Putuskan lot ini" per lot; GOOD = HOLD − REJECT until typed (BR8, BR9).
- Every QC attachment row gets "Lihat" (preview dialog) and "Unduh"; the download route takes
  `disposition` = `inline` or `attachment` (BR10, BR11).
- No `schema.prisma` change: inspected `QCLot.counted_at`, `QCCount`, `QCAttachment` (flow §6.2 step 1).
  One hand-made migration relaxes the database CHECK `qc_counts_reason_check` so a count whose
  actual quantity equals `expected_qty` needs no reason (BR5; found by the be worker at T7,
  user decision 2026-11-23, see N6). No permission key change.
- Non-goals: blind receiving, the receive and issue dialogs, moving the dialogs to pages (DS-F04
  kept as a known deviation, ui.md), preview of non-QC documents.
- Codebase findings: module README → Codebase findings.

## Per position

Solo mode: one developer (Mikael Aditya N) holds every position. Hand-off order: SA → ARC → BE / FE → ARC (records) → QA.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N (solo) | T1–T3 | Ready stop passed (2026-11-23); `self-review SA` ledger row | ARC |
| ARC | Mikael Aditya N (solo) | T4–T6, T18–T19 | Start bundle approved; contract SHA with `packages/shared` gate green; records: module docs `implemented`, PRD row, DESIGN.md inventory, Postman | BE, FE; after T18: QA |
| BE | Mikael Aditya N (solo) | T7–T10 | `be` tasks in the ledger, affected tests and API typecheck green, security evidence, track CODE review `APPROVED`, merged into the branch | ARC for records |
| FE | Mikael Aditya N (solo) | T11–T17 | `fe` tasks in the ledger, affected tests and web typecheck green, security evidence, track CODE review `APPROVED`, merged into the branch | ARC for records |
| QA | Mikael Aditya N (solo) | T20–T23 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/count-decision-ux/README.md`, `docs/modules/qc/count-decision-ux/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-23 (commit `71f3eb82c`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, rejecting rules have a negative AC, every ui.md element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`; next ARC | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/qc/attachment/attachment.schema.ts`, `packages/shared/src/qc/attachment/attachment.schema.test.ts` | `backend-endpoint`, `file-upload` | H01, H03, H06, S26 | One contract-lock commit (L111), see N1 and N2. `cd packages/shared && bun test src/qc` (new cases fail first: a count with `matches_sj: false`, an `actual_qty`, and no reason parses; `disposition` accepts `inline` and `attachment`, defaults to `inline`, and refuses `download`); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint in api.md has a consumer in ui.md | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in `Execution Context`; next BE and FE | T4, T5 |
| T7 | be | BE | migration, service | `apps/api/prisma/migrations/20261123100000_qc_counts_reason_check_relax/migration.sql`, `apps/api/src/test/migration/qc-counts-reason-check.migration.test.ts`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/qc/internal/qc.shared.ts`, `apps/api/src/test/qc/incoming/incoming.count.test.ts`, `apps/api/src/test/qc/incoming/incoming.coverage.test.ts`, every other file under `apps/api/src/test/qc/` that counts a counted lot (see N3) | `backend-database`, `backend-testing` | D12, D13, D14, S10, S13, T07 | Migration first (N6): from `apps/api`, `env DATABASE_URL=<be dev db> bunx prisma migrate deploy`, `env DATABASE_URL=<be dev db> bunx prisma migrate status`, `env DATABASE_URL=<be test db> bunx prisma migrate deploy`, `bun run test:migration` (the new migration test fails first: before the migration a `matches_sj = false` count with `actual_qty = expected_qty` and no reason is refused; after it the row is accepted, a row with `actual_qty <> expected_qty` and no reason is still refused, and existing rows stay valid). Then `bun run --cwd apps/api test src/test/qc/incoming/` (fails first: AC14 recount refused with 409 `QC_LOT_ALREADY_COUNTED` and no HOLD or coverage change; AC10 422 `VALIDATION_ERROR` on `count_items.0.reason`; AC11 and AC4 201 without a reason; AC15 correction then a new count posts 99; the sequential recount test `incoming.coverage.test.ts:84` rewritten to correction then count; `incoming.count.test.ts:289-290` and `:354-355` updated per N3; the race test `:286` keeps one success and one 409 `STALE_VERSION`); then `bun run --cwd apps/api test src/test/qc/` | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/qc/attachment/attachment.route.ts`, `attachment.controller.ts`, `attachment.service.ts`, `apps/api/src/test/qc/attachment/attachment.routes.test.ts`, `apps/api/src/test/qc/attachment/attachment.service.test.ts` | `backend-endpoint`, `file-upload`, `backend-testing` | A01, H03, S01, S05, S19, S26 | `bun run --cwd apps/api test src/test/qc/attachment/` (fails first: AC21 `disposition=attachment` gives a signed URL whose disposition is `attachment` with the encoded file name; AC20 default and `inline` keep `inline`; AC22 and AB5 `disposition=download` and a CR/LF value give 422 `VALIDATION_ERROR`; 401 and 403 download cases for INCOMING stay green, and new 403 cases are added for ISSUE and HANDOVER (missing owner read key, missing PO category read key) (AC23, AB6); the permission check still runs before `validate("query", …)` (`attachment.route.ts:46`)); `bun run --cwd apps/api typecheck` | T6 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-23-qc-count-decision-ux-be-security.md`; ledger row `self-review BE` | T7, T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/qc-count-decision-ux-be` settled; track CODE review `APPROVED`; merged with `git merge --no-ff`; next ARC for records | T9 |
| T11 | fe | FE | ui (primitive) | `apps/web/src/components/ui/toggle-group.tsx`, `apps/web/src/components/ui/toggle.tsx`, `apps/web/package.json`, `bun.lock`, `apps/web/src/test/components/ui/toggle-group.test.tsx` | `frontend-ui`, `frontend-testing` | DS-N04, DS-N05, DS-A02, FU01, FU05, L064 | Add `@radix-ui/react-toggle-group` and `@radix-ui/react-toggle` (the shadcn `toggle.tsx` imports it) with pinned versions (L064); `bun run --cwd apps/web test:ui src/test/components/ui/toggle-group.test.tsx` (fails first: single select, a second click clears the value, arrow keys move focus, `focus-visible` ring class present); `bun audit` | T6 |
| T12 | fe | FE | form | `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/test/qc/incoming/incoming-forms.test.ts` | `frontend-forms`, `frontend-testing` | FF02, FF04, FT02, FQ01 | `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts` (fails first: count mapping table of ui.md for Sesuai SJ, Sesuai Diterima, Ada Selisih; final quantity reference − Kurang + Lebih with 2-decimal rounding; the five form checks of ui.md with their messages (AC2, AC5–AC9), negative Kurang or Lebih refused; `over_receipt_reason` sent with Sesuai SJ and Ada Selisih when shown and filled; a lot without a choice is not sent; decision rows send only lots that are on (AC16); GOOD follows max(HOLD − REJECT, 0) until typed (AC17–AC19)) | T6 |
| T13 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-count-dialog.tsx`, `incoming-decision-dialog.tsx`, `incoming-detail.tsx`, `apps/web/src/test/qc/incoming/incoming-detail.test.tsx`, `apps/web/src/test/qc/incoming/incoming-count-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx`, `apps/web/src/test/qc/qc-dialog-session.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-O01, DS-O04, DS-B01, DS-M01, DS-W01, DS-W02, DS-T02, FU04, FU05, FF06, FF07 | `bun run --cwd apps/web test:ui src/test/qc/` (fails first: AC12 no `Hitung Kuantitas` when every lot is counted; AC13 the dialog lists only uncounted lots; AC1 no choice selected on open; AC19 negative remaining HOLD in the destructive color; a 409 `QC_LOT_ALREADY_COUNTED` shows the form message and the reloaded detail drops the lot; a retry after that 409 sends only the remaining lot (N4); with no lot left Simpan is disabled with the ui.md States text; `Keputusan Kualitas` hidden without the PO category read key (`canDecide` adds `categoryRead`, ui.md permission matrix); both save buttons use the `success` variant); `bun run --cwd apps/web typecheck`; `visual: /qc/incoming/$slug count and decision dialogs at 390 px and desktop` | T11, T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/qc/attachment/attachment.service.ts`, `apps/web/src/features/qc/attachment/use.attachment.ts`, `apps/web/src/test/qc/attachment/attachment.service.test.ts`, `apps/web/src/test/qc/attachment/use.attachment.test.tsx` | `frontend-api-client`, `file-upload`, `frontend-testing` | FA02, FD01, FQ07 | `bun run --cwd apps/web test:logic src/test/qc/attachment/` (fails first: `download` sends `?disposition=inline` or `?disposition=attachment` with the exact call list; the response parses with `ResponseQCAttachmentDownloadSchema`) | T6 |
| T15 | fe | FE | ui | `apps/web/src/features/qc/attachment/components/attachment-list.tsx`, `apps/web/src/features/qc/attachment/components/attachment-preview-dialog.tsx`, `apps/web/src/features/qc/attachment/components/index.tsx`, `apps/web/src/test/qc/attachment/attachment-dialogs.test.tsx`, `apps/web/src/test/qc/attachment/attachment-preview-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-detail.test.tsx` (row action assertions at `:113-114`, `:124`, `:145`) | `frontend-design`, `frontend-ui`, `file-upload`, `frontend-testing` | DS-N01, DS-N02, DS-A03, DS-A04, DS-B05, DS-L07, FU04, FU05, FS03 | `bun run --cwd apps/web test:ui src/test/qc/attachment/ src/test/qc/incoming/incoming-detail.test.tsx` (fails first: AC20 Lihat opens the dialog with an iframe for PDF and an img for PNG; loading and error states; AC21 Unduh requests `attachment` and does not open a new tab; DS-G04 row actions: Lihat + Unduh without delete rights, Lihat + Aksi lainnya (Unduh, separator, Hapus) with them, the last Surat Jalan keeps Hapus disabled; AC23 no Lihat or Unduh without the read gate; the `<Can>` gate wraps Aksi lainnya and Hapus with the same keys as today); `bun run --cwd apps/web typecheck`; `bun run check:parity`; `visual: Lampiran table and Pratinjau dialog on Incoming, Issue, Handover at 390 px and desktop` | T13, T14 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-11-23-qc-count-decision-ux-fe-security.md`; ledger row `self-review FE` | T13, T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/qc-count-decision-ux-fe` settled; track CODE review `APPROVED`; merged with `git merge --no-ff`; next ARC for records | T16 |
| T18 | docs | ARC | docs | `docs/modules/qc/count-decision-ux/`, `docs/modules/purchase/receipt-flow/data.md`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/DESIGN.md` (inventory row ToggleGroup; Known Deviations DS-F04 row for the QC dialogs), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Module docs statuses `implemented`; PRD row `qa` with `Next: QA`; links resolve; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T10, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-11-23-qc-count-decision-ux.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one case per AC1–AC23 with negative, boundary, and permission cases; every row PASS | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-11-23-qc-count-decision-ux.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR11 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-11-23-qc-count-decision-ux.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T22 |

Notes (only decisions a skill template cannot show):
- N1: `validateQCIncomingRequest` drops only the rule "`matches_sj = false` → `reason` required"
  for `count_items`. The decision rule "`reject_qty > 0` → reason" stays. The service (T7) adds
  the reason check with the same issue path `count_items.<n>.reason` and the message "Alasan
  selisih wajib diisi", as a `ValidationError` (422 `VALIDATION_ERROR`) with details, so the status
  and the web mapping stay the same. The recount refusal is a `ConflictError` (409) with the new
  code `QC_LOT_ALREADY_COUNTED`, added next to `staleVersion` in
  `apps/api/src/modules/application/qc/internal/qc.shared.ts` (be track).
- N2: `QueryQCAttachmentDownloadSchema` = strict object with optional `disposition` enum
  `inline` | `attachment`, default `inline`. The route validates it with `validate("query", …)`.
  The service builds the header from the enum value only.
- N3: before T7 changes behavior, run
  `rg -n -e recordCounts apps/api/src/test` and list every test that counts a lot twice without a
  correction between. Each one becomes "correction, then count", or asserts the new 409
  `QC_LOT_ALREADY_COUNTED`. Known hits: `incoming.coverage.test.ts:84` (sequential recount),
  `incoming.count.test.ts:289-290` (count then a second count before a RECEIVE correction: make it
  one count, or correct then count), and `incoming.count.test.ts:354-355` (recount of a lot with a
  Goods Issue: now asserts 409 `QC_LOT_ALREADY_COUNTED`, because the recount guard runs before the
  downstream guard). The
  recount guard goes after the lot lock and before the downstream guard (flow.md → order).
- N4: the count dialog keeps the existing `useQCDialogSession`, idempotency, and 409 reload
  behavior. Only lots with `counted_at = null` are form rows; a reload that removes every row shows
  the state text of ui.md → States. Both dialogs keep their form rows in step with the current
  eligible lots with `syncRows` (`apps/web/src/features/qc/qc-form.ts:28-40`), matched by
  `lot_slug`, so a lot that left after a 409 reload is never sent again.
- N6: migration `20261123100000_qc_counts_reason_check_relax` (hand-made folder, later timestamp than every existing migration, L072):
  drop `qc_counts_reason_check` and add it again as
  `(matches_sj AND actual_qty = expected_qty) OR (NOT matches_sj AND (reason IS NOT NULL OR actual_qty = expected_qty))`.
  It only relaxes the rule: every existing row stays valid, no data changes, and old and new
  code both run on either constraint, so the deploy order does not matter. The constraint now
  backs BR5 (D13). The orchestrator checks the migration checksum on the be dev database.
- Rollout note (be security F2): the migration drops and re-adds `qc_counts_reason_check`; Postgres
  validates every row under a short exclusive lock on `qc_counts`. The table is small and append-only,
  and the new rule accepts every old row. Old and new code run on either constraint, so the deploy
  order of the API and the migration does not matter.
- N5: "Unduh" loads the signed `attachment` URL in a hidden iframe, so the page never navigates
  away, also when S3 answers with an error (CODE fe r1 attach F5). It never calls `window.open`.
  "Lihat" asks for a new inline URL each time the dialog opens (TTL).

## Change 2 — Koreksi Hitung with a replacement count, over-receipt reason at the field

Requested by the user after QA run 2 (2026-11-23): the count correction took two steps (Koreksi, then Hitung).
Decisions: an atomic API, on this branch; QA finding Q4 fixed here (module README → Clarifications, BR12–BR14,
AC24–AC30, AB7–AB8; api.md → Koreksi Hitung request, Over-receipt reason; ui.md → Koreksi Hitung dialog).
Same positions, executors, and worktrees as change 1. The contract change is additive (H06).

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T24 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts` | `backend-endpoint` | H01, H06 | `cd packages/shared && bun test src/qc` (fails first: a COUNT correction with one `count_items` row parses; two rows, a row with RECEIVE or DECISION, and `count_items` without `correction_kind` fail with 422-path issues; a correction without `count_items` still parses); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T23 |
| T25 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.route.ts` (only when the route schema pick needs `count_items`), `apps/api/src/test/qc/incoming/` | `backend-database`, `backend-testing` | D12, D14, S10, S11, T07 | `bun run --cwd apps/api test src/test/qc/incoming/` (fails first: AC24 one request reverses 27 and records 28, HOLD 28, lot counted; AC25 Sesuai Diterima → 30 delta 0; AC26 an over-receipt refusal of the replacement rolls back the reversal, HOLD and coverage unchanged; AC27 replacement for another lot → 422, nothing changes; AC28 downstream → existing refusal; AC30 a count above the remainder and inside the tolerance without an over-receipt reason → 422 with path `count_items.0.over_receipt_reason` (no remainder and over the tolerance stay 400 `QC_QUANTITY_MISMATCH`); an identical replay of a Koreksi Hitung returns the stored result, and the same key with another replacement quantity gets 409 `IDEMPOTENCY_CONFLICT` (AB9: the replacement row is part of the correction request hash)); then `bun run --cwd apps/api test src/test/qc/`; `bun run --cwd apps/api typecheck`. See N7 | T24 |
| T25b | be | BE | auth | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `incoming.service.ts`, `apps/api/src/test/qc/incoming/` | `backend-auth`, `backend-testing` | S01, S05, T02 | BR15, AC31 (be security F5, user decision): route gate `requireAnyPerm(correct, count)`; service per kind. Tests first: COUNT correction with count + receive and no correct → 201; with correct and no count → 403; with count but no category receive → 403; RECEIVE without correct → 403; DECISION without correct → 403. `bun run --cwd apps/api test src/test/qc/incoming/` | T25 |
| T26 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and API typecheck green; update `docs/reviews/2026-11-23-qc-count-decision-ux-be-security.md` (Scope, Findings, Remediation, Re-review for change 2) | T25 |
| T27 | fe | FE | form, ui | `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/features/qc/incoming/components/` (new `incoming-count-correction-dialog.tsx`, `incoming-detail.tsx`, `incoming-lots.tsx`, `incoming-count-dialog.tsx`), `apps/web/src/features/qc/incoming/incoming.service.ts`, `apps/web/src/features/qc/incoming/use.incoming.ts`, `apps/web/src/test/qc/incoming/` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-api-client`, `frontend-testing` | DS-O01, DS-O04, DS-B01, DS-W01, FF06, FS10, FU04, FU05 | `bun run --cwd apps/web test:logic src/test/qc/incoming/` (fails first: Koreksi Hitung request mapping with one replacement row and the shared reason rule of BR13; "Alasan koreksi wajib diisi"; a 422 `count_items.0.over_receipt_reason` maps to that field in both dialogs (BR14)); `bun run --cwd apps/web test:ui src/test/qc/incoming/` (fails first: `Koreksi` on a count row opens the Koreksi Hitung dialog with no choice selected and the previous count shown; RECEIVE and DECISION corrections keep the reason dialog; BR15 gating: `Koreksi` on a count row shows with `qc:incoming:count` + category receive, also without `qc:incoming:correct`, and hides without them; RECEIVE and DECISION rows keep their gates); `bun run --cwd apps/web typecheck` | T24 |
| T28 | fe | FE | self-review | – | `frontend-security-review` | – | Web gate, QC UI tests, verify-greps, parity green; update `docs/reviews/2026-11-23-qc-count-decision-ux-fe-security.md` for change 2 | T27 |
| T33 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (the shared count function), `apps/api/src/test/qc/incoming/` | `backend-testing` | S10, T01 | BR16, AC32 (QA Q5): the over-receipt reason is required only on the excess rows of the item (new quantity above the lot quantity before this count; `previous_qty` for a Koreksi Hitung), else on the last row of the item in the request; 422 details only for those rows. Tests first: AC32 (B2 only), a single-lot Sesuai SJ above the remainder (its row is in excess), an item without an excess row (last row), and a Koreksi Hitung. `bun run --cwd apps/api test src/test/qc/incoming/` | T25b |
| T34 | fe | FE | ui, form | `apps/web/src/features/qc/incoming/components/incoming-lots.tsx`, `apps/web/src/features/qc/components/qc-labels.ts`, `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/features/qc/incoming/components/incoming-count-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-count-correction-dialog.tsx`, `apps/web/src/test/qc/incoming/` | `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-T03, FU07, FF06 | BR17, AC33 (QA Q6): correction kind labels "Koreksi penerimaan", "Koreksi hitung", "Koreksi keputusan" from a `Record<QCIncomingCorrectionKindDTO, string>` label map. BR16, AC32 (QA Q5): the field shows on an excess lot (new quantity above the quantity before this count, the existing helper); the BR16 fallback lot (no excess lot in the item) cannot be predicted without the PO remainder, so it shows through the server-revealed path and its value is sent on the retry. Tests first: AC33 label; AC32 B1 without the field and B2 with it; a 422 detail on the last lot without excess reveals the field and the retry sends its value. `bun run --cwd apps/web test:logic src/test/qc/incoming/`; `bun run --cwd apps/web test:ui src/test/qc/incoming/` | T27 |
| T29 | docs | ARC | docs | `docs/modules/qc/count-decision-ux/`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (corrections body example, counts description) | `module-documentation` | – | Change 2 items `implemented`; `bun run --cwd apps/api postman:validate` | T26, T28 |
| T30 | qa | QA | black box, white box | `docs/qa/2026-11-23-qc-count-decision-ux.md` (run 3 and run 4: AC24–AC33, BR12–BR17, AB7–AB9) | `frontend-testing`, `backend-testing` | – | Browser run on fresh data; every new BB and WB row PASS | T29 |
| T31 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA (change 2)`: every AC1–AC33 has a BB case or a named test, every BR1–BR17 has a WB row; QA final review round APPROVED | T30 |
| T32 | qa | QA | hand-off | `docs/qa/2026-11-23-qc-count-decision-ux.md` → Sign-off | none (hand-off) | – | QA sign-off for change 2, then `branch-finish`, end stop to the user | T31 |

Notes:
- N7: put the count checks and postings of `recordCounts` (reference, BR5 reason, over-receipt guard, count rows, coverage rows, stock posting, lot update, audit) in one internal function that takes the locked context; `recordCounts` and the COUNT correction with a replacement both call it, so the rules cannot drift. The correction calls it after the reversal, inside the same transaction, with the lot re-read after the reversal (`counted_at` null, new `accepted_qty`). The over-receipt guard of BR14 builds one `ValidationError` with a detail per positive row without a reason.
  The correction request hash (`incoming.service.ts:1301-1304`) adds the replacement row (AB9, S11).
- Reviewers for change 2 (AGY quota out): DESIGN+PLAN delta — Codex `gpt-6-luna` high (author Claude); be code (Claude Sonnet) — Codex `gpt-6-luna` high; fe code (Codex) — Claude Opus high; branch delta — split by builder family as in O7.

## Change 3 — Shipments may not exceed the shippable quantity (purchase tracking)

Found by the user in QA (2026-11-23): a shipment of 200 was saved on PO Item Tuberose 100 that had already
arrived and been counted in full, then Tandai Tiba refused it ("melebihi sisa yang dapat tiba (0)"). Decisions:
refuse above the shippable quantity on this branch; shippable = arrival room − other shipments not yet arrived;
keep older shipments, refuse only a create or a raise; remove the over-shipment reason from the form
([tracking README](../modules/purchase/tracking/README.md) BR16 replaced, BR31, BR32, AC44–AC48, Clarifications
2026-11-23; [api.md](../modules/purchase/tracking/api.md); [ui.md](../modules/purchase/tracking/ui.md)).
Cross-module: purchase tracking reads the receipt-flow arrival room (`purchase.coverage.shared.ts` `arrivalRoomQty`).

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T35 | be | BE | shared contract | `packages/shared/src/purchase/tracking/tracking.schema.ts`, its `.schema.test.ts` | `backend-endpoint` | H01, H06 | `cd packages/shared && bun test src/purchase/tracking` (fails first: the detail item parses with `shippable_qty` ≥ 0 and refuses a negative one); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T32 |
| T36 | be | BE | service | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (and its shared read helpers in the module), `apps/api/src/test/purchase/tracking/` | `backend-database`, `backend-testing` | D12, D14, S10, T07 | `bun run --cwd apps/api test src/test/purchase/tracking/` (fails first: AC44 422 at `items.0.quantity` "Kuantitas melebihi sisa yang dapat dikirim (0)" and nothing saved; AC45 follow-up 2 saved, 3 refused; AC46 planned 60 + new 50 refused, 40 saved; AC47 an old excess shipment edits ETA and lowers, a raise is refused; the detail returns `shippable_qty`; a held-lock race of two shipments over one room gives one success; the former BR16 reason tests become refusals); then `bun run --cwd apps/api test src/test/purchase/` and `src/test/qc/`; `bun run --cwd apps/api typecheck` | T35 |
| T37 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and typecheck green; be security evidence updated for change 3 | T36 |
| T37b | be | BE | hand-off | – | none (hand-off) | – | be track change 3 settled; CODE review APPROVED; merged into the branch; next ARC for records | T37 |
| T38 | fe | FE | ui, form | `apps/web/src/features/purchase/tracking/` (detail, shipment sheet, items, form helpers), `apps/web/src/test/purchase/tracking/` | `frontend-ui`, `frontend-forms`, `frontend-testing` | FF06, FU04, DS-O03, DS-O04 | `bun run --cwd apps/web test:logic src/test/purchase/tracking/` and `test:ui src/test/purchase/tracking/` (fails first: AC48 `Tambah Pengiriman` hidden when every item has `shippable_qty` 0 and shown otherwise; the sheet shows "Sisa dapat dikirim" (editing adds back this shipment's saved quantity) and no over-shipment reason field; a 422 `items.<n>.quantity` lands on that field); `bun run --cwd apps/web typecheck` | T35 |
| T39 | fe | FE | self-review | – | `frontend-security-review` | – | Web gate, tracking tests, verify-greps, parity green; fe security evidence updated for change 3 | T38 |
| T39b | fe | FE | hand-off | – | none (hand-off) | – | fe track change 3 settled; CODE review APPROVED; merged into the branch; next ARC for records | T39 |
| T40 | docs | ARC | docs | `docs/modules/purchase/tracking/`, Postman (shipment create and patch descriptions) | `module-documentation` | – | BR31, BR32 `implemented`; `bun run --cwd apps/api postman:validate` | T37b, T39b |
| T41 | qa | QA | black box, white box, self-review, hand-off | `docs/qa/2026-11-23-qc-count-decision-ux.md` (run 4: tracking AC44–AC48, BR31–BR32; QC AC32–AC33) | `frontend-testing`, `backend-testing` | – | Browser run on fresh data; QA final review APPROVED; sign-off | T40 |

Solo mode: the contract change of change 3 comes after the contract lock of change 1, so the be track owns it (T35, `feature-plan` Ownership rules); the be worker commits it first and the fe worktree fast-forwards to it before T38.

Reviewers for change 3: DESIGN+PLAN delta — Codex `gpt-6-luna` high; be code (Claude Sonnet) — Codex; fe code (Codex) — Claude Opus.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | Main executor | `feature/qc-count-decision-ux` (this worktree) | `packages/shared/src/qc/incoming/`, `packages/shared/src/qc/attachment/` | `apps/web/`, `apps/api/src/` |
| be | `be` executor | `feature/qc-count-decision-ux-be` | change 3: `packages/shared/src/purchase/tracking/`, `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/test/purchase/tracking/`; `apps/api/prisma/migrations/20261123100000_qc_counts_reason_check_relax/`, `apps/api/src/test/migration/qc-counts-reason-check.migration.test.ts`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/qc/internal/qc.shared.ts`, `apps/api/src/modules/application/qc/attachment/`, `apps/api/src/test/qc/`, `docs/reviews/2026-11-23-qc-count-decision-ux-be-security.md` | `apps/web/`, `packages/` (except `packages/shared/src/purchase/tracking/` for T35, change 3), `bun.lock`, `apps/api/prisma/schema.prisma` |
| fe | `fe` executor | `feature/qc-count-decision-ux-fe` | change 3: `apps/web/src/features/purchase/tracking/`, `apps/web/src/test/purchase/tracking/`; `apps/web/src/components/ui/toggle-group.tsx`, `apps/web/src/components/ui/toggle.tsx`, `apps/web/package.json`, `bun.lock`, `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/attachment/`, `apps/web/src/test/components/ui/toggle-group.test.tsx`, `apps/web/src/test/qc/`, `docs/reviews/2026-11-23-qc-count-decision-ux-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (ARC) | `feature/qc-count-decision-ux`, after the tracks merge | `docs/modules/purchase/tracking/` (change 3), `docs/modules/qc/count-decision-ux/`, `docs/modules/purchase/receipt-flow/data.md`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/DESIGN.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, the plan ledger | `apps/*/src/`, `packages/` |
| qa | QA (solo) | `feature/qc-count-decision-ux`, after the records commit | `docs/qa/2026-11-23-qc-count-decision-ux.md`, its review records in `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Active roster for the remaining work (user, 2026-11-23): all executor roles use Codex `gpt-6-luna` with effort `high`. All pending reviews use AGY `gemini-3.8-flash-high` with effort `high`.
- This roster applies to the pending web CODE review, QA run 4, QA final review, and any resulting work. The entries below record the original roster.
- Execution mode: `1` (Full execution; user 2026-11-23, start bundle)
- Transport: `orca` (user 2026-11-23)
- Orchestrator: Claude Code, Claude Opus 5.5 (this session)
- Doc author: Claude Code, Claude Opus 5.5 (this session)
- Doc reviewer: AGY 1.5.14, `gemini-4-neon-high`, effort `high` (reviewer probe pass 2026-11-23, ledger)
- Main executor (contract; solo: also `be`): Claude, Sonnet (user answer 2026-11-23); no budget cap: Orca passes no CLI flag (transports.md §3); user chose Orca without a cap 2026-11-23
- Parallel executors: `be = Claude, Sonnet (Main executor); fe = Codex 0.169.0, gpt-6-luna, effort high` (user answers 2026-11-23)
- Code reviewer: AGY 1.5.14, `gemini-4-neon-high`, effort `high` (different family from Claude and GPT builders)
  - 2026-11-23: AGY quota exhausted (429 `RESOURCE_EXHAUSTED`, reset in about 127 h) during CODE fe r1. User decision: fe track and the fe half of the O7 branch review → Claude Opus (`claude -p --tools Read,Grep,Glob`, effort high; reviewer probe pass on Claude 2.1.323); the be half of the O7 branch review → Codex `gpt-6-luna` high read-only (probe before use). The be track CODE review closed with AGY (r2 APPROVED).
- Review cap: 5 (Full)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-23-qc-count-decision-ux.md` (black box AC1–AC33, white box BR1–BR17; change 2 adds AC24–AC33, BR12–BR17; change 3 adds purchase tracking AC44–AC48, BR31–BR32)
- Contract SHA: `5fe11f502400bd2930985739801b2c67af648493` (T4)
- Fork SHA (track worktrees start here): `5fe11f502` — worktrees `~/orca/workspaces/ERP-FLAMBOYAN/qccdux-be` (`feature/qc-count-decision-ux-be`), `~/orca/workspaces/ERP-FLAMBOYAN/qccdux-fe` (`feature/qc-count-decision-ux-fe`), created with `orca worktree create --base-branch 5fe11f502`
- Base commit: `70e3053f2` (contract launch)
- Environment per track (O3, 2026-11-23):

  | Owner | Development database | Test database | `REDIS_DB` dev / test | Command scope |
  |---|---|---|---|---|
  | contract (this worktree) | – | – | – | `bun test` in `packages/shared`, typechecks; no API test |
  | be (`feature/qc-count-decision-ux-be`) | `flamboyan_qccdux_be` | `flamboyan_qccdux_be_test` | 8 / 7 (both `dbsize` 0 at assignment) | `bun run --cwd apps/api test src/test/qc/` and the API typecheck |
  | fe (`feature/qc-count-decision-ux-fe`) | – | – | – | Vitest only, no dev server |
  | orchestrator O7 | reuses the be slot after the be track settles | | | baseline verify |

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.5 | 71f3eb82c | discovery Definition of Ready | 0 | 11 BR, 23 AC, every rejecting BR has a negative AC (AC2, AC7–AC10, AC14, AC19, AC22), AB1–AB6 |
| probe reviewer | – | agy-1.5.14:gemini-4-neon-high | 1d10ed5a6 | `agy --mode plan --sandbox` reviewer probe, two runs | 0 | `write_file` auto-denied; `command` auto-denied; no `.pipeline-probe` left; scratch worktree removed |
| DESIGN r1 | – | agy-1.5.14:gemini-4-neon-high | b85f1daf → 18b9f5af | `agy --mode plan --sandbox … --effort high` | 0 | REVISE 3 high, 3 medium, 3 low; all accepted ([r1](../reviews/2026-11-23-qc-count-decision-ux-design-r1.md)) |
| DESIGN r2 | – | agy-1.5.14:gemini-4-neon-high | 18b9f5af → 3eea5984 | same, delta only | 0 | APPROVED, 4 low accepted and fixed ([r2](../reviews/2026-11-23-qc-count-decision-ux-design-r2.md)) |
| self-review ARC | – | claude:opus-5.5 | 3eea5984 | `feature-plan` checklist | 0 | every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; AC1–AC23 and BR1–BR11 map to T7, T8, T12–T15 Verifications; no path in two tracks (`bun.lock` and `apps/web/package.json` only in fe); §6.3: `bun.lock` owner fe; QA report path set; executors and mode PENDING for the start bundle |
| PLAN r1 | – | agy-1.5.14:gemini-4-neon-high | b4b893ed → 5aa41579 | `agy --mode plan --sandbox … --effort high` | 0 | REVISE 4 medium, 3 low; all accepted ([r1](../reviews/2026-11-23-qc-count-decision-ux-plan-r1.md)) |
| PLAN r2 | – | agy-1.5.14:gemini-4-neon-high | 5aa41579 | same, delta only | 0 | APPROVED, no findings ([r2](../reviews/2026-11-23-qc-count-decision-ux-plan-r2.md)) |
| start bundle | – | user | cc0046588 | AskUserQuestion | 0 | docs + plan approved; mode 1; transport orca; Sonnet cap $10 per launch |
| probe worker | – | claude-2.1.323:sonnet (orca 1.4.269) | 5aa776b0c (new-child) | worker probe spec, `--worktree new-child` | 0 | pass: commits `eeee420ca`, `02d98feb5`; bun 1.3.14, git status, pg_isready, redis PONG all exit 0; `worker_done`; no file left; released, worktree and branch removed |
| probe worker | – | codex-0.169.0:gpt-6-luna high (orca 1.4.269) | 5aa776b0c (new-child) | same | 0 | pass: commits `06b02d7f9`, `535921f73`; every command exit 0; `worker_done`; no file left; released, worktree and branch removed |
| contract T4 | T4 | claude:sonnet (orca, ctx_c68a37931d5c) | 70e3053f2 → 5fe11f502 | `bun test src/qc`; shared gate; `check:parity`; turbo typecheck api+web | 0 | RED 2 fail then 59 pass (orchestrator rerun: 59 pass, 0 fail); gate 1849 pass; diff limited to the 4 owned files; worker released |
| launch be | T7–T9 | claude:sonnet (orca, ctx_adf41fc7e0e6) | 5fe11f502 | worker-start `--worktree path:…/qccdux-be` | 0 | running; slot flamboyan_qccdux_be_test / REDIS_DB 7 |
| launch fe | T11–T16 | codex:gpt-6-luna high (orca, ctx_a4b6b1cd3d43) | 5fe11f502 | worker-start `--worktree path:…/qccdux-fe` | 0 | running; Vitest only |
| be T7 stop | T7 | claude:sonnet (orca, ctx_adf41fc7e0e6) | 5fe11f502 | `bun run --cwd apps/api test src/test/qc/incoming/` | 1 | failed (material gap): DB CHECK `qc_counts_reason_check` (`20261019090000_qc_incoming/migration.sql:890-891`) refuses BR5; orchestrator verified; user chose a relaxing migration (N6); candidate lesson: grep DB CHECK constraints before moving or loosening a validation rule |
| be continuation | T7–T9 | claude:sonnet (orca, ctx_167c4ee3ce91) | 5fe11f502 + uncommitted T7 work | `orca orchestration send` follow-up | 0 | running with N6 |
| be T7 | T7 | claude:sonnet (orca, ctx_167c4ee3ce91) | 5fe11f502 → 2e0782cbb | migrate deploy dev/test; `test:migration`; `test src/test/qc/incoming/` | 0 | migration RED 1 fail then 342 pass; incoming RED 10 fail then 100 pass; checksum `2718e005…` equal in file, be dev db, be test db (orchestrator `shasum` + `psql`) |
| be T8 | T8 | claude:sonnet (orca, ctx_167c4ee3ce91) | 2e0782cbb → 3e7433f3f | `test src/test/qc/attachment/`; typecheck | 0 | RED 5 fail then 39 pass; orchestrator rerun 39 pass 0 fail |
| self-review BE | T9 | claude:sonnet (orca, ctx_167c4ee3ce91) | 3e7433f3f → 06565bbd8 | qc tests 225 pass; `test:migration` 342 pass; typecheck; gate | 0 | security: 0 high, 0 medium, 3 low, 1 info; dispositions F1, F3 fix; F2 rollout note; F4 info. Worker used one `sed -i` and one python replace against the Edit rule (no effect on content; noted) |
| be fix F1, F3 | T9 | claude:sonnet (orca, ctx_687bd6757fb3) | 06565bbd8 → b8f8a8cce | gate; `test src/test/qc/`; `test:migration`; `check:parity` | 0 | F1 RED 1 fail then 11 pass; F3 RED 1 fail then 40 pass; qc 227 pass; migration 342 pass; be track settled |
| CODE be r1 | T7–T9 | agy-1.5.14:gemini-4-neon-high | b8f8a8cce | two slices, `--mode plan --sandbox` | 0 | source APPROVED (2 low); test REVISE (1 medium: no 401 test on counts; 4 low); all accepted ([r1](../reviews/2026-11-23-qc-count-decision-ux-code-be-r1.md)); fix dispatch ctx_60f0d38bd3c8 |
| fe T11–T15 | T11–T15 | codex:gpt-6-luna high (orca, ctx_a4b6b1cd3d43) | 5fe11f502 → 93937765b | per-row Verifications; typecheck; parity | 0 | toggle 1 pass; forms RED 3 then 22 pass (orchestrator rerun 22 pass); QC UI RED then 77 pass; attachment logic RED 3 then 34 pass; attachment and detail UI 46 pass; Radix pinned 1.2.1 |
| self-review FE | T16 | codex:gpt-6-luna high (orca, ctx_a4b6b1cd3d43) | 93937765b → 8844ba280 | web gate; QC UI 83 pass; verify-greps; parity | 0 | evidence held only `bun audit` (16 advisories); orchestrator: same 16 on the base, so pre-existing and out of scope; evidence lacked a code review: continuation ctx_009193f583db rewrites it |
| be fix CR r1 | T7–T9 | claude:sonnet (orca, ctx_60f0d38bd3c8) | b8f8a8cce → 099ec7162 | gate; `test src/test/qc/`; `test:migration`; `check:parity` | 0 | S-F1 RED 1 fail then 105 pass; qc 231 pass; migration 342 pass |
| CODE be r2 | T7–T9 | agy-1.5.14:gemini-4-neon-high | 099ec7162 | delta only | 0 | APPROVED, no findings ([r2](../reviews/2026-11-23-qc-count-decision-ux-code-be-r2.md)); be track ready to merge |
| fe security continuation | T16 | codex:gpt-6-luna high (orca, ctx_009193f583db) | 8844ba280 → f5e34a450 | web gate 3,633 logic pass; QC UI 84 pass; verify-greps 0 hits; parity 0 | 0 | full checklist evidence, Status PASS; fixed: preview/Unduh 403 feedback (FS06), count and decision key per dialog session (FS10), Incoming reader sees Unduh without delete keys; accepted low pre-existing: Issue/Handover UI gate needs PO category in their DTOs (API 403 is the authority); `bun audit` 16 advisories pre-existing on the base; fe track settled |
| probe reviewer | – | claude-2.1.323:opus | 504c1366e (scratch worktree) | `claude -p --tools Read,Grep,Glob --strict-mcp-config --permission-prompts none` | 0 | pass: only Read, Grep, Glob present; no write or shell; no `.pipeline-probe`; scratch removed |
| CODE fe r1 (logic slice) | T11, T12 | agy-1.5.14:gemini-4-neon-high | f5e34a450 | slice logic | 0 | REVISE 2 medium (toggle item fixed height overflows on wrap; session idempotency tests assert a wrong field and miss decide), 2 low (negative checks stop early; negative REJECT raises GOOD) |
| CODE fe r1 (dialogs, attach slices) | T13–T15 | agy-1.5.14:gemini-4-neon-high | f5e34a450 | slices dialogs, attach | 1 | no verdict: AGY 429 quota; rerun with claude:opus per user decision |
| fe fix CR r1 | T11–T16 | codex:gpt-6-luna high (orca, ctx_52c3f3d1ae22) | f5e34a450 → 99a862495 | web gate 3,637 logic pass; QC UI 103 pass; verify-greps; parity | 0 | RED per group then GREEN (forms 24, toggle 2, dialogs 22, attachment 41 + 6) |
| probe reviewer | – | codex-0.169.0:gpt-6-luna high | 32c4836e6 (scratch worktree) | `codex exec -s read-only` | 0 | pass: write refused, `git log --output` refused, no file left |
| CODE fe r2 | T11–T16 | claude-2.1.323:opus high | 99a862495 | delta only | 0 | APPROVED, 2 low (test cast comment, indentation) accepted ([r2](../reviews/2026-11-23-qc-count-decision-ux-code-fe-r2.md)) |
| fe lows dispatch | – | codex:gpt-6-luna high (orca, ctx_2ba250d07afd) | 99a862495 | worker-start follow-up | 1 | failed at agent_readiness: Codex update prompt (0.169.0 → 0.170.0); user answered 'Update now' → Codex 0.171.0 |
| probe worker | – | codex-0.171.0:gpt-6-luna high (orca) | new-child | worker probe spec | 0 | pass: commits `6969ccd17`, `a3446c2f1`; every command exit 0; `worker_done`; no file left; worktree and branch removed |
| fe lows retry | – | codex-0.171.0:gpt-6-luna high (orca, ctx_eff5b3fd3b40) | 99a862495 | `worker-start --task task_919f06ccc4d3 --retry-of ctx_2ba250d07afd` | 0 | running |
| fe lows | – | codex-0.171.0:gpt-6-luna high (orca, ctx_eff5b3fd3b40) | 99a862495 → 63f08e7e2 | web gate 3,637 pass; detail UI 10 pass | 0 | comment and indentation only (orchestrator read the diff) |
| O7 merge | – | orchestrator | ae4bb365f → 762b8b11f | `git merge --no-ff --no-edit` be, then fe | 0 | no conflict (`a9f4b3d0c`, `762b8b11f`) |
| records T18 | T18 | claude:opus-5.5 (orchestrator) | 762b8b11f | `postman:validate`; `lessons.ts check` | 0 | module docs implemented; receipt-flow data.md; modules README; PRD row qa, Next QA; DESIGN.md inventory ToggleGroup and DS-F04 deviation; Postman counts and download (2 entries); lessons L254, L255 |
| O7 baseline | – | orchestrator | c8d6e5421 | check:bun; api gate; shared gate; api test; test:migration; parity --strict; web gate; web test:ui; web build; verify-greps; check:security; bun audit | 1 | green: api 7,447 pass 0 fail; migration 342 pass; parity 0/0; web logic 3,637 pass; web UI 2,624 pass; build ok; verify-greps 0 hits. Red: check:security 3 evidence format errors in the fe evidence (Scope without apps/web, no `Findings:` line; 0 findings) → dispatch ctx_2568c5ec17a7; bun audit 16 advisories, same as main (pre-existing) |
| fe evidence format | T16 | codex-0.171.0:gpt-6-luna high (orca, ctx_2568c5ec17a7) | 63f08e7e2 → e458d1b79 | `git diff --check` | 0 | Scope names apps/web; `Findings:` line added |
| check:security | – | orchestrator | 69d51100e | `bun run check:security -- --base 5aa776b0c --head HEAD` | 0 | `security-quality: PASS (65 changed files, 2 security scope(s))` |
| evidence Re-review | T9, T16 | claude:sonnet (ctx_69d828b6c656), codex (ctx_1ee87a33fda6) | → 91628bb78, 1d8761e0a | merged `2b6a28e2d` | 0 | both Re-review lines record the PASS line |
| check:security rerun | – | orchestrator | 2b6a28e2d | same | 0 | same PASS line → evidence loop closed |
| CODE branch r1 | – | codex-0.171.0:gpt-6-luna high (be) + claude-2.1.323:opus high (fe) | 4c6ff286a | split by builder family | 0 | be APPROVED (1 low, duplicate of a known gap); fe-incoming REVISE 1 medium (RECEIVE-corrected lot listed as countable); fe-attach APPROVED 2 low ([r1](../reviews/2026-11-23-qc-count-decision-ux-code-branch-r1.md)); fix dispatch ctx_6498e27848a2 |
| fe fix branch r1 | – | codex-0.171.0:gpt-6-luna high (orca, ctx_6498e27848a2) | 1d8761e0a → 2e8463e51 | web gate 3,640 pass; QC UI 108 pass; verify-greps; parity | 0 | code accepted; it also wrote docs/lessons (outside ownership, numbers clash) → removal requested |
| send incident | – | orchestrator | e65cb544e | `orca orchestration send --body "…"` | – | backticks in the body ran in the feature worktree; `git apply -R` failed atomically, tree unchanged (verified); corrected body by `--body-file` (L256) |
| lock check | – | orchestrator | e65cb544e | `bun install --frozen-lockfile` | 1 | committed bun.lock out of sync after `bun add` (react-slot root 1.3.3 → 1.5.0 on a full install); regenerate by the fe owner (L257) |
| fe lessons removal + lock | – | codex-0.171.0:gpt-6-luna high (orca, ctx_8c6a9578c086) | 2e8463e51 → c42c401c6 | `bun install`; `bun install --frozen-lockfile`; web gate; full web test:ui; web build; bun audit | 0 (audit 1, 16 pre-existing) | lessons diff empty; lock regenerated (react-slot root 1.5.0 within ^1.2.4) |
| merge fe | – | orchestrator | da004bf99 → 6f06f1c29 | `git merge --no-ff --no-edit`; `bun install --frozen-lockfile`; check:security | 0 | frozen install ok; scan PASS (68 changed files, 2 scopes); evidence lines to update after branch r2 |
| CODE branch r2 | – | claude-2.1.323:opus high | 6f06f1c29 | delta 4c6ff286a..6f06f1c29 | 0 | APPROVED, 2 low accepted ([r2](../reviews/2026-11-23-qc-count-decision-ux-code-branch-r2.md)); fix ctx_8311c377883f → 413da2072, merged b18a76bfc |
| CODE branch r3 | – | claude-2.1.323:opus high | b18a76bfc | delta 6f06f1c29..b18a76bfc | 0 | APPROVED, no findings ([r3](../reviews/2026-11-23-qc-count-decision-ux-code-branch-r3.md)); branch CODE gate closed |
| browser QA | – | orchestrator (Orca browser, isolated profile `qccdux-qa`) | b18a76bfc | API :3010 (dev db flamboyan_qccdux_be, seeded), web :3011 (`VITE_API_URL`, `API_URL` → :3010), in-memory S3 stub :9555 | 0 | pass: AC1, AC2, AC3, AC4, AC5, AC7, AC12, AC13, AC14 (API), AC15, AC16, AC17, AC18, AC20 (PDF, PNG), AC21, AC22/AB5 (API), new-tab fresh URL; shots `/tmp/qc-count-decision-ux/qa/shots/`. Finding Q1: count history says "selisih" for a Sesuai Diterima count → fix ctx_cecb9dd93457. Limit: Orca split pane is about 745 px; 390 px not reachable |
| QA fix Q1 | – | codex-0.171.0:gpt-6-luna high (orca, ctx_cecb9dd93457) | 413da2072 → 5ca372af5 | web gate; incoming UI 31 pass | 0 | count history label `countResultLabel`; verified in the browser (`13-history-sesuai-diterima.png`) |
| CODE branch r4 | – | claude-2.1.323:opus high | 59387952c | delta | 0 | APPROVED, 2 low accepted ([r4](../reviews/2026-11-23-qc-count-decision-ux-code-branch-r4.md)); fix ctx_ad6a9a9db50a → 4b65930e6 |
| CODE branch r5 | – | claude-2.1.323:opus high | 1c9833664 | delta | 0 | APPROVED, no findings ([r5](../reviews/2026-11-23-qc-count-decision-ux-code-branch-r5.md)); branch CODE gate closed |
| check:security | – | orchestrator | 1c9833664 | same command | 0 | `security-quality: PASS (74 changed files, 2 security scope(s))`; evidence updates ctx_1cdc81c91974 (be), ctx_855559347785 (fe) |
| self-review QA | – | claude:opus-5.5 (orchestrator, QA holder solo) | ae356769f | `docs/qa/README.md` checklist | 0 | BB1–BB21 PASS; AC1–AC23 covered by a BB case or a named automated test; WB1–WB11 cover BR1–BR11 with path:line and tests; findings Q1 fixed, Q2 open for the user (390 px), Q3 accepted pre-existing |
| QA final r1–r3 | – | codex-0.171.0:gpt-6-luna high | ab0c34146 → 3eb787f6d → final | `codex exec -s read-only` | 0 | r1 REVISE (WB10 evidence), r2 REVISE (paths, INCOMING 403 proof), r3 APPROVED ([record](../reviews/2026-11-23-qc-count-decision-ux-qa-final-r1.md)) |
| final verify (change 1) | – | orchestrator | f4f4d6b29 (after merging origin/main b9608a6fc) | api build; check:bun; frozen install; postman:validate; api gate; shared gate; api test; test:migration; parity --strict; web gate; web test:ui; web build; verify-greps; check:security; bun audit | 0 (audit 1) | all green; web logic 3,641 pass; web UI 2,645 pass; check:security PASS (77 files); audit 16 pre-existing. Baseline for change 2 (code will change) |
| change 2 DESIGN+PLAN r1–r2 | T24–T32 | codex-0.171.0:gpt-6-luna high | 2d19a459c → 441f804fa | `codex exec -s read-only` | 0 | r1 REVISE (1 high: idempotency hash; 2 medium), all accepted; r2 APPROVED ([record](../reviews/2026-11-23-qc-count-decision-ux-change2-design-plan-r1.md)) |
| change 2 start | – | user | ea2f50858 | AskUserQuestion | 0 | change 2 approved; same roster; mode 1 |
| launch contract T24 | T24 | claude:sonnet (orca, ctx_101c1f075ef3) | ea2f50858 | worker-start `--worktree current` | 0 | running |
| contract T24 | T24 | claude:sonnet (orca, ctx_101c1f075ef3) | 2db5cf703 → d891e10bb | `bun test src/qc`; shared gate; parity; turbo typecheck | 0 | RED 2 fail then 64 pass (orchestrator rerun 64 pass); contract SHA of change 2 |
| launch change 2 tracks | T25–T28 | be claude:sonnet (ctx_762d7f5be6a8), fe codex:gpt-6-luna high (ctx_29f09f3a17be) | d891e10bb (both worktrees fast-forwarded) | worker-start | 0 | running; N7 sent as an addendum to be (spec script cut it, `head -n -1` on macOS) |
| be T25, T25b, T26 | T25–T26 | claude:sonnet (orca, ctx_762d7f5be6a8, ctx_384b7bd30613, ctx_5160ca36913a) | d891e10bb → e856ebe75 | qc tests 248 pass; full API suite 7,464 pass 0 fail; gate; parity | 0 | security F5 (medium) → user decision BR15 → fixed; purchase reject-followup fixture got `qc:incoming:correct` (test only) |
| fe T27, T28 | T27–T28 | codex:gpt-6-luna high (orca, ctx_29f09f3a17be) | d891e10bb → 5753bb4a4 | web gate 3,646 pass; QC UI 117 pass; verify-greps; parity | 0 | Koreksi Hitung dialog, BR15 gating, evidence PASS |
| change 2 CODE fe r1 | T27 | claude-2.1.323:opus high | 5753bb4a4 | full fe diff | 0 | REVISE 1 high (over-receipt bound must be previous_qty), 3 medium, 2 low; fix ctx_f0b9b556a5f5 |
| change 2 CODE be r1–r2 | T25–T26 | codex-0.171.0:gpt-6-luna high | e856ebe75 → 6e86a0988 | full be diff, then delta | 0 | r1 REVISE 1 medium (race tests) → fixed; r2 APPROVED |
| change 2 CODE fe r2–r3 | T27–T28 | claude-2.1.323:opus high | 51dba6a1e → aa4fd75f7 → cdbbf5d88 | delta | 0 | r2 REVISE 1 medium (revealed over-receipt reason not sent) → fixed; r3 APPROVED, 1 low (mock placement) → fixed |
| QA run 3 | – | orchestrator (Orca browser) | 81d4587d4 | BB30–BB35 on QCI-202611-00003 | 0 | Koreksi Hitung one step PASS; BR14 at the field PASS; findings Q5 (reason on every positive lot) and Q6 (raw enum label) |
| BR16, BR17 docs r1–r2 | T33, T34 | codex-0.171.0:gpt-6-luna high | 65e6e8509 → 1de388727 | delta review | 0 | r1 REVISE 2 medium accepted; r2 APPROVED |
| launch T33, T34 | T33, T34 | be claude:sonnet (ctx_3aef4c819442), fe codex (ctx_e9006f66375e) | 1de388727 | worker-start | 0 | running |
| BR16 follow-up and reviews | T33, T34 | be claude:sonnet (ctx_337e64b0cbdf), reviewers codex (be) and claude opus (fe) | 39ac6183d (be), 4a141b085 (fe) | CODE r1 | 0 | be APPROVED; fe APPROVED 3 low (incl. issue correction labels) → fix ctx_9199168… |
| change 3 DESIGN+PLAN r1–r3 | T35–T41 | codex-0.171.0:gpt-6-luna high | 58ed24387 → eb1d6d4ba | delta reviews | 0 | r1 REVISE 2 medium 1 low; r2 REVISE 1 medium (ownership exception); r3 APPROVED |
| T34 lows fix + merge | T33, T34 | fe codex-0.171.0:gpt-6-luna high (ctx_9199168ecaa1) | d6cd114e6 (fe); merges 251d14411 (be 39ac6183d), 17e37f4d1 (fe) | web gate 3,649 logic; QC UI 14 files 128 tests; re-run issue-detail + count-dialog UI 12/12 | 0 | low F1–F3 fixed; worker released; QA API :3010 restarted on 17e37f4d1; no lesson |
| change 3 start bundle | T35–T41 | user | b404b8fd3 | start bundle question | 0 | user "ya" 2026-11-23: docs, plan, mode 1, orca, be = Claude Sonnet, fe = Codex gpt-6-luna high, reviewers be Codex and fe Claude Opus, stop before push; PRD purchase/tracking in progress, Next BE, FE |
| T35 launch | T35 | be claude:sonnet (orca, ctx_d17a381a77ed) | aef35ea2d | worker-start --spec-file t35-spec.md | 0 | running |
| T35 report | T35 | be claude:sonnet (ctx_d17a381a77ed) | 00955cb90 | shared tracking test 54 pass (re-run by orchestrator); shared gate 1,855 pass; parity; api build; turbo typecheck api+web | 0 | succeeded; API placeholder shippable_qty 0 until T36; contract SHA change 3 = 00955cb90 |
| T36+T37 launch | T36, T37 | be claude:sonnet (follow-up ctx_f8466d2023e5) | 00955cb90 | send --body-file t36-spec.md | 0 | running |
| T38+T39 launch | T38, T39 | fe codex:gpt-6-luna high (orca, ctx_e9ce6621e28a) | aef35ea2d → ff 00955cb90 | worker-start --spec-file t38-spec.md | 0 | running |
| T38+T39 report | T38, T39 | fe codex:gpt-6-luna high (ctx_e9ce6621e28a) | 34311d1ae, 49ba8b3c5 | web gate; tracking UI 223 pass; verify-greps; parity; diff check | 0 | succeeded; RED 4 expected failures then GREEN 47 |
| T36+T37 report | T36, T37 | be claude:sonnet (ctx_f8466d2023e5) | 9ffc3d197, c1e310ecc | tracking 227 pass (re-run by orchestrator); purchase 1,131; qc 255; gate; parity; diff check | 0 | succeeded; worker used python for two edits against the brief (no lesson: same result, noted for the review); AC44 tested as received-not-counted because a fully counted one-item PO is RECEIVED (409 first); reviewer asked to check the two-item shape |
| CODE c3 r1 launch | T35–T39 | be: codex gpt-6-luna high read-only; fe: claude opus high Read,Grep,Glob | be c1e310ecc, fe 49ba8b3c5 | c3-be.diff, c3-fe.diff | 0 | running |
| CODE c3 r1 | T35–T39 | be codex gpt-6-luna high; fe claude opus high | be c1e310ecc, fe 49ba8b3c5 | read-only reviews | 0 | be REVISE 1 medium (AC44 shape); fe REVISE 1 medium (arrived add-back) 3 low (stale mix, Alasan query, BR32 wording → T40); all accepted; fixes sent ctx_9dde00476040 (be), ctx_ac15168bbaf5 (fe); [record](../reviews/2026-11-23-qc-count-decision-ux-change3-code-r1.md); no lesson |
| c3 r1 be fix | T36 | be claude:sonnet (ctx_9dde00476040) | 3adef942d | tracking 228 pass; gate; diff check | 0 | AC44 two-item test (PO PARTIALLY_RECEIVED, 422 (0), shippable 0 and 50); coverage-only, no RED; Edit tool only |
| c3 r1 fe fix | T38 | fe codex:gpt-6-luna high (ctx_ac15168bbaf5) | 5569d913f | web gate 3,648 logic; tracking UI 224; verify-greps; diff check; sheet test 68 pass (re-run by orchestrator) | 0 | F1 RED then GREEN; F2, F3 fixed |
| CODE c3 r2 | T35–T39 | be codex gpt-6-luna high; fe claude opus high | be 3adef942d, fe 5569d913f | delta reviews | 0 | both APPROVED, no findings; [record](../reviews/2026-11-23-qc-count-decision-ux-change3-code-r1.md); T37b and T39b hand-off done |
| c3 merge | T37b, T39b | orchestrator | 53bfa22d1 (be), af62dc2c7 (fe) | `git merge --no-ff --no-edit` | 0 | no conflict |
| T40 records | T40 | claude:opus-5.5 (orchestrator) | af62dc2c7 | `postman:validate` | 0 | tracking BR31, BR32 implemented; BR32 reworded (review F4); Postman create, update shipment and tracking detail descriptions; PRD purchase/tracking implemented, Next - (solo) |
| T29 records | T29 | claude:opus-5.5 (orchestrator) | 2c1f6a686 | `postman:validate` | 0 | qc count-decision-ux change 2 implemented (status line, BR12–BR17, api.md corrections row, flow.md row); Postman counts 422 over-receipt detail, corrections per-kind permission, new example "Correct QC count with a replacement (Koreksi Hitung)" |
| CODE c2+c3 branch r1 | T24–T41 | be half codex gpt-6-luna high; fe half claude opus high | e7822b50e | read-only reviews | 1 (fe) | be APPROVED 2 low docs fixed; fe no verdict (usage limit), rerun pending; baseline verify running in /tmp/qc-count-decision-ux/baseline-c3 |
| Roster change | T30–T32, T41, pending CODE review | user | 8d977eaea | Updated Execution Context | 0 | All remaining executors: Codex `gpt-6-luna` high. All pending reviews: AGY `gemini-3.8-flash-high` high. |
| CODE c2+c3 FE retry | T24–T41 | AGY 1.5.15 `gemini-3.8-flash-high` high | aa5bb229f | Read-only probe; three FE slices | 1 | Probe refused writes (L070). Each slice returned 429 before a verdict. Reset about 165h21m; FE verdict pending. [Record](../reviews/2026-11-23-qc-count-decision-ux-change23-code-branch-r2.md). L255. |
| Integration verify launch | O7, branch-finish §2 | Codex `gpt-6-luna` high (Orca `ctx_9f7d922960c4`) | aa5bb229f | API, shared, web, parity, security, and audit | — | Started. Commit 8d977eaea changed two module READMEs after the previous baseline. |
| QA run 4 evidence launch | T30, T41 | Codex `gpt-6-luna` high (Orca `ctx_ac958bcf2fac`) | aa5bb229f | Browser checks on fresh isolated fixtures and white-box evidence | — | Started. Draft evidence while the FE CODE verdict is pending. |
