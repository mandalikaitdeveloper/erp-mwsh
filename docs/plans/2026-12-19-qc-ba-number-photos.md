# Plan: BA number of FRM-QC-11, Hold photos, and one request for the BA photo links

Date: 2026-12-19 · Branch: `feature/qc-receiving-final-decision` (PR 995; flow §2.0; moved from
`feature/qc-receiving-final-decision-rh` on 2026-12-19, see Handoff) · Tier: Full (a shared contract, a backend track, and a
frontend track, flow §2; first proposed as Standard, corrected in design review r1)
Modules: [qc/final-decision](../modules/qc/final-decision/README.md), [qc/lot-inspection api](../modules/qc/lot-inspection/api.md)

## Change brief

- A new BA gets the number of the QC form FRM-QC-11: `BA-QC-KUA-YY-MM-DD-NNN` for a quality Hold and `BA-QC-KTS-YY-MM-DD-NNN`
  for a quantity Hold, daily per type, dated by the stored check date. An existing BA keeps its number (README BR48, BR49, AC74).
- Each baris cacat of a quality Hold has at least one photo. The photo part shows no "opsional" text (BR50, BR51).
- A decision has at most 5 photos together, not 30 (BR53). Both photo rules run in the service after the replay lookup, so a
  resend of an older request replays (AB26).
- The BA print reads the links of every photo that it prints in one request (BR52, AC73). This closes finding 1 of
  `docs/reviews/2026-12-19-qc-print-form-templates-fe-security.md`, which the user accepted for now.
- Design delta: [README](../modules/qc/final-decision/README.md) → "Change 2026-12-19 (BA number and defect photos)" in Problem,
  Codebase findings, BR48–BR53, AC60–AC74, AB23–AB26, SOP decisions, Clarifications (with design review r1);
  [ui.md](../modules/qc/final-decision/ui.md) → Cek Kualitas change rows, Prints, Permission matrix;
  [api.md](../modules/qc/final-decision/api.md) → the planned rows and "BA number and defect photos";
  [data.md](../modules/qc/final-decision/data.md) → both `ba_number` rows; [lot-inspection api.md](../modules/qc/lot-inspection/api.md)
  → the photo limits. No migration: `ba_number` holds 30 characters.
- Reviews: `docs/reviews/2026-12-19-qc-ba-number-photos-design-plan-r1.md` and later rounds.
- Non-goals: the final meaning of XXX; new numbers for an existing BA; photos in the quantity BA; a photo rule for Release and Cek
  ulang; the other QC numbers.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed (2026-12-19); SA self-review row | ARC (Kujangga) |
