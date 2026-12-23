# Plan: QC Hold texts and inspection form

Date: 2026-12-22 · Branch: `feature/qc-ba-template` (flow §2.0) · Tier: Full
Modules: [qc/form-templates](../modules/qc/form-templates/README.md)

## Change brief

- QC types Akar Permasalahan, Tindakan Perbaikan, Tindakan Pencegahan, and Kesimpulan of a Hold, and the Berita Acara (FRM-QC-11) prints
  them ([README](../modules/qc/form-templates/README.md) BR1–BR11).
- Each lot gets the print "Pemeriksaan Barang Datang" in the layout of FRM-QC-02 (BR12–BR24).
- The texts are append-only revisions in a new table ([data.md](../modules/qc/form-templates/data.md)). Two `PATCH` endpoints write them
  ([api.md](../modules/qc/form-templates/api.md)). The server computes the result of the inspection form
  ([flow.md](../modules/qc/form-templates/flow.md)).
- The upload of a signed BA keeps the lot version of the moment its dialog opened (AB7). The page Penyerahan shares this hook.
- Screens and prints: [ui.md](../modules/qc/form-templates/ui.md). No new permission key, enum value, queue, or dependency.
- Non-goals: sorting 100% (another branch), a new report number, changes to Laporan Kualitas and Laporan Kuantitas, and the open item of N7.
- The code is new. It takes nothing from the closed draft PR #1068.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed; SA hand-off note in README `## Ready` | ARC (Kujangga) |
| ARC | Kujangga | T4–T9, T27–T28 | Start bundle approved, `self-review ARC` row, contract and fork SHA. Records: module docs `implemented`, PRD row, Postman | BE and FE (Kujangga); after T28: QA (Kujangga) |
| BE | Kujangga | T10–T17 | `be` tasks in the ledger, affected tests and type check green, security evidence, CODE review `APPROVED`, track merged | ARC (Kujangga) for records |
| FE | Kujangga | T18–T26 | `fe` tasks in the ledger, affected tests and type check green, security evidence, CODE review `APPROVED`, track merged | ARC (Kujangga) for records |
| QA | Kujangga | T29–T32 | O7 baseline green, CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

