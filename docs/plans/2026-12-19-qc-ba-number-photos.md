# Plan: BA number of FRM-QC-11, Hold photos, and one request for the BA photo links

Date: 2026-12-19 · Branch: `feature/qc-receiving-final-decision-rh` (flow §2.0) · Tier: Standard
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Change brief

- A new BA gets the number of the QC form FRM-QC-11: `BA-QC-KUA-YY-MM-DD-NNN` for a quality Hold and `BA-QC-KTS-YY-MM-DD-NNN`
  for a quantity Hold, daily per type. An existing BA keeps its number (README BR48, BR49).
- Each baris cacat of a quality Hold has at least one photo. The photo part shows no "opsional" text (BR50, BR51).
- A decision has at most 5 photos together, not 30 (BR53).
- The BA print reads every photo link of a Hold in one request, so a BA no longer sends one request per photo (BR52). This closes
  finding 1 of `docs/reviews/2026-12-19-qc-print-form-templates-fe-security.md`, which the user accepted for now.
- Design delta: [README](../modules/qc/final-decision/README.md) → "Change 2026-12-19 (BA number and defect photos)" in Problem,
  Codebase findings, BR48–BR53, AC60–AC72, AB23–AB25, SOP decisions; [ui.md](../modules/qc/final-decision/ui.md) → Cek Kualitas
  change rows, Prints, Permission matrix; [api.md](../modules/qc/final-decision/api.md) → the planned rows and "BA number and defect
  photos"; [data.md](../modules/qc/final-decision/data.md) → `qc_counts.ba_number`.
- Codebase findings: README → Codebase findings, "Change 2026-12-19 (BA number and defect photos)". No migration: `ba_number` holds
  30 characters.
- Non-goals: the final meaning of XXX; new numbers for an existing BA; photos in the quantity BA; a photo rule for Release and Cek
  ulang; the other QC numbers.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed (2026-12-19); SA self-review row | ARC (Kujangga) |