| ARC | Kujangga | T4–T7, T17, T18 | `self-review ARC` row; approval record; contract SHA with the shared gate, parity, and both app type checks green; records commit | BE, FE (Kujangga); then QA (Kujangga) |
| BE | Kujangga | T8–T12 | `be` tasks in the ledger, affected API tests and the API type check green, BE security evidence file, `be` CODE review `APPROVED` | ARC (Kujangga) |
| FE | Kujangga | T13–T16 | `fe` tasks in the ledger, affected web tests and the web type check green, FE security evidence file, `fe` CODE review `APPROVED` | ARC (Kujangga) |
| QA | Kujangga | T19–T22 | Full gate on the final commit, CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit, in the QA part. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/final-decision/README.md` (BR48–BR53, AC60–AC74, AB23–AB26), `docs/modules/qc/final-decision/ui.md` (Cek Kualitas change rows, Prints, Permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop record in README `## Ready` (`070b38032`; design `6eae902b6`; review r1 fixes in the plan commit of round 2) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every AC has a screen or `-`, every new Elements row names its data | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Ledger row `hand-off SA`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the plan commit that the DESIGN+PLAN review approves: plan checklist, every endpoint has a consumer, plan-checks greps (N7) | T3 |
| T5 | docs | ARC | docs (approval) | this plan (`Execution Context`: mode and approval), `docs/prd/README.md` (the row: `planned`, `Next: ARC`) | `feature-plan` | – | After the DESIGN+PLAN review `APPROVED` and the start bundle. One commit `docs(plan): qc BA number and photos approved` | T4 |
| T6 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/incoming-decision.schema.ts`, `packages/shared/src/qc/incoming/incoming-decision.schema.test.ts` | `backend-endpoint`, `print-report`, `file-upload` | H01, H06, H07, S06, S10 | The new shared tests fail first (N2): the photo rule function refuses a `HOLD` line without a photo at `defects.<i>.photos` with "Foto wajib untuk Hold" and the code `QC_HOLD_PHOTO_REQUIRED` (AC65), passes `RECHECK` and `RELEASED` lines without a photo (AC66), refuses 6 photos of one decision, also 6 earlier photo slugs and a mix, with `QC_DEFECT_PHOTO_LIMIT` (AC71); the parse schema still accepts `file_position` 6 to 30 (AB26); the param and response schemas of the photo links parse. Then `bun run --cwd packages/shared gate`, `bun run check:parity`, and `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T7 | contract | ARC | hand-off | this plan (`Execution Context`: Contract SHA) | none (hand-off) | – | T6 green, parity included. One metadata commit `docs(plan): record the contract SHA`; ledger row `hand-off ARC`, next BE and FE (Kujangga) | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/qc/internal/qc.shared.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts` (the BAH call), `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts` (the BAK call), `apps/api/src/test/qc/incoming/incoming.ba-number.test.ts` (new), the tests that assert a `BAH-` or `BAK-` number (N1) | `backend-database`, `backend-testing` | D12, D14, T01, T07, L148 | `incoming.ba-number.test.ts` fails first: AC60, AC61 (a quantity Hold), AC62 (next WIB day with a fixed clock), AC63 (1000 after 999), AC64 (an existing `BAH-202612-00001` stays and the next is `BA-QC-KUA-…-001`), AC74 (the number date equals `occurred_on` when the clock passes midnight between the date and the number), AB25 (two Holds of one type on two independent POs in parallel both succeed with consecutive numbers, N1). Then `bun run --cwd apps/api test src/test/qc/incoming` and `bun run --cwd apps/api typecheck` (L319) | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-photos.shared.ts`, `apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts`, `apps/api/src/test/qc/incoming/incoming.decision.routes.test.ts`, the tests that the run shows saving a `HOLD` line without a photo (N3) | `backend-endpoint`, `backend-testing`, `file-upload` | S06, S10, S11, S19, T01, T08, T11, L121 | New cases fail first: AC65 and AB23 through the route and through the service (422 `QC_HOLD_PHOTO_REQUIRED` at `decision_items.0.defects.1.photos`, no decision, no BA number), AC66 (Cek ulang and Release below Re without photos are saved), AC67 (a corrected Hold with only an earlier photo is saved), AC71 (6 new files, 6 earlier slugs, and a mix over several lines give 422 `QC_DEFECT_PHOTO_LIMIT` at `decision_items.0.defects`; 6 photos in one line give 422 `VALIDATION_ERROR` at that line; nothing saved), AC72 (6 lines with one photo each), AB26 through the route and through the service (a stored replay of a Hold without a photo, and of a check with 6 photos over several lines, answers the first result, not 422; a resend that waits on the lot lock of the running first request replays). Then `bun run --cwd apps/api test src/test/qc` and `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.controller.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.route.ts`, `apps/api/src/modules/application/qc/incoming/incoming.schema.ts`, `apps/api/src/test/qc/incoming/incoming.decision-photos.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing`, `print-report` | S01, S05, H01, H05, H06, D09, T02, T09, T10 | `incoming.decision-photos.routes.test.ts` fails first: AC69 API (3 photos in line and photo order, each link with `expires_at`; the response parses with the shared schema; a decision without photos gives an empty list), AC73 API (the first decision of a held rest gives its photos), AC70 and AB24 (401 without a token, 403 without `qc:incoming:read`, 403 without the PO category `read` key, 404 for a decision of another Incoming, 404 for an unknown slug), an older decision with 30 photos gives 30 links. The service reads with a fixed number of queries (N4); the BE security evidence records the D09 review, the `EXPLAIN ANALYZE` of the photo query, and `T09 helper missing` (`backend-dev-flow/references/rules/testing.md`). Then `bun run --cwd apps/api test src/test/qc/incoming` and `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | self-review | `docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md` | `backend-security-review` | – | Ledger row `self-review BE`: evidence file written, `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | `be` CODE review loop `APPROVED`; ledger row `hand-off BE`, next ARC (Kujangga). BE stops | T11 |
| T13 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming-decision.service.ts`, `apps/web/src/features/qc/incoming/incoming.queries.ts`, `apps/web/src/features/qc/incoming/use.ba-hold-print.ts`, `apps/web/src/features/qc/incoming/prints/ba-hold-print.ts`, `apps/web/src/test/qc/incoming/incoming-decision.service.test.ts`, `apps/web/src/test/qc/incoming/use.ba-hold-print.test.tsx`, `apps/web/src/test/qc/incoming/ba-hold-print.test.ts`, `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx`, `apps/web/src/test/qc/incoming/incoming-decision-hold.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-ready.test.tsx` | `frontend-api-client`, `frontend-testing`, `print-report` | FA02, FD05, FD06, FQ07, FS03, FS06 | `use.ba-hold-print.test.tsx` fails first (N5): AC69 FE (a Hold with 3 photos makes exactly one service call with the Incoming and decision slugs; the whole `apiFetchMock.mock.calls` list is asserted with path and `isCurrent`; the HTML has 3 `<img>` in "III. Dokumentasi"), AC73 FE (a held rest asks its first decision), no call without photos, and the print stops on a failed call, a missing or duplicate slug, a URL that is not `http(s)`, or a session change. AC64 FE: a Hold with `BAH-202612-00001` prints that number. An older Hold with 6 photos makes one call and prints all 6 in order. Then `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc`, and `bun run --cwd apps/web typecheck` | T7, T10 |
| T14 | fe | FE | form | `apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts`, `apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx`, `apps/web/src/features/qc/incoming/use.incoming-decide.ts`, `apps/web/src/test/qc/incoming/` (the decision form and defect line tests, N6) | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing`, `file-upload` | FF05, FS12, FU01, FU08, FU10, DS-M01, DS-W01 | New UI cases fail first: AC65 FE (Hold with a line without a photo shows "Foto wajib untuk Hold" at that line and sends nothing; with Cek ulang it sends), AC68 (no "opsional" text in the photo part), AC71 FE (at 5 photos every "Tambah Foto" is off and "Paling banyak 5 foto per keputusan" shows; a multi-file pick, two lines that copy at once, and a remove during a copy stay at 5; an older draft with 6 photos shows the hint and does not send). AB26 FE: after a lost answer the resend keeps the key and payload; `QC_HOLD_PHOTO_REQUIRED` and `QC_DEFECT_PHOTO_LIMIT` after the replay unlock the form as sure refusals (`use.incoming-decide.ts` post-replay codes); a structural `QC_DEFECT_PHOTO_INVALID` and a 409 `IDEMPOTENCY_CONFLICT` keep their present handling. A page loaded before the change treats the new codes as a sure failure on a first send and as uncertain on a resend until a reload (README SOP "Old pages during the change"); the generic resend paths keep their tests in `use.command-outcome.test.tsx`. Each `ui.md` change row of Cek Kualitas and each new permission matrix line is checked against the component (L230). Then `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc`, and `bun run --cwd apps/web typecheck`; `visual: Cek Kualitas` in the change report | T13 |
| T15 | fe | FE | self-review | `docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md` | `frontend-security-review` | – | Ledger row `self-review FE`: evidence file written, `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit | T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | `fe` CODE review loop `APPROVED`; ledger row `hand-off FE`, next ARC (Kujangga). FE stops | T15 |
| T17 | docs | ARC | docs | `docs/modules/qc/final-decision/` (the planned items of this change to `implemented`; the deploy decision in the SOP row "Deploy of the change"), `docs/modules/qc/lot-inspection/api.md`, `docs/prd/README.md` (the row: `qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (the photo links endpoint) | `module-documentation` | – | `rg -n -e "planned \(docs/plans/2026-12-19-qc-ba-number-photos" -e "planned \(\[plan\]\(../../../plans/2026-12-19-qc-ba-number-photos" docs/modules/qc` has no hit; `bun run --cwd apps/api postman:validate` passes | T12, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC (records)`, next QA (Kujangga). ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-12-19-qc-ba-number-photos.md` → Black box | `frontend-testing`, `backend-testing` | – | After the full gate and the CODE branch review `APPROVED`. One row per AC60–AC74 and AB23–AB26, plus the re-run rows of N8; every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-12-19-qc-ba-number-photos.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR48–BR53 and the replaced rules of N8, with the code path and its test; every row PASS | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-12-19-qc-ba-number-photos.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; its report repeats the deploy decision (N3); end stop to the user (finish: stop before push) | T21 |