QA runs the full gate once on the integrated branch after T28 (O7 baseline), before the CODE branch review, T29, and T30. `branch-finish` §2
reuses it when later commits add only records. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/form-templates/README.md`, `docs/modules/qc/form-templates/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop in README `## Ready` (`5910d966d`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | The SA hand-off note in README `## Ready`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the plan commit that the PLAN review approves | T3 |
| T5 | docs | ARC | docs (approval) | this plan, `docs/prd/README.md` (the row), `docs/modules/qc/form-templates/` (plan path) | `feature-plan`, `github-tracking` | – | After the start bundle: one commit `docs(plan): qc form templates approved`; `## GitHub` filled | T4 |
| T6 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_hold_actions/migration.sql`, `packages/shared/src/qc/incoming/incoming-hold-action.schema.ts` (new), `packages/shared/src/qc/incoming/incoming-hold-action.schema.test.ts` (new), `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing`, `print-report` | D01, D11, D13, D14, H01, H06, L111, L212 | The schema part of the lock: one additive commit, in the two phases of `orchestrator` O4 (N1). The SQL has no `DROP`. Shared tests fail first: strict body, required nullable keys, 2.000 passes and 2.001 is refused at its field (AC14), trim before the bound, NUL refused, empty text becomes null; a stored result without the three new response fields still parses. Then `migrate deploy` and `migrate status` on the track databases, `bun run --cwd apps/api test:migration`, `bun run --cwd packages/shared gate`, `bun run check:parity`, `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T7 | contract | ARC | tests (reset) | `apps/api/src/test/setup.ts` | `backend-database`, `backend-testing` | L144, L290 | A probe under `/tmp/qc-form-templates/` inserts one revision of a quality Hold and one of a quantity Hold on the track test database, then calls `resetDatabase`: it fails before the change and passes after (N2). Then `bun run --cwd apps/api typecheck` | T6 |
| T8 | contract | ARC | shared contract (rules) | `packages/shared/src/qc/incoming/inspection-form-calculation.ts` (new), `packages/shared/src/qc/incoming/inspection-form-calculation.test.ts` (new), `docs/prd/README.md` (the row: `contract-locked`, `Next: BE, FE`) | `backend-endpoint`, `backend-testing`, `print-report` | FA10, D07, S10 | Shared tests fail first, one case per clause (N3): AC16, AC17 (null), AC18 (12 and 0 issues), AC19–AC28, AC29 (null); a surplus "Lebih"; quality check only; "Cek ulang" alone gives null, and with another active check it prints; both Holds at once give both BA numbers; a replaced or corrected row is out; the release reason of the count without the box and PO surplus reasons; the notes of Keputusan Akhir are out; a decision that reuses a sample; `box_count` from the count, then `packing_lines`, then null; `inspected_on` per source; an old lot with an undecided rest. This commit is the contract, hand-off, and fork SHA, so it runs the complete checks of T6 again and holds the PRD status | T7 |
| T9 | contract | ARC | hand-off | this plan (Contract SHA = Fork SHA = T8; T6 named as the schema commit) | none (hand-off) | – | `git merge-base --is-ancestor <T6> <T8>` exits 0. One metadata commit `docs(plan): record the contract SHA`; ledger row `hand-off ARC`, next BE and FE (Kujangga). ARC stops | T8 |
| T10 | be | BE | tests (database) | `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/reset-database.test.ts`, `apps/api/src/test/migration/qc-hold-actions.migration.test.ts` (new) | `backend-database`, `backend-testing` | D13, D14, L009, L120, L290 | `cleanupQcRows` with one revision per owner kind fails first; then both resets pass (N2). The migration test proves I1–I6 of `data.md` by constraint or trigger name: two owners, no owner, a "Cek ulang" or Release owner, a first revision with four nulls, a whitespace-only text, the same revision twice for each owner kind, a gap, an update, a delete. 2.001 characters give SQLSTATE 22001. A later revision with four nulls is stored. `bun run --cwd apps/api test src/test/qc/reset-database.test.ts`, `bun run --cwd apps/api test:migration`, `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | service (reads of the texts) | `apps/api/src/modules/application/qc/incoming/internal/incoming-hold-action.shared.ts` (new), `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-count-view.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-view.shared.ts`, `apps/api/src/test/qc/incoming/incoming.hold-action-read.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | D09, D10, S22, H06, L174 | New cases fail first (N4): current texts per Hold, null for a never-edited Hold, four nulls after a clear; 20 newest changes per lot across both owner kinds with equal `changed_at`; the previous texts of the first shown row outside the 20; the SQL reads at most 20 rows per Hold; the same query count for 1 and 5 lots; the timeline and a stored result leave out only the two dedicated event sources (N9); the detail has `hold_action_changes`, and the stored result and the replay of a real mutation do not have the key; the list read has no new field. `bun run --cwd apps/api test src/test/qc/incoming/`, `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | service (inspection form) | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts`, `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts` (new) | `backend-endpoint`, `backend-testing`, `print-report` | D07, D09, S10, S22, FA10 | New cases on real rows fail first: AC16, AC18, AC21, AC22, AC24, AC26, AC29; both Holds at once; the reasons and notes come from the right columns; box lines, then `packing_lines`; `inspected_on` after Keputusan Akhir stays the day of the check; the status stays after the samples of Keputusan Akhir and after a warehouse receipt; only the detail read has the field. `bun run --cwd apps/api test src/test/qc/incoming/`, `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | service (lock reuse) | `apps/api/src/modules/application/qc/internal/hold-lock.shared.ts` (new), `apps/api/src/modules/application/qc/attachment/attachment.service.ts`, `apps/api/src/test/qc/attachment/attachment.decision.test.ts` | `backend-endpoint`, `backend-testing`, `file-upload` | A08, D14, L233 | A move without a new behavior (N5). The attachment tests pass before and after. One added case per owner kind keeps the present rule: a delete works on an open or reopened Hold and is refused on an ended or corrected one. `bun run --cwd apps/api test src/test/qc/attachment/`, `bun run --cwd apps/api typecheck` | T12 |
| T14 | be | BE | service (write) | `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts` (new), `apps/api/src/modules/application/qc/incoming/incoming.schema.ts`, `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts` (new), `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing`, `file-upload` | S10, S11, D12, D14, T07, T08, L233, L268 | Service cases fail first, for both owner kinds: AC2, AC8 (stock, lot status, and `held_qty` stay), AC10, AC13; AC6 and AC9 with two files (the first delete keeps the lock, the last one opens it), an ended Hold, and a reopened Hold with a file (409 `QC_HOLD_ACTION_LOCKED`); a corrected Hold that still has an active file, and a corrected receipt (400 `QC_STATE_INVALID`); each refusal has its exact code and changes no row. Held-lock cases fail first: texts against a signed upload in both orders (AB2), texts against a check correction and a receipt correction in both orders (BR8), two parallel sends of one key (AB6), an upload with the version from before a text change (AB7: 409, no file). `bun run --cwd apps/api test src/test/qc/incoming/ src/test/qc/attachment/`, `bun run --cwd apps/api typecheck` | T13 |
| T15 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.controller.ts`, `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `apps/api/src/app.ts` (`OMIT_BODY`), `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts` (new), `apps/api/src/test/middleware/request.logger.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S02, S03, S05, S11, S26, A01, T01, T02, L226 | Route cases fail first through `app.request` with a non-system actor, for both paths: 200 with the exact minimum keys and a text of 2.000 characters, stored and returned unchanged (AC14), 401, and 403 for each missing key alone (AC11, AC12, PO category `read`, `qc:incoming:count`); AC14 (422 with the field path); unchanged texts 400; 404 for a Hold of another Incoming, a Release, and a "Cek ulang" (AB4); 413; two accounts from one version, the second 409 (AB3); a replay gives `replayed: true` and the first result also after a lock, a correction, and an ended Hold, and 403 after a lost PO category key; the same key with other texts, another version, or another Hold gives 409 `IDEMPOTENCY_CONFLICT`; the same key of another account is a new request; a refusal or a replay adds no revision, version, event, or log. One activity log with the BA number and no text; no text in the request log for 200, 401, and 422 (AB8). `bun run --cwd apps/api test src/test/qc/incoming/ src/test/middleware/`, `bun run --cwd apps/api typecheck`, `bun run --cwd apps/web typecheck` | T14 |
| T16 | be | BE | self-review | `docs/reviews/2026-12-22-qc-hold-texts-be-security.md` | `backend-security-review` | – | Ledger row `self-review BE`; evidence file; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit | T15 |
| T17 | be | BE | hand-off | – | none (hand-off) | – | Track PR `feature/qc-ba-template-be` into `feature/qc-ba-template`; peer CODE review loop `APPROVED`; ARC merges it and writes the row `hand-off BE` (after the last track also the PRD row `built`); next ARC (Kujangga). BE stops | T16 |
| T18 | fe | FE | ui (upload recovery) | `apps/web/src/features/qc/incoming/use.ba-upload.ts`, `apps/web/src/features/qc/penyerahan/use.penyerahan.ts`, `apps/web/src/features/qc/incoming/components/ba-upload-provider.tsx`, `apps/web/src/features/qc/incoming/components/decision-ba-upload-dialog.tsx`, `apps/web/src/test/qc/incoming/use.ba-upload.test.tsx` (new), `apps/web/src/test/qc/incoming/decision-ba-upload-dialog.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-ready.test.tsx` | `frontend-api-client`, `frontend-ui`, `frontend-testing`, `file-upload` | FS10, FS12, DS-M01, DS-M07, L229, L234 | Tests fail first (N6, AB7): a refresh to version 8 behind an open dialog still sends 7; the refusal closes the dialog and drops the unsent files; the next opening takes 8; a change to 9 after it is refused again; an own stored file raises the version; the second file refused shows "1 dari 2"; another account stores a file first, then the first file of this choice is refused and the notice does not say that the BA has no file, on both pages, and on Incoming also for a Hold with an older file; a resend after a lost answer is the same request. The notice shows on both pages, also when the lot left the list of Penyerahan. AC7 on both pages. `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc`, `bun run --cwd apps/web typecheck` | T9 |
| T19 | fe | FE | api-client, form | `apps/web/src/features/qc/incoming/incoming-hold-action.service.ts` (new), `apps/web/src/features/qc/incoming/use.incoming-hold-action.ts` (new), `apps/web/src/features/qc/incoming/incoming-hold-action-form.schema.ts` (new), `apps/web/src/test/qc/incoming/incoming-hold-action.service.test.ts` (new), `apps/web/src/test/qc/incoming/use.incoming-hold-action.test.tsx` (new), `apps/web/src/test/qc/incoming/incoming-hold-action-form.schema.test.ts` (new) | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FD05, FF01, FF05, FQ07, FQ08, FS10, FS12 | Logic tests fail first: the exact `apiFetch` calls (method, path, body, count) of both Hold kinds; the converter trims and sends null for an empty text; 2.000 passes and 2.001 is refused; a lost answer resends the same key, version, and texts; a 422 or 429 on a resend keeps the attempt; the four codes of `api.md` release it; a changed account sends zero further requests, before an online resend and during a queued offline resend; a confirmed first refusal unlocks the fields, and the corrected request has a new key; a new opening has a new key; a failed or paused refresh after a save sends nothing again. `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web typecheck` | T18 |
| T20 | fe | FE | ui (dialog) | `apps/web/src/features/qc/incoming/components/hold-action-dialog.tsx` (new), `apps/web/src/features/qc/incoming/components/hold-action-provider.tsx` (new), `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx` (new), `apps/web/src/test/qc/incoming/ba-upload.render.tsx` (the shared harness mounts both providers) | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-O01, DS-O04, DS-M01, DS-M04, DS-M07, DS-W01, FF05, FU04, FU10, FS12, L217 | UI tests fail first, one per row of `ui.md` → States: AC2, AC14 (2.000 saved, a pasted 2.001 is not cut and shows its message, a 422 lands at its field), "Belum ada perubahan" sends nothing, the stale state with "Tersimpan: <text>", locked and corrected read-only texts, the lost answer with "Kirim Ulang", closing it and "Lihat Isi Berita Acara", a failed refresh with "Muat Ulang". `bun run --cwd apps/web test:ui src/test/qc`, `bun run --cwd apps/web typecheck` | T19 |
| T21 | fe | FE | ui (page) | `apps/web/src/features/qc/incoming/components/lot-ba-section.tsx`, `apps/web/src/features/qc/incoming/components/lot-documents-menu.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx`, `apps/web/src/features/qc/incoming/components/decision-hold-panel.tsx`, `apps/web/src/features/qc/incoming/components/count-hold-panel.tsx`, `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx`, `apps/web/src/features/qc/incoming/components/count-lot-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx`, `apps/web/src/test/qc/incoming/incoming-lots.test.tsx`, `apps/web/src/test/qc/incoming/incoming-decision-hold.test.tsx`, `apps/web/src/test/qc/incoming/incoming-count-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-detail-decision.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing`, `file-upload` | FS01, FS12, FU04, FU08, DS-M07, L055, L217 | UI tests fail first (N8, N10): the action in both follow-ups and in "Dokumen"; AC6 (hidden with one of two files left, back after the last delete; the delete hint only on an open Hold), AC8, AC10, AC29 (menu items); the edit, read, and present BA cells of the permission matrix with the real grants. While the result of a text save is unknown: Simpan, Release, "Cek lagi", "Unggah BA", and the file delete wait in both follow-ups, also with the Enter key, and the original attempt opens again. `bun run --cwd apps/web test:ui src/test/qc`, `bun run --cwd apps/web typecheck` | T20 |
| T22 | fe | FE | ui (history) | `apps/web/src/features/qc/incoming/components/incoming-count-history.tsx`, `apps/web/src/features/qc/incoming/components/incoming-history-row.tsx`, `apps/web/src/test/qc/incoming/incoming-count-history.test.tsx` | `frontend-ui`, `frontend-testing` | FU04, FU08, FS03, L217 | UI tests fail first: AC13 ("A" and "B", the account, the time), a cleared text, two Holds in one lot, 20 rows in the order of `ui.md`, the history cells of the permission matrix, `<script>` as text (AB5 a). `bun run --cwd apps/web test:ui src/test/qc/incoming`, `bun run --cwd apps/web typecheck` | T21 |
| T23 | fe | FE | ui (BA print) | `apps/web/src/features/qc/incoming/prints/lot-document.ts`, `apps/web/src/features/qc/incoming/prints/ba-hold-print.ts`, `apps/web/src/features/qc/incoming/prints/count-report-print.ts`, `apps/web/src/features/qc/incoming/use.ba-hold-print.ts`, `apps/web/src/features/qc/penyerahan/penyerahan-hold.ts`, `apps/web/src/features/qc/penyerahan/use.penyerahan.ts`, `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/test/qc/incoming/ba-hold-print.test.ts`, `apps/web/src/test/qc/incoming/count-report-print.test.ts`, `apps/web/src/test/lib/print-report.test.ts` | `print-report`, `frontend-testing` | DS-P01, FS03, L055, L272 | Logic tests fail first for both BA kinds (N11): AC1, AC2 (print part), AC3, AC4 (both clauses), AC5, four cleared texts print as AC3, "DIBATALKAN" for a corrected Hold and a corrected receipt, `<script>` escaped (AB5 a), line breaks kept. Laporan Kuantitas and Laporan Kualitas print as before. `bun run --cwd apps/web test:logic src/test/qc src/test/lib/print-report.test.ts`, `bun run --cwd apps/web typecheck`; `visual: BA print with long texts` | T22 |
| T24 | fe | FE | ui (inspection form) | `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts` (new), `apps/web/src/features/qc/incoming/use.lot-print.ts`, `apps/web/src/features/qc/incoming/components/lot-documents-menu.tsx`, `apps/web/src/test/qc/incoming/inspection-form-print.test.ts` (new), `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx` | `print-report`, `frontend-design`, `frontend-testing` | DS-P01, FA10, FS03, L217, L230 | Logic tests fail first, on the printed words of AC15, AC16, AC18–AC28; "Lebih"; two BA numbers; the fallback of each empty field; `<script>` in a note and in a test name (AB5 b); the four BA texts absent; no "√", legend, or "REJECT"; three boxes without a role. UI tests: the menu item of AC16, AC17, AC29, and a quality check only, and the print cells of the permission matrix. Then each `ui.md` Elements row and permission matrix line is checked against the component. `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc`, `bun run --cwd apps/web typecheck`, `bun run check:parity`; `visual: Pemeriksaan Barang Datang` | T23 |
| T25 | fe | FE | self-review | `docs/reviews/2026-12-22-qc-hold-texts-fe-security.md` | `frontend-security-review` | – | Ledger row `self-review FE`; evidence file; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit | T24 |
| T26 | fe | FE | hand-off | – | none (hand-off) | – | Track PR `feature/qc-ba-template-fe` into `feature/qc-ba-template`; peer CODE review loop `APPROVED`; ARC merges it and writes the row `hand-off FE` (after the last track also the PRD row `built`); next ARC (Kujangga). FE stops | T25 |
| T27 | docs | ARC | docs | status cells of `docs/modules/qc/form-templates/` and of the pointer in `docs/modules/qc/final-decision/ui.md`, `docs/modules/README.md` (the entry), `docs/prd/README.md` (`qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (two requests), `docs/product-context.md` (the new terms) | `module-documentation` | – | `rg -n -i "planned" docs/modules/qc/form-templates docs/modules/README.md` has no open row of this change; `bun run --cwd apps/api postman:validate`; links resolve; `bun scripts/check-parity.ts --strict` | T17, T26 |
| T28 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC (records)`, next QA (Kujangga). ARC stops | T27 |
| T29 | qa | QA | black box | `docs/qa/2026-12-22-qc-hold-texts-and-inspection-form.md` → Black box | `frontend-testing`, `backend-testing` | – | Starts after the O7 baseline (full gate) is green and the CODE branch review is `APPROVED`. One row per AC1–AC29 and AB1–AB8, and a re-run of the signed BA upload on both pages; every row PASS | T28 |
| T30 | qa | QA | white box | the same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Same start condition as T29. One row per BR1–BR24 with `path:line` and its test; both evidence files PASS | T28 |
| T31 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T29, T30 |
| T32 | qa | QA | hand-off | the same file → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (reuses the baseline when only records changed; push, draft PR, CI check); end stop to the user | T31 |

Notes:
- N1 (T6): `migrate dev` refuses a non-interactive session, so the main session writes the SQL with `migrate diff` (L085). The CHECKs and
  the triggers of `data.md` are added by hand in the same file. Take a timestamp after `20261221152205_qc_special_test`.
- N2 (T7, T10): `setup.ts:39` and `qc.fixture.ts:49` truncate the frozen QC tables before the row deletes of decisions and counts.
  `qc_hold_actions` joins both lists, because its foreign keys restrict those deletes and its trigger refuses a row delete.
  `tracking.fixture.ts:75` deletes the owners of its own Incoming only. It stays; a test with text revisions calls `cleanupQcRows` first.
- N3 (T8): the function takes the lot projection and gives `inspection_form`. It uses `activeDecisions` (`decision-calculation.ts:95`),
  `lotSteps` (`final-decision-calculation.ts:23`), and `summarizeLotDecisions` (`decision-calculation.ts:131`), and copies none of them.
- N4 (T11): the history reads at most 20 rows per Hold through the unique index, then keeps 20 per lot (`data.md` → Reads). The
  precedent is `loadBatchHistory` (`incoming-read.shared.ts:120`).
- N5 (T13): `attachment.service.ts:191` `isClosedUnderLock` and `:197` `isOpenHold` hold the rules. The Hold parts, and the read of the
  active signed files, move to `qc/internal/hold-lock.shared.ts`. The attachment and the text service call them.
- N6 (T18): `use.ba-upload.ts:82` sends the larger of the kept and the loaded version. The callers are `use.ba-upload.ts:143` (Incoming)
  and `use.penyerahan.ts:116`. The hook keeps the version of the opening, and only its own answers raise it. A stale refusal closes the
  session. `decision-ba-upload-dialog.test.tsx:183` proves the old retry in the open dialog; its case becomes the new opening (L234).
- N7: outside this plan. A review on `staging` reported that `count-lot-dialog.tsx` can send an older draft on the Release of a quantity
  Hold after another account changed the lot. It is not reproduced on `main`. It gets its own bugfix.
- N8 (T21): the attempt lives in the provider of the page, above both openers. `incoming-decision-dialog.tsx:86` guards only the upload,
  and `count-lot-dialog.tsx:217` lets the form submit while only the button waits. Both get the guard in the submit itself.
- N9 (T11): `incoming-read.shared.ts:99` leaves only `SUPPLIER_BATCH_SOURCE` out of the timeline. The new source joins it.
- N10 (T21): `incoming-lots.test.tsx:227` expects three menu items for an open Hold without a file. It gets the fourth.
- N11 (T23): `print-report.ts:486` aligns the label of a line at its bottom. A long text needs its label at the top. Every other document
  keeps its print; `print-report.test.ts` proves this.

### Rule map (L007)

| Rule | Tasks |
|---|---|
| BR1, BR2, BR5–BR11 | T6, T10, T11, T13–T15 (server), T18–T22 (screen) |
| BR3, BR4 | T23 |
| BR12–BR24 | T8, T12 (server), T24 (print and menu); BR24 reports: T23 |
| AB1, AB2 | T14 |
| AB3, AB4, AB6, AB8 | T14, T15 |
| AB5 | T22, T23 (a), T24 (b) |
| AB7 | T14, T18 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` (Kujangga) | `feature/qc-ba-template` | `docs/prd/README.md` (T8, the row only), `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/setup.ts`, `packages/shared/src/qc/incoming/` | `apps/web/`, `apps/api/src/modules/`, other test paths |
| be | `BE` (Kujangga) | `feature/qc-ba-template-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/app.ts` (`OMIT_BODY` only), `apps/api/src/test/qc/`, `apps/api/src/test/middleware/request.logger.test.ts`, `apps/api/src/test/migration/qc-hold-actions.migration.test.ts`, `docs/reviews/2026-12-22-qc-hold-texts-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `docs/prd/README.md` |
| fe | `FE` (Kujangga) | `feature/qc-ba-template-fe` | `apps/web/src/features/qc/`, `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/test/qc/`, `apps/web/src/test/lib/print-report.test.ts`, `docs/reviews/2026-12-22-qc-hold-texts-fe-security.md` | `apps/api/`, `packages/`, `docs/prd/README.md` |
| docs | `ARC` (this session) | `feature/qc-ba-template`: T5 and T9 before the fork, T27 after the tracks merge | T5, T9: this plan, `docs/prd/README.md`, the plan path in `docs/modules/qc/form-templates/`. T27: status cells of `docs/modules/qc/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, the Postman collection, the ledger | `apps/*/src/`, `packages/` |
| qa | `QA` (Kujangga) | `feature/qc-ba-template`, after the records commit | `docs/qa/2026-12-22-qc-hold-texts-and-inspection-form.md`, its review records, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Start bundle: approved by the user on 2026-12-22 ("Setuju, jalan penuh"): module docs and plan at `202cc9818`
- Execution mode: 1 (Full execution; user 2026-12-22)
- Transport: orca
- Orchestrator: this session, claude:claude-opus-5-6
- Doc author: this session, claude:claude-opus-5-6
- Doc reviewer: codex:gpt-6.3-astra effort high, read-only in a detached review worktree (L274)
- Main executor (contract): claude:claude-opus-5-6 (user 2026-12-22)
- Parallel executors: `be = claude:claude-opus-5-6; fe = claude:claude-opus-5-6` (user 2026-12-22)
- Code reviewer: codex:gpt-6.3-astra effort high; fallback agy:gemini-4-neon-high (user 2026-12-22)
- Review cap: 5
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-22-qc-hold-texts-and-inspection-form.md`; black box AC1–AC29 and AB1–AB8, white box BR1–BR24
- Contract SHA: `aea05935d` (T8; the schema commit T6 `52709ebf8` is its ancestor)
- Fork SHA (track worktrees start here): `aea05935d`
- Base commit: `63743280d`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):

  | Owner | Worktree / branch | Dev database | Test database | `REDIS_DB` (test Redis 6380) | API port | Command scope |
  |---|---|---|---|---|---|---|
  | contract (ARC) | `tuskfish` / `feature/qc-ba-template` | `flamboyan_qcht_contract` | `flamboyan_qcht_contract_test` | 7 | 3161 | T6–T8, records T27 |
  | be (BE) | `tuskfish-be` / `feature/qc-ba-template-be` | `flamboyan_qcht_be` | `flamboyan_qcht_be_test` | 8 | 3171 | T10–T16 scoped tests; the O7 baseline reuses it after the track settles |
  | fe (FE) | `tuskfish-fe` / `feature/qc-ba-template-fe` | – | – | – | – | Vitest logic and UI only |

## GitHub

- Milestone: #92
- Issues: contract #1070, be #1071, fe #1072, docs #1073, qa #1074
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-6 | `5910d966d` → `7fd4a275a` | – | – | Every BR has an AC, each refusing rule has a negative AC, every Elements row names its data (README `## Ready`) |
| review-DESIGN | round 1 | codex:gpt-6.3-astra high | `7fd4a275a` → `b26035a00` | orca worker-start | REVISE at `7fd4a275a`: 4 high, 8 medium | `docs/reviews/2026-12-22-qc-hold-texts-design-r1.md` |
| review-DESIGN | round 2 | codex:gpt-6.3-astra high | `b26035a00` → `7772b4887` | orca worker-start | REVISE at `b26035a00`: 1 high, 2 medium | `docs/reviews/2026-12-22-qc-hold-texts-design-r2.md` |
| review-DESIGN | round 3 | codex:gpt-6.3-astra high | `bef35f24d` → `cf01c78d2` | orca worker-start | REVISE at `bef35f24d`: 0 high, 1 medium | `docs/reviews/2026-12-22-qc-hold-texts-plan-r1.md` |
| review-PLAN | round 1 | codex:gpt-6.3-astra high | `bef35f24d` → `cf01c78d2` | orca worker-start | REVISE at `bef35f24d`: 2 high, 10 medium | `docs/reviews/2026-12-22-qc-hold-texts-plan-r1.md` |
| review-DESIGN | round 4 | codex:gpt-6.3-astra high | `cf01c78d2` → `79376d78d` | orca worker-start | REVISE at `cf01c78d2`: 0 high, 1 medium | `docs/reviews/2026-12-22-qc-hold-texts-plan-r2.md` |
| review-PLAN | round 2 | codex:gpt-6.3-astra high | `cf01c78d2` → `79376d78d` | orca worker-start | REVISE at `cf01c78d2`: 0 high, 5 medium | `docs/reviews/2026-12-22-qc-hold-texts-plan-r2.md` |
| review-DESIGN | round 5 | codex:gpt-6.3-astra high | `79376d78d` | orca worker-start | APPROVED at `79376d78d`: 0 high, 0 medium | `docs/reviews/2026-12-22-qc-hold-texts-plan-r3.md` |
| review-PLAN | round 3 | codex:gpt-6.3-astra high | `79376d78d` | orca worker-start | APPROVED at `79376d78d`: 0 high, 0 medium | `docs/reviews/2026-12-22-qc-hold-texts-plan-r3.md` |
| self-review ARC | T4 | claude:claude-opus-5-6 | `79376d78d` | – | – | Plan checklist and plan-checks greps passed; each endpoint has a consumer; every BR, AC, and AB maps to a task |
| start bundle | T5 | claude:claude-opus-5-6 | `202cc9818` → `f2f7adb92` | – | – | User 2026-12-22: approved, mode 1; RELEASE SEBAGIAN for visual defects; ISSUE for a released count of 0 |
| launch | probe | claude:claude-opus-5-6 (Claude 2.1.355, Orca 1.4.314) | throwaway branch | orca worker-start | 0 | Pass: two commits, Postgres and Redis reachable, no file left; worktree removed |
| task | T6 | claude:claude-opus-5-6 | `f2f7adb92` → `52709ebf8` | shared gate; test:migration; parity; type checks | 0 | 2.746 shared tests; 729 migration tests, 3 skipped before this change; RED: missing module, 4 failing response cases |
| task | T7 | claude:claude-opus-5-6 | `52709ebf8` → `1376fdc60` | reset probe; typecheck | 0 | RED: `qc_hold_actions_decision_id_fkey` refused the reset; GREEN after |
| task | T8 | claude:claude-opus-5-6 | `1376fdc60` → `aea05935d` | shared gate; test:migration; parity; type checks | 0 | RED 38 of 38; GREEN 38; 18 single broken conditions each failed a test |
| hand-off ARC | T9 | claude:claude-opus-5-6 | `aea05935d` | git merge-base --is-ancestor | 0 | Contract and fork SHA recorded; next BE and FE (Kujangga). The first contract launch stopped at a `git config` prompt and was relaunched; nothing was lost |
| task | T10 | claude:claude-opus-5-6 | `b5b63d726` → `003111d32` | scoped `src/test/qc/`; api gate | 0 | Tests of the rules of the text revisions |
| task | T11 | claude:claude-opus-5-6 | `003111d32` → `d059d7948` | scoped `src/test/qc/`; api gate | 0 | Texts and history in the detail read |
| task | T12 | claude:claude-opus-5-6 | `d059d7948` → `d095b52c1` | scoped `src/test/qc/`; api gate | 0 | Inspection form in the detail read |
| task | T13 | claude:claude-opus-5-6 | `d095b52c1` → `58b354fe8` | scoped `src/test/qc/`; api gate | 0 | Refactor; the tests of the correction and the upload stay green |
| task | T14 | claude:claude-opus-5-6 | `58b354fe8` → `b50e31136` | scoped `src/test/qc/`; api gate | 0 | Service, replay, races |
| task | T15 | claude:claude-opus-5-6 | `b50e31136` → `397e83761` | scoped `src/test/qc/`; api gate | 0 | Two endpoints; 401, 403, 404, 409, 422 |
| self-review BE | T16 | claude:claude-opus-5-6 | `397e83761` → `a9f5e020b` | bun run check:security | 0 | PASS (47 changed files); 0 high, 0 medium, 2 low with disposition; `docs/reviews/2026-12-22-qc-hold-texts-be-security.md` |
| review-CODE be | round 1 | codex:gpt-6.3-astra high | `a9f5e020b` → `4a38a123b` | orca worker-start | REVISE at `a9f5e020b`: 1 high, 3 medium | `docs/reviews/2026-12-22-qc-hold-texts-code-be-r1.md` |
| review-CODE be | round 2 | codex:gpt-6.3-astra high | `4a38a123b` | orca worker-start | APPROVED at `4a38a123b`: 0 high, 0 medium | `docs/reviews/2026-12-22-qc-hold-texts-code-be-r2.md` |
| hand-off BE | T17 | claude:claude-opus-5-6 | `4a38a123b` → `4bd7f32c1` | git merge --no-ff | 0 | Track merged; next ARC records (Kujangga) |
| task | T18 | claude:claude-opus-5-6 | `b5b63d726` → `a05bcbec8` | scoped `src/test/qc`; web check | 0 | BA upload keeps the lot version of its opening |
| task | T19 | claude:claude-opus-5-6 | `a05bcbec8` → `c68e1a085` | scoped `src/test/qc`; web check | 0 | Service and command hook |
| task | T20 | claude:claude-opus-5-6 | `c68e1a085` → `10b3a749c` | scoped `src/test/qc`; web check | 0 | Dialog Isi Berita Acara |
| task | T21 | claude:claude-opus-5-6 | `10b3a749c` → `af06f8bda` | scoped `src/test/qc`; web check | 0 | Both openers |
| task | T22 | claude:claude-opus-5-6 | `af06f8bda` → `608196d28` | scoped `src/test/qc`; web check | 0 | Lot history |
| task | T23 | claude:claude-opus-5-6 | `608196d28` → `fe09de54a` | scoped `src/test/qc`; web check | 0 | BA print, parts IV and V |
| task | T24 | claude:claude-opus-5-6 | `fe09de54a` → `7619454ec` + `74347c0b7` | scoped `src/test/qc`; web check | 0 | FRM-QC-02 print |
| self-review FE | T25 | claude:claude-opus-5-6 | `74347c0b7` → `b3c233d8c` | bun run check:security | 0 | PASS; 0 high, 0 medium; `docs/reviews/2026-12-22-qc-hold-texts-fe-security.md` |
| review-CODE fe | round 1 | codex:gpt-6.3-astra high | `b3c233d8c` → `2d7369b7e` | orca worker-start | REVISE at `b3c233d8c`: 3 high, 2 medium | `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r1.md` |
| review-CODE fe | round 2 | codex:gpt-6.3-astra high | `2d7369b7e` → `11ad21a45` | orca worker-start | REVISE at `2d7369b7e`: 1 high, 5 medium | `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r2.md` |
| review-CODE fe | round 3 | codex:gpt-6.3-astra high | `11ad21a45` → `9d1c0d233` | orca worker-start | REVISE at `11ad21a45`: 0 high, 2 medium | `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r3.md` |
| review-CODE fe | round 4 | codex:gpt-6.3-astra high | `9d1c0d233` → `178b78203` | orca worker-start | REVISE at `9d1c0d233`: 0 high, 1 medium | `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r4.md` |
| review-CODE fe | round 5 | codex:gpt-6.3-astra high | `178b78203` → `724d9ca6f` | orca worker-start | REVISE at `178b78203`: 0 high, 1 medium | `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r5.md` |
| review-CODE fe | round 6 (closing, scope: fix-only) | codex:gpt-6.3-astra high | `724d9ca6f` | orca worker-start | APPROVED at `724d9ca6f`: 0 high, 0 medium | `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r6.md` |
| hand-off FE | T26 | claude:claude-opus-5-6 | `724d9ca6f` → `a5a4498d4` | git merge --no-ff | 0 | Track merged; next ARC records (Kujangga) |
| task | T27 | claude:claude-opus-5-6 | `a5a4498d4` → `8afe0b0f3` | postman:validate; lessons check | 0 | Module docs, PRD, product context, Postman, lessons L648 to L651 |
| merge main | – | claude:claude-opus-5-6 | `8afe0b0f3` → `35bb84997` | git merge origin/main | 0 | `0369fc96a` (PR #1069, PR #1075); one conflict, in `docs/lessons/README.md` |
| hand-off ARC (records) | T28 | claude:claude-opus-5-6 | `35bb84997` | – | – | Next QA (Kujangga) |
| baseline verify | – | claude:claude-opus-5-6 | `35bb84997` | backend-verify; frontend-verify; test:migration | 1 | API 11,054 pass, 1 fail; UI 5,060 pass, 1 fail. Both fails were timing failures on an overloaded machine, outside this change; each file alone passes. The full rerun is the row "final verify" |
| review-CODE branch | round 1 | codex:gpt-6.3-astra high | `35bb84997` → `e2e462d44` | orca worker-start | REVISE at `35bb84997`: 1 high, 1 medium, 5 low | `docs/reviews/2026-12-22-qc-hold-texts-code-branch-r1.md`; fixes `ef59a70a2`, `d3fa29a88`, `b7a75f240`, `bb34675ad`, `2c7eb1f7f` |
| launch | branch r2 | codex:gpt-6.3-astra high | `e2e462d44` | orca worker-start | no verdict | Codex usage limit until 2026-12-27; the roster fallback replaces it |
| launch | probe | agy:gemini-4-neon-high (AGY 1.6.2) | `e2e462d44` | orca worker-start | 0 | Pass. A review launch before this probe was stopped without a verdict, because the last pass was of AGY 1.6.1 |
| review-CODE branch | round 2 | agy:gemini-4-neon-high | `e2e462d44` | orca worker-start | APPROVED at `e2e462d44`: 0 high, 0 medium, 1 low | `docs/reviews/2026-12-22-qc-hold-texts-code-branch-r2.md`; the low finding is a Postman field |
| final verify | – | claude:claude-opus-5-6 | `e2e462d44` | backend-verify; frontend checks; test:migration; check:security | 0 | API 11,068 pass; shared 2,785 pass; logic 5,522 pass; UI 5,081 pass; build 0; security PASS (126 files). The migration tests ran twice: beside the UI tests two set-up steps timed out (exit 1); alone 743 pass, 3 skip, 0 fail |
| self-review QA | T31 | claude:claude-opus-5-6 | `7df38d89b` | – | – | QA report written: BB1–BB44, WB1–WB26, each PASS; browser check not run |
| review-CODE delta | scope: fix-only | agy:gemini-4-neon-high | `e2e462d44` → `1d0209134` | orca worker-start | APPROVED at `1d0209134` | `docs/reviews/2026-12-22-qc-hold-texts-qa-r1.md` |
| review-QA | round 1 | agy:gemini-4-neon-high | `1d0209134` | orca worker-start | REVISE at `1d0209134`: 0 high, 4 medium, 2 low, all about citations of the report | `docs/reviews/2026-12-22-qc-hold-texts-qa-r1.md` |
| review-QA | round 2 | agy:gemini-4-neon-high | `824d9c355` | orca worker-start | APPROVED at `824d9c355`: 0 open findings | `docs/reviews/2026-12-22-qc-hold-texts-qa-r2.md` |
| hand-off QA | T32 | claude:claude-opus-5-6 | `824d9c355` | – | – | QA sign-off in the report; next: the user (end stop, merge) |
| lessons | close-out | claude:claude-opus-5-6 | – | lessons.ts check | 0 | L648 to L651 from the review findings. No lesson: the load timeouts and the early review launch, because L069 and `transports.md` §4 already have the rule |
| push + PR | finish | claude:claude-opus-5-6 | `73608b99f` | git push; gh | 0 | PR #1078; user 2026-12-23: no browser check, ready for review. CI `ci-ok` success on `73608b99f`. The user approved the merge, but `main` had moved to `8037fb5a6` (PR #1077, full inspection) with conflicts in 21 files |
| merge main | integration | claude:claude-opus-5-6 | `73608b99f` → `a94297532` | orca worker-start; shared gate; api gate; `test src/test/qc/`; test:migration; web check, logic, UI of qc | 0 | Both features keep their rules. One new defect fixed (`8f3c08d29`): "Putuskan tanpa hasil" stayed active while the BA texts were unknown. The plan note N7 is [Likely] solved by full-inspection BR20 |
| review-CODE branch | round 3 (integration of main) | agy:gemini-4-neon-high | `43655bc87` | orca worker-start | APPROVED at `43655bc87`: 0 findings | `docs/reviews/2026-12-22-qc-hold-texts-code-branch-r3.md` |
| final verify | after the integration | claude:claude-opus-5-6 | `43655bc87` | backend-verify; frontend checks; test:migration; check:security | 0 | API 11,297 pass; shared 2,832 pass; migration 829 pass, 3 skip; logic 5,744 pass; UI 5,383 pass, 0 fail; build 0; security PASS (134 files) |
| self-review QA | after the integration | claude:claude-opus-5-6 | `43655bc87` | – | – | BB45 to BB49, WB27, and WB28 added; all citations moved to the lines of the new head |
| review-QA | round 3 (after the integration) | agy:gemini-4-neon-high | `fd23a9201` | orca worker-start | REVISE at `fd23a9201`: 1 medium, 1 low, both citations | `docs/reviews/2026-12-22-qc-hold-texts-qa-r3.md` |
| review-QA | round 4 | agy:gemini-4-neon-high | `e2cc270fa` | orca worker-start | APPROVED at `e2cc270fa` | `docs/reviews/2026-12-22-qc-hold-texts-qa-r4.md` |