| ARC | Kujangga | T4–T7, T17, T18 | `self-review ARC` row; approval record; contract SHA with the shared gate and both app type checks green; records commit | BE, FE (Kujangga); then QA (Kujangga) |
| BE | Kujangga | T8–T12 | `be` tasks in the ledger, affected API tests and the API type check green, BE security evidence file | ARC (Kujangga) |
| FE | Kujangga | T13–T16 | `fe` tasks in the ledger, affected web tests and the web type check green, FE security evidence file | ARC (Kujangga) |
| QA | Kujangga | T19–T22 | Full gate on the final commit, CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit, in the QA part. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/final-decision/README.md` (BR48–BR53, AC60–AC72, AB23–AB25), `docs/modules/qc/final-decision/ui.md` (Cek Kualitas change rows, Prints, Permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop record in README `## Ready` (done in `070b38032`, design in `6eae902b6`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every AC has a screen or `-`, every new Elements row names its data | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Ledger row `hand-off SA`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the plan commit that the DESIGN+PLAN review approves: plan checklist, every endpoint has a consumer, plan-checks greps (N5) | T3 |
| T5 | docs | ARC | docs (approval) | this plan (`Execution Context`: mode and approval), `docs/prd/README.md` (the row: `planned`, `Next: ARC`) | `feature-plan` | – | After the DESIGN+PLAN review `APPROVED` and the start bundle. One commit `docs(plan): qc BA number and photos approved` | T4 |
| T6 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/incoming-decision.schema.ts`, `packages/shared/src/qc/incoming/incoming-decision.schema.test.ts` | `backend-endpoint`, `print-report`, `file-upload` | H01, H06, S06, S10 | The new shared tests fail first: a `HOLD` line without a photo is refused at `defects.<i>.photos` with "Foto wajib untuk Hold" (AC65 shared); a `RECHECK` and a `RELEASED` line without a photo pass (AC66 shared); 6 photos are over the cap of 5 (AC71 shared); the param and response schemas of the photo links parse (N2). Then `bun run --cwd packages/shared gate` and `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T7 | contract | ARC | hand-off | this plan (`Execution Context`: Contract SHA) | none (hand-off) | – | One metadata commit `docs(plan): record the contract SHA`; ledger row `hand-off ARC`, next BE and FE (Kujangga) | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/qc/internal/qc.shared.ts`, `apps/api/src/test/qc/incoming/incoming.ba-number.test.ts` (new), the tests that assert a `BAH-` or `BAK-` number (N1) | `backend-database`, `backend-testing` | D14, T01, L148 | `incoming.ba-number.test.ts` fails first: AC60, AC61 (a quantity Hold), AC62 (next WIB day with a fixed clock), AC63 (1000 after 999), AC64 (an existing `BAH-202612-00001` stays and the next is `BA-QC-KUA-…-001`), AB25 (two Holds of one type in parallel get two numbers). Then `bun run --cwd apps/api test src/test/qc/incoming` and `bun run --cwd apps/api typecheck` (L319) | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-photos.shared.ts` (only when a message changes), `apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts`, `apps/api/src/test/qc/incoming/incoming.decision-body.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.decision-lot.fixture.ts`, the tests that save a `HOLD` through the service or the route (N3) | `backend-endpoint`, `backend-testing`, `file-upload` | S06, S10, S19, T01, T11, L121 | New cases in `incoming.decision-defects.test.ts` fail first: AC65 API and AB23 (422 at `decision_items.0.defects.1.photos`, no decision, no BA number), AC66 (Cek ulang and Release below Re without photos are saved), AC67 (a corrected Hold with only an earlier photo is saved), AC71 API (6 photos give 422 `QC_DEFECT_PHOTO_INVALID`, nothing saved), AC72 (6 lines with one photo each give the same 422). Then `bun run --cwd apps/api test src/test/qc` and `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.controller.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.route.ts`, `apps/api/src/modules/application/qc/incoming/incoming.schema.ts`, `apps/api/src/test/qc/incoming/incoming.decision-photos.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing`, `print-report` | S01, S05, H01, H05, H06, T02, T10 | `incoming.decision-photos.routes.test.ts` fails first: AC69 API (3 photos in line and photo order, each link with `expires_at`; the response parses with the shared schema; a decision without photos gives an empty list), AC70 and AB24 (401 without a token, 403 without `qc:incoming:read`, 403 without the PO category `read` key, 404 for a decision of another Incoming, 404 for an unknown slug). Then `bun run --cwd apps/api test src/test/qc/incoming` and `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | self-review | `docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md` | `backend-security-review` | – | Ledger row `self-review BE`: evidence file written, `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Ledger row `hand-off BE`, next ARC (Kujangga). BE stops | T11 |
| T13 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming-decision.service.ts`, `apps/web/src/features/qc/incoming/incoming.queries.ts`, `apps/web/src/features/qc/incoming/use.ba-hold-print.ts`, `apps/web/src/test/qc/incoming/incoming-decision.service.test.ts`, `apps/web/src/test/qc/incoming/use.ba-hold-print.test.tsx`, `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx`, `apps/web/src/test/qc/incoming/incoming-decision-hold.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-ready.test.tsx` | `frontend-api-client`, `frontend-testing`, `print-report` | FA02, FD05, FD06, FQ07, FS03 | `use.ba-hold-print.test.tsx` fails first: AC69 FE (a Hold with 3 photos makes exactly one service call with the Incoming and decision slugs, and the HTML has 3 `<img>` in "III. Dokumentasi"); a Hold without photos makes no call; a failed call stops the print. The service test asserts the exact path. AC64 FE: a Hold with `BAH-202612-00001` prints that number. Then `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc`, and `bun run --cwd apps/web typecheck` | T7, T10 |
| T14 | fe | FE | form | `apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts`, `apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx`, `apps/web/src/test/qc/incoming/` (the decision form and defect line tests, N4) | `frontend-forms`, `frontend-ui`, `frontend-testing`, `file-upload` | FF05, FU01, FU08, DS-M01, DS-W01 | New UI cases fail first: AC65 FE (Hold with a line without a photo shows "Foto wajib untuk Hold" at that line and sends nothing; with Cek ulang it sends), AC68 (no "opsional" text in the photo part), AC71 FE (at 5 photos every "Tambah Foto" is off and "Paling banyak 5 foto per keputusan" shows). Each `ui.md` change row of Cek Kualitas and each new permission matrix line is checked against the component (L230). Then `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc`, and `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe | FE | self-review | `docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md` | `frontend-security-review` | – | Ledger row `self-review FE`: evidence file written, `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit | T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | Ledger row `hand-off FE`, next ARC (Kujangga). FE stops | T15 |
| T17 | docs | ARC | docs | `docs/modules/qc/final-decision/` (the planned items of this change to `implemented`), `docs/modules/qc/lot-inspection/api.md`, `docs/prd/README.md` (the row: `qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (the photo links endpoint) | `module-documentation` | – | `rg -n "planned \(docs/plans/2026-12-19-qc-ba-number-photos" docs/modules/qc` has no hit; `bun run --cwd apps/api postman:validate` passes | T12, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC (records)`, next QA (Kujangga). ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-12-19-qc-ba-number-photos.md` → Black box | `frontend-testing`, `backend-testing` | – | After the full gate and the CODE branch review `APPROVED`. One row per AC60–AC72 and AB23–AB25 with its evidence; every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-12-19-qc-ba-number-photos.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR48–BR53 with the code path and its test; every row PASS | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-12-19-qc-ba-number-photos.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop to the user (finish: stop before push) | T21 |