### AC map (L007, L217, L268)

| AC or AB | Tasks and tests |
|---|---|
| AC60, AC61, AC62, AC63, AC74, AB25 | T8 API (`incoming.ba-number.test.ts`) |
| AC64 | T8 API (old number stays), T13 FE logic (the print shows it) |
| AC65 | T6 shared, T9 API (route and service), T14 FE UI |
| AC66 | T6 shared, T9 API |
| AC67 | T9 API |
| AC68 | T14 FE UI |
| AC69 | T10 API, T13 FE logic (exact call list) |
| AC70, AB24 | T10 API |
| AC71 | T6 shared, T9 API, T14 FE UI |
| AC72, AB23 | T9 API |
| AB26 | T6 shared (the parse keeps 30), T9 API (route and service), T14 FE (post-replay codes) |
| AC73 | T10 API, T13 FE logic |

### Notes

- **N1 (T8).** Today `nextQcNumbers` reads the clock and builds `${prefix}-${YYYYMM}-` with 5 digits under an advisory lock on
  that head (`apps/api/src/modules/application/qc/internal/qc.shared.ts:146`, `:151`). T8 gives the keys `BAH` and `BAK` the heads
  `BA-QC-KUA-YY-MM-DD-` and `BA-QC-KTS-YY-MM-DD-` with 3 digits, dated by a business date that the caller passes. The decision
  service passes the date that it stores (`incoming.decision.service.ts:212`); the count posting passes `occurredOn` of its context
  (`incoming.count.service.ts:66`, `incoming-count-posting.shared.ts:267`). The other keys keep their form. The highest-number
  query already sorts by length, so 1000 follows 999. AC62 and AC74 fix the clock with `setSystemTime` of `bun:test`. AB25 uses
  two POs, Incomings, and lots, so the module locks do not serialize the two saves before the number lock. Grep `BAH-` and `BAK-` in
  `apps/api/src/test` before the edit; today the hits are `incoming.decision-hold.test.ts`, `incoming.count-outcome.test.ts`,
  `incoming.decision-place.fixture.ts`, and two migration tests that insert their own values (those stay).
- **N2 (T6).** Today `validateQCDecisionItem` (`packages/shared/src/qc/incoming/incoming-decision.schema.ts:89`) has no photo
  rule, and `QC_DECISION_MAX_PHOTOS` is 30 (`:27`); the parse schema limits `file_position` with it (`:35`). T6 keeps 30 as the
  structural file limit of the parse schema under its own name, sets the business cap to 5, and adds one pure function for the
  Hold photo and the cap. It does not add the rule to the parse schema, so an older request still parses and replays (AB26). T6
  adds `ParamQCDecisionPhotosSchema` (Incoming slug and decision slug) and `ResponseQCDecisionPhotoLinksSchema` (`photos[]` with
  `slug`, `url`, `expires_at`) beside the one-photo schemas (`:124`). The response is additive (H06).
- **N3 (T9).** Today `recordDecisions` runs `checkDecisionPhotos` (`incoming.decision.service.ts:153`) before the replay lookup
  (`:166`), and `lockDecidableLot` reads the replay again under the locks (`incoming-lock.shared.ts:78`). T9 runs the new
  function in `checkLot` after `lockDecidableLot` returns a lot, so an identical request that holds the locks finishes first and
  the resend replays (AB26, R3-F1). An old-version request that still stores its photos when the resend takes the locks is not
  ordered by the locks; a restart does not drain it (README SOP "Deploy of the change"). T17 records the deploy decision of the
  start bundle in that SOP row; T22 repeats it in the `branch-finish` report. A refusal there throws inside the transaction; the existing catch deletes the stored photos.
  The new refusals have their own codes, `QC_HOLD_PHOTO_REQUIRED` and `QC_DEFECT_PHOTO_LIMIT`. The structural checks before the
  lookup keep `QC_DEFECT_PHOTO_INVALID` and the limit of 30: `checkDecisionPhotos` compares with the structural constant, not the
  cap of 5 (`incoming-decision-photos.shared.ts:43`). `defectItem` of `incoming.decision-body.fixture.ts:19` already gives each
  line the photo at position 1, so most `HOLD` tests need no change. Fix only the files that the run shows failing (lines with
  `positions: []` on a `HOLD`). A held rest saved without lines through the service (`incoming.decision-hold.test.ts:154`) has no
  line to check and stays.
- **N4 (T10).** Today `defectPhotoLink` reads the Incoming and one photo per call (`incoming.decision.service.ts:118`). T10 adds a
  service that checks the Incoming and the PO category once, reads the photos of the decision in one query (decision scoped to
  the Incoming), and signs each link with `presignedFileLink` locally (`apps/api/src/lib/file-link.ts:8`). Record the `EXPLAIN ANALYZE` of that query and `T09 helper missing` in the BE security evidence.
- **N5 (T13).** Today `useBaHoldRender` calls the one-photo query per slug (`use.ba-hold-print.ts:18`). T13 adds one query in
  `incomingQueries` with the identity checks and `gcTime: 0` of the one-photo query (`incoming.queries.ts:59`) and `isSafeFileUrl`
  per link (`incoming-decision.service.ts:55`). The decision slug is the decision whose lines the BA shows: the Hold, or its
  first decision for a held rest (`ba-hold-print.ts:14`). The hook checks that every printed slug has one link before it renders.
  Its signature stays, so its callers stay: `hold-ba-button.tsx`, `lot-documents-menu.tsx`, `incoming-decision-dialog.tsx`, and
  `penyerahan/use.penyerahan.ts`. Their tests move the mock from `defectPhotoLink` to the new service function.
- **N6 (T14).** Today the form checks the total photos at `incoming-decision-form.schema.ts:75` with "Maksimal … foto per
  pemeriksaan", and `decision-defect-lines.tsx:86` copies each picked file asynchronously per line. T14 runs the shared function
  for the Hold check, shows "Paling banyak 5 foto per keputusan" below the lines, and checks the count of all lines again just
  before it adds a copied file. UI tests that save a Hold through the form need a photo: fix each file that the run shows failing.
- **N7 (T4).** Plan-checks run on 2026-12-19: L148 and L287 (the photo cap): only `incoming-decision.schema.test.ts` asserts the
  constant, and no API or web test sends more than 5 photos to one decision; L121 (a required photo on `HOLD`): see N3 and N6;
  L167: the BA number has two writers (N1); L228: the track rows share no file.
- **N8 (T19, T20).** The QA report covers this change. AC1–AC59 and BR1–BR47 keep the evidence of
  `docs/qa/2026-12-19-qc-supplier-batch.md` at `ccfb0a603` (an ancestor of this plan), except the re-run rows below; its header names
  the branch without `-rh`, the same work. WB10 (BR10, "photo optional") of that report is re-run and mapped to BR50, BR53, AC65,
  AC66, and AC71. This report runs again: AC8 (photo optional only for Cek ulang and Release) and the BA number and BA print rows of
  lot-inspection BR51. The Fast print change has no QA report. The full gate re-runs every suite.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus-5.5 (ARC, Kujangga) | `feature/qc-receiving-final-decision` (PR 995) | `packages/shared/src/qc/incoming/` | `apps/` |
| be | claude:opus-5.5 (BE, Kujangga) | same, after the contract SHA | `apps/api/src/modules/application/qc/`, `apps/api/src/test/qc/`, `docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md` | `apps/web/`, `packages/` |
| fe | claude:opus-5.5 (FE, Kujangga) | same, after T10 | `apps/web/src/features/qc/`, `apps/web/src/test/qc/`, `docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md`; for the fix of CODE fe r1 F4 also `apps/web/src/lib/utils/print-report.ts` (the shared document renderer; fe is its one writer in this plan, flow §6.3) and `apps/web/src/test/lib/print-report-photo-load.test.ts` (added 2026-12-19, CODE fe r2 F10) | `apps/api/`, `packages/` |
| docs | claude:opus-5.5 (ARC, Kujangga) | same, after T16 | `docs/modules/qc/`, `docs/prd/README.md`, Postman collection | `apps/*/src/`, `packages/` |
| qa | claude:opus-5.5 (QA, Kujangga) | same, after T18 | `docs/qa/2026-12-19-qc-ba-number-photos.md`, its review records in `docs/reviews/` | `apps/`, `packages/`, `docs/modules/` |

Document writes by phase: SA writes the README requirement parts and the `ui.md` requirements (T1). ARC writes this plan, its
metadata (T5, T7), and the review records of DESIGN and PLAN. Each position adds its own ledger rows. `docs/prd/README.md` has one
writer at a time: the position whose task names it. Inline run: one session holds every position and runs the tracks one after
the other in this worktree. Another agent session also commits on this branch; each commit stages only its own hunks (L603).

## Execution Context

- Start bundle: approved by the user on 2026-12-19 ("Ya, setujui"), design delta and plan at `d0d9eaf8d`
- Execution mode: 1 (Full execution; user 2026-12-19)
- Deploy decision: the user accepts the residual risk of README SOP "Deploy of the change" ("Terima risikonya", 2026-12-19); no drain step
- Transport: inline
- Orchestrator: none
- Doc author: claude:opus-5.5 (this session)
- Doc reviewer: codex:gpt-6.3-astra effort high (user 2026-12-19, round 1). Full tier: one combined DESIGN+PLAN loop, because the
  design delta and the plan were written together before the first review
- Main executor (contract, be, fe): claude:opus-5.5, this session (user 2026-12-19: "Inline, review Codex")
- Code reviewer: codex:gpt-6.3-astra effort high (user 2026-12-19, round 1): one CODE loop per track (`be` after T11, `fe` after
  T15), then the CODE branch review
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-19-qc-ba-number-photos.md`; scope from README `## Acceptance criteria`: black box AC60–AC74 and
  AB23–AB26, white box BR48–BR53, plus the re-run rows of N8
- Browser check (FQ06): not asked yet; the BA print layout is checked on paper by the user
- Contract SHA: `00804fc2f`
- Base commit: `3a20e5205` (merge base with `origin/main`); execution starts at `7acedfa97`
- Environment per track: this worktree; API tests on `flamboyan_ridgehead_test`, test Redis port 6380 `REDIS_DB` 9 (shared with the other session on this branch: check for a running suite before each API run, L031); web tests need no database

## Handoff 2026-12-19 (session change)

The builder session stopped here; the next session continues on another device. Run `bun run team:whoami` first (Kujangga holds
SA, ARC, BE, FE, QA). Code reviewer: codex `gpt-6.3-astra`, effort high, cap 5, read-only
(`codex exec -s read-only -m gpt-6.3-astra -c model_reasoning_effort=high -o <reply> - < <prompt>`). The user asked for a push of
this branch; push again only on the user's go-ahead.

Branch: on 2026-12-19 the user chose one PR. `feature/qc-receiving-final-decision` (PR 995) was fast-forwarded from `6e0dad8d6`
to `d033fa95d`, the tip of `feature/qc-receiving-final-decision-rh`. Continue on the PR 995 branch. Do not commit to `-rh`.

State: be track closed (CODE be r5 APPROVED, T12 hand-off BE). fe track closed on `737161535` (CODE fe r4 APPROVED without
findings, T16 hand-off FE). ARC closed: T17 in `e4983e7fc`, T18 hand-off ARC (records). CODE branch r1 on `8c197f7d3`
(two Orca workers: be and docs, fe) answered REVISE (11 findings), all fixed in `bbf887ec8` (ledger row `CODE branch r1 fixes`).
CODE branch r2 on `49bebf7ac` answered REVISE (R2-01 high, 2 low), all fixed in `2caf7e5c8` (ledger row `CODE branch r2 fixes`);
CODE branch r3 on the delta since `49bebf7ac` is next. The review worktrees `review-qc-ba-photos-branch-s1` and `-s2` stay for the
next rounds. This worktree has its own API env (`flamboyan_lanjutin_qc`, `_test`; Redis 6379 index 9 and 10). fe history: security PASS; the 8 findings of CODE fe r1 are fixed in
`95604af64` (ledger row `CODE fe r1 fixes`). CODE fe r2 (Orca worker) answered REVISE with 4 findings, all fixed in `d5db80300`
(ledger row `CODE fe r2 fixes`). CODE fe r3 on `c647c34b4` answered APPROVED with 2 low findings (F11, F12), both fixed in
`1a92a04f3` (ledger row `CODE fe r3 fixes`); CODE fe r4 on the delta `c647c34b4..737161535` answered APPROVED. The review
worktree `review-qc-ba-photos-fe` is removed. The Postman item of the photo links endpoint is committed
(`postman:validate` passed).