### AC map (L007, L217, L268)

| AC or AB | Tasks and tests |
|---|---|
| AC60, AC61, AC62, AC63 | T8 API (`incoming.ba-number.test.ts`) |
| AC64 | T8 API (old number stays), T13 FE logic (the print shows it) |
| AC65 | T6 shared, T9 API, T14 FE UI |
| AC66 | T6 shared, T9 API |
| AC67 | T9 API |
| AC68 | T14 FE UI |
| AC69 | T10 API, T13 FE logic (exact call list) |
| AC70, AB24 | T10 API |
| AC71 | T6 shared, T9 API, T14 FE UI |
| AC72 | T9 API |
| AB23 | T9 API |
| AB25 | T8 API |

### Notes

- **N1 (T8).** Today `nextQcNumbers` builds `${prefix}-${YYYYMM}-` with 5 digits under an advisory lock on that head
  (`apps/api/src/modules/application/qc/internal/qc.shared.ts:146`). T8 gives the keys `BAH` and `BAK` the heads
  `BA-QC-KUA-YY-MM-DD-` and `BA-QC-KTS-YY-MM-DD-` with 3 digits; the other keys keep their form. The callers stay
  (`incoming.decision.service.ts:217`, `incoming-count-posting.shared.ts:267`). The highest-number query already sorts by length,
  so 1000 follows 999. AC62 fixes the clock with `setSystemTime` of `bun:test`. Grep `BAH-` and `BAK-` in `apps/api/src/test`
  before the edit; today the hits are `incoming.decision-hold.test.ts`, `incoming.count-outcome.test.ts`,
  `incoming.decision-place.fixture.ts`, and two migration tests that insert their own values (those stay).
- **N2 (T6).** Today `validateQCDecisionItem` (`packages/shared/src/qc/incoming/incoming-decision.schema.ts:89`) has no photo
  rule, and `QC_DECISION_MAX_PHOTOS` is 30 (`:27`). T6 adds the `HOLD` rule with the path `defects.<i>.photos` and sets the cap to
  5. It adds `ParamQCDecisionPhotosSchema` (Incoming slug and decision slug) and `ResponseQCDecisionPhotoLinksSchema` (`photos[]`
  with `slug`, `url`, `expires_at`) beside the one-photo schemas (`:124`). The lock is additive for the response; the tighter
  request rule is a deliberate break for a client that sends a Hold without a photo (README SOP decisions, H06).
- **N3 (T9).** The Hold rule makes every test that saves a `HOLD` through `recordDecisions` or `POST /decisions` send a photo. Give
  `defectItem` of `incoming.decision-body.fixture.ts` an optional photo and a `HOLD` helper that adds one file, and fix each caller
  that the run lists: `incoming.decision-hold.test.ts`, `incoming.decision-view.test.ts`, `incoming.supplier-batch.test.ts`,
  `incoming.sampling-decision.test.ts`, `incoming.final-decision.test.ts`, `incoming.decision.routes.test.ts`,
  `incoming.decision-defects.test.ts` (L121). Tests that insert a decision row with Prisma (`seedHold`) do not change.