Next, in order:

1. Done (`95604af64`). Fix CODE fe r1 test-first. The finding list and the planned fix per finding:
   `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md` → Dispositions. Checks: `bun run --cwd apps/web test:logic src/test/qc`,
   `test:ui src/test/qc`, `test src/test/lib/print-report.test.ts`, `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web check`,
   `bun .agents/skills/frontend-verify/scripts/verify-greps.ts`. Update the FE security file (F8), commit, add a ledger row.
2. Done (`737161535`). CODE fe r2 (REVISE), r3 (APPROVED, 2 low, fixed), and r4 (APPROVED, no findings); ledger row T16
   `hand-off FE`. The prompt of a later CODE round: the fe r4 record (→ Prompt). In an Orca session, start the reviewer as an Orca
   worker in a separate detached review worktree (L274), not with a plain `codex exec`.
3. Done (`e4983e7fc`). T17 (ARC): in `docs/modules/qc/final-decision/*.md` and `docs/modules/qc/lot-inspection/api.md`, replace each
   `planned (docs/plans/2026-12-19-qc-ba-number-photos.md)`, `(planned, docs/plans/...)`, `planned ([plan](../../../plans/2026-12-19-qc-ba-number-photos.md))`,
   and the two `ui.md` permission rows `..., planned |` with `implemented`. Set the PRD row (`docs/prd/README.md`, the
   "QC final decision (S4)" row) from `contract-locked` / `BE, FE` to `qa` / `QA`. Write the deploy decision in the README SOP row
   "Deploy of the change" (user: "Terima risikonya", no drain step). In `ui.md` → Prints, row "BA (quality Hold)", add the F4
   behavior of CODE fe r1: a photo that does not load stops the print, and the print tab shows "Foto tidak termuat. Tutup halaman
   ini, lalu cetak lagi." without the print button. Verification of T17, then T18.
4. Whole-branch CODE review after `bun scripts/check-parity.ts --strict`, on `git diff 7acedfa97..HEAD`.
5. QA T19–T22: `docs/qa/2026-12-19-qc-ba-number-photos.md`, the full gate (`AGENTS.md` → Definition of done, both sides),
   `branch-finish`. Report to the user in Indonesian.

Environment of the old device (set your own on the new one): test DB `flamboyan_ridgehead_test`, test Redis port 6380 db 9.
Stage explicit paths only. Deferred: CODE be r1 F7 (README SOP follow-up row).

## Ledger

| Task | Skill | Input | Output or evidence | Verification result |
|---|---|---|---|---|
| T1 | `feature-discovery`, `feature-design`, `module-documentation` | user answers of 2026-12-19 (rounds 1–3, Ready) | `070b38032` discovery, `6eae902b6` design delta | Ready stop "Ya, Ready" |
| T2 self-review SA | `feature-discovery` | README BR48–BR53, AC60–AC72, AB23–AB25; ui.md change rows | every BR has an AC; every AC names a screen or `-`; each new Elements row names its data and endpoint; every permission matrix cell filled | PASS |
| T3 hand-off SA | none (hand-off) | – | next ARC (Kujangga), same session | – |
| DESIGN+PLAN review r1–r5 | `.agents/prompt-review.md` | `c8ec1ca21`, `cb35b40c8`, `d2f3d8d41`, `a4f72cb97`, `3e1f8ca2a` | `docs/reviews/2026-12-19-qc-ba-number-photos-design-plan-r1.md` to `-r5.md`; 36 findings, all accepted or answered; fixes up to `a1b4b74e3` | cap 5 reached; R5-F1 and R5-F2 fixes unreviewed, shown to the user at the start bundle |
| T4 self-review ARC | `feature-plan` | plan at `a1b4b74e3` | checklist: every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; Per position complete; QA scope copied; no shared path between tracks; every AC60–AC74 and AB23–AB26 mapped (AC map); the new endpoint has a consumer (BA print); plan-checks N7 | PASS |
| T5 approval | `feature-plan` | start bundle answers 2026-12-19 | approval, mode 1, deploy decision recorded; PRD row `planned`, `Next: ARC` | – |
| T6 | `backend-endpoint`, `print-report`, `file-upload` | N2 | `00804fc2f`: `QC_DECISION_PHOTO_LIMIT`, `qcDecisionPhotoRuleIssues`, `ParamQCDecisionPhotosSchema`, `ResponseQCDecisionPhotoLinksSchema`; parse keeps 30 | RED: export missing; GREEN: shared test 20 pass; shared gate 2651 pass, 0 fail; `check:parity` 0 warn; turbo typecheck api + web 3/3 successful. No lesson |
| T7 hand-off ARC | none (hand-off) | – | Contract SHA `00804fc2f`; next BE and FE (Kujangga), same session | – |
| T8 | `backend-database`, `backend-testing` | N1 | `ec87d2131`: `nextBaNumber` (`BA-QC-KUA/KTS-YY-MM-DD-NNN`, date from the caller, advisory lock per head), BAH and BAK callers pass `occurredOn.value`; 2 BAH/BAK format asserts updated | RED: `nextBaNumber` export missing; GREEN: `incoming.ba-number.test.ts` 8 pass (AC60–AC64, AC74, AB25); `test src/test/qc/incoming` 583 pass, 0 fail; api typecheck green. AB25 first failed on a second `publishNamedVersion` in the test fixture (one-off fixture slip, no lesson) |
| T9 | `backend-endpoint`, `backend-testing`, `file-upload` | N3 | `702866fdd`: `assertDecisionPhotoRules` (shared `qcDecisionPhotoRuleIssues`, paths under `decision_items.0`) in `checkLot` after `lockDecidableLot`; `checkDecisionPhotos` keeps 30 | RED: 5 new cases failed (no refusal); GREEN: `incoming.decision-defects.test.ts` 36 pass (AC65, AB23, AC66, AC67, AC71, AC72, AB26 service + route + lock wait); `test src/test/qc` 1338 pass, 0 fail; `po.reject-followup.test.ts` 29 pass; api typecheck green. No existing test saved a Hold line without a photo. No lesson |
| T10 | `backend-endpoint`, `backend-auth`, `backend-testing`, `print-report` | N4 | `8a3739f18`: `decisionPhotoLinks` (Incoming + category once, one photo query, count only when empty, local presign), `decisionPhotosHandler`, route `GET /:slug/decisions/:decisionSlug/defect-photos` with `requirePerm(qc:incoming:read)`; `incoming.schema.ts` not touched (the route imports the shared param schema, as its sibling) | RED: 5 cases 404; GREEN: `incoming.decision-photos.routes.test.ts` 5 pass (AC69, AC70, AC73, AB24, 30 links); `test src/test/qc/incoming` 598 pass, 0 fail; api gate exit 0 (conventions 0 error, arch 74 pass, tsc). No lesson |
| T11 security + self-review BE | `backend-security-review` | – | `docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md`: BE-SEC-01 (low, NUL path slug answered 500) fixed test first in the shared param schema; EXPLAIN ANALYZE 0.187 ms, index scans; `T09 helper missing` recorded | RED route 4 pass 1 fail (500); GREEN 5 pass; shared gate 2651 pass; `check:parity` 0 warn; api gate exit 0. No lesson (one-off; the sibling schema already had the guard) |
| T13 | `frontend-api-client`, `frontend-testing`, `print-report` | N5 | `decisionPhotoLinks` service (isSafeFileUrl on each link), `incomingQueries.decisionPhotos` (scoped key, gcTime 0), `baHoldPhotoDecisionSlug` (Hold, or the first decision of a held rest), `useBaHoldRender` one read and a slug match before the render; the three caller tests mock the new function | RED: 8 cases failed (no `decisionPhotoLinks`); GREEN: hook + service 18 pass (AC69, AC73, AC64, 6 photos, failed call, unsafe link, missing and duplicate slug, session change); `test:logic src/test/qc` 767 pass; `test:ui src/test/qc` 1003 pass after the 3 caller mocks; web typecheck green. No lesson |
| CODE be r1 | `backend-code-review` (codex `gpt-6.3-astra` high) | – | `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r1.md`: REVISE, 10 findings; F1–F6, F8–F10 accepted and fixed test first (break-runs for F2, F3, F4, F8); F7 rejected as pre-existing, follow-up row in the README SOP table | shared gate 2651 pass; parity 0 warn; api gate exit 0; `test src/test/qc` + `po.reject-followup` 1377 pass, 0 fail; turbo typecheck api + web 3 successful. Lessons L579 (review), L580 (execution) |
| T14 | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing`, `file-upload` | RED: schema 3 fail (AC65, AC71 ×2); hook 2 fail (AB26 post-replay codes); UI 4 fail (AC71 pick of 6, two lines at once, corrected check with 6 photos; per-line cap text) | Form runs `qcDecisionPhotoRuleIssues`: Hold line error at `defects.N.photos`, cap at `defects`; lines show the cap hint at 5 and an alert above 5, every Tambah Foto off at 5, count checked again after each copy; `QC_HOLD_PHOTO_REQUIRED`, `QC_DEFECT_PHOTO_LIMIT` are post-replay codes. Break-run: without the recount after the copy, "two lines that copy at once" fails. Two Hold UI tests got a photo (N6). ui.md rows Photo of a baris issue, Tambah Foto, and matrix lines 265-266 checked against the components (L230) | `test:logic src/test/qc` 774 pass; `test:ui src/test/qc` 1010 pass; web `check` exit 0 (3 warn in files T14 did not touch); typecheck green; verify-greps no hit. Visual: browser not requested; the rendered texts and states are asserted in the UI tests. No lesson |
| CODE be r2 | `backend-code-review` (codex `gpt-6.3-astra` high) | – | `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r2.md`: REVISE, F11 medium (AB26 fixture kept the stored answer of the compliant save), F12 and F13 low; all accepted and fixed (break-run for F11) | `test src/test/qc/incoming` 603 pass, 0 fail; api gate exit 0. No lesson (F11 extends L579) |
| CODE be r3 | `backend-code-review` (codex `gpt-6.3-astra` high) | – | `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r3.md`: REVISE, F11 medium (one shared replay answer), F14 low (fixture metadata); both accepted and fixed | `test src/test/qc/incoming` 603 pass, 0 fail; api gate exit 0; break-run fails as expected. No lesson (L579 covers it) |
| T15 / self-review FE | `frontend-security-review` | – | `docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md`: 2 entry points (BA print links, Cek Kualitas photo rules), findings none, Status PASS | `bun run check:security -- --base 3a20e5205 --head HEAD`: `security-quality: PASS (624 changed files, 2 security scope(s))` |
| CODE be r4 | `backend-code-review` (codex `gpt-6.3-astra` high) | – | `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r4.md`: REVISE, F15 medium (photo count after the lock-wait replay), F16 low (actor of the seeded Hold event); both accepted and fixed | `test src/test/qc/incoming` 603 pass, 0 fail; api gate exit 0. No lesson |
| CODE be r5 | `backend-code-review` (codex `gpt-6.3-astra` high) | – | `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r5.md`: APPROVED, no finding; F7 stays deferred | – |
| T12 / hand-off BE | none (hand-off) | – | be track closed on `1de6ac25f`: security PASS, CODE be r5 APPROVED. Next: ARC (Kujangga) after the fe track | – |
| CODE fe r1 | `frontend-code-review` (codex `gpt-6.3-astra` high) | – | `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md`: REVISE, F1 F2 F4 medium, F3 F5 F6 F7 F8 low; all accepted, fixes open (session handoff 2026-12-19) | Branch pushed on `1de6ac25f` at the user's request. No lesson yet |
| handoff | none (hand-off) | – | Session handoff to another device: plan → Handoff 2026-12-19 | – |
| branch move | none | – | User 2026-12-19 ("gabungin ke pr 995"): PR 995 branch fast-forwarded from `6e0dad8d6` to `d033fa95d`; plan Branch and Ownership name it; PR 995 body updated | `git merge-base --is-ancestor`: fast-forward OK; push `6e0dad8d6..d033fa95d` |
| CODE fe r1 fixes | `frontend-api-client`, `frontend-forms`, `frontend-ui`, `frontend-testing`, `print-report`, `frontend-security-review` | `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md` → Dispositions | `95604af64`: F1 `retry: false` at the BA photo read; F2 the save focus goes to the line message of a disabled Tambah Foto; F3 "Foto wajib untuk Hold" before the file problem; F4 a document with photos prints only when every photo loaded (note "Foto tidak termuat. Tutup halaman ini, lalu cetak lagi."); F5–F7 stronger tests; F8 FE security file (section "CODE fe r1 fixes") | RED: F1 printed after a retry, F2 focus off the message, F3 required message hidden, F4 `print()` with a photo of width 0; GREEN. Break-runs: F5 (SORTING photo printed) and F6 (stale copy brings `f1.jpg` back) fail as expected. `check` exit 0 (0 error, 3 warn in files this change did not touch); `test:logic src/test/qc src/test/lib src/test/warehouse` 1195 pass; `test:ui src/test/qc src/test/warehouse` 1331 pass (`--maxWorkers=2`, load 4.7); verify-greps no hit; `check:security` PASS (629 changed files, 2 security scope(s)). Lesson L581 (execution: the print script test harness) |
| CODE fe r2 fixes | `frontend-code-review` (codex `gpt-6.3-astra` high, Orca worker `ctx_93c0106e7c1f`); fixes: `frontend-testing`, `print-report`, `frontend-security-review` | `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r2.md` (reviewed `0a916fd5c`) | REVISE: F4 medium, F7 F9 F10 low; F1 F2 F3 F5 F6 F8 of r1 confirmed fixed. All 4 accepted and fixed in `d5db80300`: F4 the print gate holds from the first HTML (button off, waiting note in a manual print); F7 JPEG bytes in the AB26 fixture files; F9 the exact focus target; F10 the fe Ownership row | RED: F4 (2 tests). Break-runs fail as expected: F4 with the r1 renderer, F7 with one-character files, F9 with the old focus query. `check` exit 0 (0 error, 3 warn in untouched files); `test:logic src/test/qc src/test/lib src/test/warehouse` 1196 pass; `test:ui src/test/qc src/test/warehouse` 1331 pass (`--maxWorkers=2`, load 7–10); verify-greps no hit; `check:security` PASS (634 changed files, 2 security scope(s)). Lessons L582–L585 (review) |
| CODE fe r3 fixes | `frontend-code-review` (codex `gpt-6.3-astra` high, Orca worker `ctx_b9254f3143b0`); fixes: `frontend-testing`, `print-report` | `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r3.md` (reviewed `c647c34b4`) | APPROVED with F11 F12 low; F4 F7 F9 F10 of r2 confirmed fixed. Both accepted and fixed in `1a92a04f3`: F11 the print gate test reads the computed display of a print view; F12 the Handoff State and Next item 2 name CODE fe r4 on the delta since `c647c34b4`. A test changed after the approved commit, so r4 follows | Break-runs, one CSS rule removed at a time: the pending note rule fails 1 test, the hide rule fails 2, the missing note rule fails 1. `check` exit 0 (0 error, 3 warn in untouched files); `test:logic src/test/lib src/test/qc/incoming` 637 pass; verify-greps no hit; `check:security` PASS (637 changed files, 2 security scope(s)). Lessons L586, L587 (review) |
| CODE fe r4 | `frontend-code-review` (codex `gpt-6.3-astra` high, Orca worker `ctx_76daccc70c16`) | `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r4.md` (reviewed `737161535`, delta `c647c34b4..737161535`) | APPROVED, no findings; F11 F12 of r3 confirmed fixed | `git status --short` empty in both worktrees before and after; evidence of the r3 fixes row reused (no code change after `737161535`) |
| T16 / hand-off FE | none (hand-off) | – | fe track closed on `737161535`: security PASS, CODE fe r4 APPROVED. Review worktree removed. Next: ARC (Kujangga) T17 | – |
| T17 | `module-documentation` | Next item 3; the code at `c3bdecc96` (routes, `nextBaNumber`, `assertDecisionPhotoRules`, `decisionPhotoLinks`, `decision-defect-lines.tsx`, `print-report.ts`) | `e4983e7fc`: every planned item of this change in `docs/modules/qc/final-decision/` (README BR48–BR53 and AB23–AB26, api, data, ui) and `lot-inspection/api.md` is implemented; ui.md Prints row "BA (quality Hold)" describes the print gate of CODE fe r1 F4 and r2 F4 (waiting note, then the print or the missing note without the print button); PRD row `qa` / `QA`. The SOP row "Deploy of the change" already held the decision ("Terima risikonya", no drain step; `server.ts:50` checked), so it is unchanged. `docs/modules/README.md` stays `implemented` (not in the T17 files) | `rg` of the T17 Verification: no hit (and no `planned` left in the five files); `bun run --cwd apps/api postman:validate`: JSON valid; `check:workflow` 0 error |
| T18 / hand-off ARC (records) | none (hand-off) | – | records closed on `e4983e7fc`. Next: the whole-branch CODE review (Next item 4), then QA (Kujangga) T19–T22 | – |
| CODE branch r1 fixes | `backend-code-review`, `frontend-code-review` (codex `gpt-6.3-astra` high, Orca workers `ctx_2b94ebf40e6f` slice 1 and `ctx_21fc8d8aad9f` slice 2); fixes: `backend-testing`, `frontend-testing`, `frontend-ui`, `print-report`, `module-documentation` | `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md` (reviewed `8c197f7d3`, range `7acedfa97..8c197f7d3`); `bun scripts/check-parity.ts --strict` 0 error before the review | Slice 1 APPROVED with 6 low, slice 2 REVISE with S2-01 S2-02 medium and 3 low. All 11 accepted and fixed in `bbf887ec8`: the BA print stops on an extra link and on a link it cannot show (service check and image count), the focus moves after a photo removal, the unsafe-link message names the next step; BE tests (fixed clock, 999 and 1000, 6 lines of 5, refusal codes), Postman descriptions, both evidence files; ui.md names the two new stops | RED first: S2-01 (1), S2-02 (2 renderer, 1 service), S2-03 (2), S2-05 (2). Break-runs fail as expected: S1-02 without the order by `char_length`, S1-04 with a plain `NotFoundError`. api gate exit 0 (conventions 0 error, arch 74 pass, tsc); `test src/test/qc/incoming/incoming.ba-number.test.ts` and `incoming.decision-photos.routes.test.ts` 18 pass (own test database `flamboyan_lanjutin_qc_test`); `postman:validate` valid; web `check` exit 0 (0 error, 3 warn in untouched files); `test:logic src/test/qc src/test/lib src/test/warehouse` 1201 pass; `test:ui src/test/qc src/test/warehouse` 1331 pass; verify-greps no hit; `check:security` PASS (646 changed files, 2 security scope(s)). Lessons L588–L594 (review) |
| CODE branch r2 fixes | `backend-code-review`, `frontend-code-review` (codex `gpt-6.3-astra` high, Orca worker `ctx_631aeac6e05d`, both slices); fixes: `print-report`, `frontend-testing` | `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r2.md` (reviewed `49bebf7ac`, delta `8c197f7d3..49bebf7ac`) | REVISE: R2-01 high (FS03, `data-photos` without `escapeHtml`), R2-02 and R2-03 low; the 11 fixes of r1 confirmed. All 3 accepted and fixed in `2caf7e5c8`: the count passes through `escapeHtml`; a case that only the slug check refuses; the S2-04 break-run | Break-runs fail as expected: R2-02 without the slug check, R2-03 with an extra `apiFetch` call for several photos. web `check` exit 0 (0 error, 3 warn in untouched files); `test:logic src/test/qc src/test/lib` 1014 pass; `test:ui` of the three BA print files 53 pass; verify-greps no hit; `check:security` PASS (650 changed files, 2 security scope(s)). Lessons L595–L597 (review) |
| CODE branch r3 | `backend-code-review`, `frontend-code-review` (codex `gpt-6.3-astra` high, Orca worker `ctx_4f9105691cf0`, both slices, spec forbids `team:whoami`) | `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r3.md` (reviewed `157edd8f3`, delta `49bebf7ac..157edd8f3`) | APPROVED, no findings; R2-01, R2-02, R2-03 confirmed. The CODE branch review closes on `157edd8f3`; later commits follow POLICY.md → Manual merge rule, item 3 (review records, the QA report, ledger rows). Both review worktrees removed after a clean `git status --short` | `git worktree list` has no `review-qc-ba-photos-*`; the run worktree and the review worktree were clean before and after the review. Next: QA T19–T22 |
| T19 | `frontend-testing`, `backend-testing` | the full gate on `9e3d1bec4` (code equal to the approved `157edd8f3`); README AC60–AC74, AB23–AB26; plan N8 | `docs/qa/2026-12-19-qc-ba-number-photos.md` → Black box: 25 rows (BB1–BB25), each with its test evidence; AC8 and lot-inspection AC61 re-run (N8) | All PASS. Full gate: check:bun exit 0; API gate exit 0 (arch 74 pass); shared gate exit 0 (2651 pass); `apps/api test` 10630 pass, 5 fail (timeouts at load 11–14 outside the change; scoped re-run of the 5 files 64 pass, 0 fail); parity 0 error; web gate exit 0 (logic 5152 pass); `test:ui` 4646 pass, 1 fail (first render over 1000 ms under load; 4 re-runs of the file 12 pass each); `check:security` PASS (652 changed files, 2 security scope(s)); not run: `test:migration`, `check:audit`, `vite build` (no migration, dependency, route, or config change) |
| T20 | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | the diff `3a20e5205..9e3d1bec4`, README BR48–BR53, both security evidence files, the CODE records | `docs/qa/2026-12-19-qc-ba-number-photos.md` → White box: 9 rows (WB1–WB9) with code location and test; BR10 and lot-inspection BR51 re-run (N8); Security review: be and fe PASS, 0 high or medium open; CODE be r5, fe r4, branch r3 APPROVED | All PASS. POLICY.md → Manual merge rule, item 3: `git patch-id --verbatim` (`/usr/bin/git` 2.50.1) equal for `origin/main...HEAD` and `origin/main...157edd8f3` without reviews, QA, and plan; both plan checks print nothing |
| T21 / self-review QA | none (QA checklist: `docs/qa/README.md`) | `docs/qa/2026-12-19-qc-ba-number-photos.md` | Findings Q1 (low, git 2.34.1 has no `patch-id --verbatim`, lesson candidate for the next branch), Q2 (low, PO photo link text, follow-up), Q3 (low, load timeouts, closed); F1 (be r1 F7, follow-up) for the user | Script check: 58 quoted test titles exist in the test files; every AC60–AC74 and AB23–AB26 has a BB row; every BR48–BR53 has a WB row; no password, token, or cookie in the evidence |
| T22 / hand-off QA | none (hand-off) | `docs/qa/2026-12-19-qc-ba-number-photos.md` → Sign-off | QA sign-off Kujangga, 2026-12-19, Result PASS. Next: `branch-finish`, its report repeats the deploy decision (README SOP "Deploy of the change": the user accepts the risk, no drain step), then the end stop (finish: stop before push) | – |
| finish | `branch-finish`, `lessons-learned` (close-out) | the head after the QA sign-off | §1: ledger T1–T22 complete, self-review SA, ARC, BE, FE, QA present, QA report PASS; plan range `6e0dad8d6..HEAD`: commit-msg 52 ok, plan-gate ok; golden ok; lessons check ok; `postman:validate` valid; `check:positions` 0 error (322 commits) with `/usr/bin/git` 2.50.1. Not of this plan, not run by CI: `check:plan-gate` on the PR range fails on `6e8a827`, and `check-commit-msg` on `origin/main..HEAD` fails on 14 `merge: …` subjects of the supplier-batch run. §2: the full gate of T19 on `9e3d1bec4`; later commits only add the QA report, review records, and ledger rows. A second full run of `apps/api test` and `test:ui` was stopped at the user's request (machine load 56); CI runs both suites on the PR | Readiness: Implementation complete; missing: one full green run of `apps/api test` and `test:ui` (local: 6 load timeouts, each green in a scoped re-run). Lessons: L588–L597 (review findings). No lesson: the T19 timeouts (machine load from other sessions, outside the change). Deferred: Q1 (git 2.34.1 has no `patch-id --verbatim` or `merge-tree --write-tree`) to the next branch, because `docs/lessons/` may not change after the approval (POLICY.md → Manual merge rule, item 3). Deploy decision (README SOP "Deploy of the change"): the user accepts the risk, no drain step |