- **N4 (T14).** Today the form checks the total photos at `incoming-decision-form.schema.ts:75` with the message "Maksimal …
  foto per pemeriksaan". T14 moves that text to "Paling banyak 5 foto per keputusan" below the lines and adds the Hold check per
  line. UI tests that save a Hold through the form need a photo: grep `HOLD` and `Hold` in `apps/web/src/test/qc/incoming/` and fix
  each failing file in this task.
- **N5 (T4).** Plan-checks run on 2026-12-19: L148 and L287 (the photo cap): only `incoming-decision.schema.test.ts` asserts the
  constant, and no API or web test sends more than 5 photos to one decision; L121 (a required photo on `HOLD`): see N3 and N4;
  L167: the BA number has two writers (N1); L228: no file is in two track rows.
- **N6 (T13).** `useBaHoldRender` keeps its signature. Its callers stay: `hold-ba-button.tsx`, `lot-documents-menu.tsx`,
  `incoming-decision-dialog.tsx`, and `penyerahan/use.penyerahan.ts`. Their tests mock the service; T13 moves the mock from
  `defectPhotoLink` to the new service function. The one-photo query stays for the photo dialog.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus-5.5 (ARC, Kujangga) | `feature/qc-receiving-final-decision-rh` (this worktree) | `packages/shared/src/qc/incoming/` | `apps/` |
| be | claude:opus-5.5 (BE, Kujangga) | same, after the contract SHA | `apps/api/src/modules/application/qc/`, `apps/api/src/test/qc/`, `docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md` | `apps/web/`, `packages/` |
| fe | claude:opus-5.5 (FE, Kujangga) | same, after T10 | `apps/web/src/features/qc/`, `apps/web/src/test/qc/`, `docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md` | `apps/api/`, `packages/` |
| docs | claude:opus-5.5 (ARC, Kujangga) | same, after T16 | `docs/modules/qc/`, `docs/prd/README.md`, Postman collection, this plan | `apps/*/src/`, `packages/` |
| qa | claude:opus-5.5 (QA, Kujangga) | same, after T18 | `docs/qa/2026-12-19-qc-ba-number-photos.md`, its review records in `docs/reviews/` | `apps/`, `packages/`, `docs/modules/` |

Inline run: one session holds every position and runs the tracks one after the other in this worktree. Another agent session also
commits on this branch; each commit stages only its own hunks (L574).

## Execution Context

- Execution mode: PENDING (start bundle)
- Transport: inline
- Orchestrator: none
- Doc author: claude:opus-5.5 (this session)
- Doc reviewer: codex:gpt-6.3-astra effort high (user 2026-12-19, round 1)
- Main executor (contract, be, fe): claude:opus-5.5, this session (user 2026-12-19: "Inline, review Codex")
- Code reviewer: codex:gpt-6.3-astra effort high (user 2026-12-19, round 1)
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-19-qc-ba-number-photos.md`; scope from README `## Acceptance criteria`: black box AC60–AC72 and
  AB23–AB25, white box BR48–BR53
- Browser check (FQ06): not asked yet; the BA print layout is checked on paper by the user
- Contract SHA: PENDING (T7)
- Base commit: PENDING (`feature-execute` §2)
- Environment per track: PENDING (`feature-execute` §2)

## Ledger

| Task | Skill | Input | Output or evidence | Verification result |
|---|---|---|---|---|
| T1 | `feature-discovery`, `feature-design`, `module-documentation` | user answers of 2026-12-19 (rounds 1–3, Ready) | `070b38032` discovery, `6eae902b6` design delta | Ready stop "Ya, Ready" |
| T2 self-review SA | `feature-discovery` | README BR48–BR53, AC60–AC72, AB23–AB25; ui.md change rows | every BR has an AC; every AC names a screen or `-`; each new Elements row names its data and endpoint; every permission matrix cell filled | PASS |
| T3 hand-off SA | none (hand-off) | – | next ARC (Kujangga), same session | – |
