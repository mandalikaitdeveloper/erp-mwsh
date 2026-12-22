# QC special test (Uji Khusus)

Status: implemented ([plan](../../../plans/2026-12-21-qc-special-test.md)); change 2026-12-22 ([full-inspection](../full-inspection/README.md): a HOLD can get "Sortir 100%", and the issues of a "Cek ulang" stay in REJECT): planned ([plan](../../../plans/2026-12-22-qc-full-inspection-main.md))
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, `qc/sampling-standard/`, `qc/internal/`; contract `packages/shared/src/qc/incoming/`, `packages/shared/src/qc/sampling-standard/`; frontend `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/sampling-standard/`
Base path: `/api/app/qc`
Plans: [2026-12-21-qc-special-test](../../../plans/2026-12-21-qc-special-test.md)
Builds on: [final-decision](../final-decision/README.md) (S4), [lot-inspection](../lot-inspection/README.md) (S2), [sampling-standard-simplify](../sampling-standard-simplify/README.md) (S1). Their rules stay, except the rows of "Rules that this change replaces".

## Purpose

The quality check of an Incoming lot has two kinds of test: the visual test (Uji Visual) and the special test (Uji Khusus).
ERP has only the visual test. This change adds up to three special tests per check. Each special test has its own sampling standard
version, its own sample, its own baris issue, and its own Ac / Re. A special test that destroys its sample takes those units out of
the lot when the check is saved.

## Problem and impact

- Problem: QC runs special tests (for example a leak test or a dimension test) on some lots, with a smaller sample and a stricter AQL
  than the visual test. ERP has one sample and one plan per check (`QCDecisionSamplingPlan` is keyed by `decision_id`,
  `apps/api/prisma/schema.prisma:4125-4148`), so QC cannot record a special test, its standard, or its result.
- Problem: a special test can destroy its sample. ERP moves no stock at a check (`incoming-decision-posting.shared.ts:92`), so the
  destroyed units stay in the undecided quantity and in the base of the sorting.
- Who: QC staff (run the tests and save the check), Kepala QC (maintains the standard, decides the lot), Purchasing (uses the BA for a
  supplier claim).
- Outcome: in "Cek Kualitas", QC ticks "Ada uji khusus" and records one to three special tests. The recommendation shows HOLD when any
  test reaches its Re. Destroyed units leave the lot at the save and show in Keputusan Akhir and in the BA.
- Success signal: AC1–AC45 pass.
- Non-goals:
  - A "Wajib uji khusus" flag per RM item that ticks and locks the checkbox: issue
    [#1028](https://github.com/mandalikaitdeveloper/erp-mwsh/issues/1028) (user 2026-12-21, option B).
  - A master list of test names: the name is typed, as the defect reason is (lot-inspection DEC18).
  - Measured results (mm, gram) and variables sampling (ISO 3951): a special test counts defects only (user 2026-12-21).
  - A shared physical sample between tests (the SAP QM pattern): each test takes its own units (user 2026-12-21).
  - A special test on a lot without a Rencana Sampling (`KG`, plastic roll).
  - Switching rules (normal, tightened, reduced) and double sampling, as in S1.
- Affected modules and data: `qc` Incoming (check request, plan snapshot, defect lines, photos, recommendation, Goods Issue at a check,
  correction, Goods Issue reversal guard, Keputusan Akhir summary, BA print, Laporan Kualitas, lot history), `qc` sampling standard (a
  second default mark), `purchase` REJECT follow-up (the lines it shows), `@erp/shared` (decision request and read DTOs, sampling
  standard DTOs).

Change 2026-12-22 (no destructive test):

- Problem: the tick "Uji merusak sampel" gives a special test other rules than the visual test: its units leave the lot at the check, its
  defects do not count as REJECT, and a correction or "Tolak seluruh lot" needs special handling. QC does not need this difference.
- Who: QC staff and Kepala QC, and Purchasing, which reads the REJECT follow-up.
- Outcome: a special test is an extra quality test with the rules of the visual test. Units that a test destroyed are recorded once, in
  Keputusan Akhir as a sample.
- Success signal: AC46–AC58 pass.
- Non-goals: a change of the name, the plan, the photos, or the maximum of 3 tests; a shared sample between tests (BR21 stays); a new way to
  record destroyed units; a change of the Goods Issue screens for other purposes.
- Affected data: `qc_decision_special_tests.destructive`, `qc_issues.special_test_id`, and `qc_lots.special_sample_qty` go away, with their
  constraints and triggers. No stock moves in the migration.

## Codebase findings

- Exists: one plan per decision. `QCDecisionSamplingPlan.decision_id` is the primary key (`apps/api/prisma/schema.prisma:4125-4148`).
  `QCDecision` has one `defect_qty` and one `recommendation` (`schema.prisma:3586-3591`).
- Exists: the default version is `qc_sampling_standards.is_default` with a partial unique index (`schema.prisma:4062`, `:4088-4089`), a
  CHECK that the default is `PUBLISHED`, and a deferred trigger that keeps one default while a version is published
  (`apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql:256-322`). `POST /:slug/set-default` needs
  `qc:sampling-standard:publish` (`sampling-standard.route.ts:108-115`; service `setDefault`, `sampling-standard.service.ts:537`). An
  archive of the default is refused (`sampling-standard.service.ts:76-77`).
- Exists: at the save, `planDecision` reads the default or the chosen version under `LOCK TABLE qc_sampling_standards IN SHARE MODE`
  and binds the save to `sampling_plan_key` (`incoming/internal/incoming-decision-rules.shared.ts:89-135`). A chosen version needs
  `qc:incoming:sampling-choose` (`incoming.decision.service.ts:181`) and a reason (`incoming-decision.schema.ts:109-115`).
- Exists: the plan calculation `computeSamplingPlan` (`qc/internal/sampling-plan.calc.utils.ts:113`). Full inspection applies when the
  lot is at or below the version's full-inspection limit (`LIMIT`) or not above n unit (`LOT_NOT_ABOVE_SAMPLE`) (`:133`).
- Exists: the ISO 2859-1 matrix (`qc/internal/sampling-iso.shared.ts:92`). Computed for this README: lot 1.000 at AQL 4,0 level II
  gives n 80, Ac 7; at AQL 1,0 level S2 it gives n 13, Ac 0; lot 10 at AQL 1,0 level S2 gives n 13, Ac 0, so the plan is a full
  inspection (`LOT_NOT_ABOVE_SAMPLE`).
- Exists: the recommendation `recommendDecision` gives `ACCEPT` at or below Ac and `HOLD` above it
  (`packages/shared/src/qc/incoming/decision-calculation.ts:52-55`); the deviation reason is `needsDeviationReason` (`:120-125`).
- Exists: the decision request is multipart (`payload` JSON and `photos` files) with one `decision_items` row
  (`packages/shared/src/qc/incoming/incoming-decision.schema.ts:17-18`, `:66-80`, `:141`). The photo cap
  `QC_DECISION_PHOTO_LIMIT = 5` per decision (`:32`) is checked in `qcDecisionPhotoRuleIssues` (`:128-138`), outside the parse schema,
  by the backend under the lot lock (`incoming-decision-photos.shared.ts:54-59`) and by the form
  (`apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts:76`). The parse limit is 30 photos (`:29`).
- Exists: a check moves no stock. Only `DECIDED` posts (`incoming-decision-posting.shared.ts:92`); final-decision BR14.
- Exists: Keputusan Akhir posts each sample as a `CONSUMPTION` Goods Issue with purpose `SAMPLING` or `PRODEV`
  (`postDecisionSamples`, `incoming-decision-posting.shared.ts:130-143`), and it needs `qc:issue` write
  (`incoming.final-decision.service.ts:74`). A Goods Issue from HOLD lowers `hold_qty` (`qc/internal/goods-issue.shared.ts:21-22`,
  `:109`).
- Exists: two Goods Issue guards. `assertNoFinalDecisionWaits` refuses a HOLD-source issue after a quality Release
  (`goods-issue.shared.ts:57-67`). `assertHoldRemains` refuses the whole `hold_qty` while the lot is on HOLD (`:47-51`). A Goods Issue
  that a check posts for a destructive test must pass these guards in the same save, or bypass them on purpose (design decision).
- Exists: a decision correction is refused while a sample Goods Issue of the decision is not reversed (`BR55`,
  `incoming-decision-correction.shared.ts:19-22`). It reverses stock only for `DECIDED` (`:35-40`). Defect, photo, and plan rows never
  change (`schema.prisma:4150-4183`).
- Exists: a later decision on the undecided rest reuses the first decision's plan and cacat sampel through `sample_decision_id`
  (`incoming.decision.service.ts:245-254`; `incoming-decision-rules.shared.ts:99-104`). A check that names a new `sampling_plan_key` on
  a held lot takes a new sample (`incoming.decision.service.ts:227`). At most 3 rechecks (`final-decision-calculation.ts:8`).
- Exists: the BA of a quality HOLD is built in the browser (`apps/web/src/features/qc/incoming/prints/ba-hold-print.ts:36-66`, layout
  `prints/lot-document.ts:45-63`): I. Data Barang with the plan, II. Hasil Temuan, III. Dokumentasi, IV and V. Number
  `BA-QC-KUA-YY-MM-DD-NNN` (`qc/internal/qc.shared.ts:162-166`).
- Exists: the dialog files. `incoming-decision-lot.tsx` (199 lines) and `decision-defect-lines.tsx` (216 lines) are the largest
  (`wc -l`, 2026-12-21). A special test section needs its own component to stay under 400 lines (`AGENTS.md:283`, advisory).
- Exists: Cek Kuantitas and Cek Kualitas do not wait for each other; only the stock steps wait for the count (final-decision BR28,
  `final-decision/README.md:241`). A Goods Issue before the count is refused (`goods-issue.shared.ts:168`).
- Exists: every new Incoming is `DIRECT`: the arrival form is the only open create path (`incoming-arrival.shared.ts:374`; the `LEGACY`
  path is closed to clients, `incoming.service.ts:249`). `Terima Fisik` puts a new lot in Gudang QC as HOLD (`stock_place
  QC_WAREHOUSE`, `incoming.receive.service.ts:294`); older lots can have `stock_place DESTINATION`. A manual Goods Issue of a `DIRECT`
  lot takes GOOD only (`goods-issue.shared.ts:158-165`); the destructive posting is an internal path (L605).
- Exists: "Tolak seluruh lot" needs the whole accepted quantity undecided (`canRejectLot`, `decision-calculation.ts:131-139`), and the
  REJECT status needs `reject_qty = accepted_qty` (migration `20261216094251_qc_lot_quality/migration.sql:199-204`).
- Exists: the outcome choice opens only with a visual Total Reject above 0 (`incoming-decision-forms.ts:209-213`,
  `incoming-decision.schema.ts:104-106`).
- Exists: the decision view maps every Goods Issue of a decision to `samples` (`incoming-decision-view.shared.ts:146-149`), and
  Laporan Kualitas subtracts all samples from GOOD (`prints/quality-report-print.ts:45-48`).
- Exists: the Purchasing REJECT follow-up reads every line and photo of the decision (`purchase/internal/reject-followup.shared.ts:61-99`).
- Exists: a published version is frozen except five columns (migration `20261210090100…:115-127`), and the event states CHECK lists
  each event type (`:268-282`). Both need the new mark and event.
- Exists: the stored result is parsed at replay in `incoming-lock.shared.ts:120` and `incoming-stored-result.shared.ts:49-59`.
- Exists: the Goods Issue reversal (`issue.service.ts:504-544`) does not check later decisions of the lot.
- How a user creates the rows that the rules read (L260): a version becomes "Default Uji Khusus" only through the new mark in "Standar
  Sampling" (no row exists today). The lot plan exists only for a `PCS` lot (`docs/product-context.md` → Rencana Sampling).
- Practice: ISO 2859-1 special inspection levels S-1 to S-4 are for small samples, for example destructive or costly tests, where a
  larger sampling risk is acceptable ([qualityinspection.org](https://qualityinspection.org/special-inspection-levels/),
  [iFactory](https://ifactoryapp.com/tools/incoming-inspection-iqc/inspection-levels-i-ii-iii-s1-s4)) `[Certain]`.
- Practice: SAP QM marks a characteristic as destructive. At the usage decision it proposes the destroyed quantity as a posting to
  sample usage, only the part that is not posted yet
  ([SAP Help, sample destroyed](https://help.sap.com/saphelp_46c/helpdata/en/c6/f842ee4afa11d182b90000e829fbfe/content.htm)) `[Likely]`.
- Practice: an "additive" destructive characteristic adds its own sample on top of the shared sample
  ([SAP Community](https://blogs.sap.com/2009/06/18/in-process-inspection-and-destructive-sampling/)) `[Likely]`. ERP takes a
  separate sample per test (user 2026-12-21).
- Practice: SAP QM activates the goods-receipt inspection in the material master; the inspection plan per material holds the
  characteristics ([SAP Learning](https://learning.sap.com/learning-journeys/configuring-sap-s-4hana-quality-management/describing-quality-management-at-goods-receipt)) `[Likely]`.
  Deferred to issue #1028.
- Practice: the disposition of a non-conforming lot is return to supplier, use as is with a concession, or a split into scrap and use
  ([GE Proficy](https://www.ge.com/digital/documentation/proficy-plant-applications/version2022/c_ncm_about_dispositions.html))
  `[Likely]`. ERP has them: "Tolak seluruh lot", "Release" with a reason, and sorting.
- Practice: after a rejected lot, rectifying inspection checks every remaining article and removes the non-conforming ones (ASTM B762,
  [GlobalSpec](https://standards.globalspec.com/std/10057100/astm-b762)) `[Likely]`. ISO 2859-1:2026 §7.6 "Resubmitted lots" exists
  ([ANSI preview](https://webstore.ansi.org/preview-pages/ISO/preview_ISO+2859-1-2026.pdf)); its text was not read `[Guessing]`.
- Recommendation: one change on the Full tier (contract, migration, BE and FE tracks).

Change 2026-12-22 (no destructive test):

- Exists: one filter keeps the lines of a destructive test out of REJECT (`rejectDefects`, `packages/shared/src/qc/incoming/decision-calculation.ts:116-124`).
  A non-destructive test already counts as the visual test (BR13), so the change removes a branch and adds no calculation.
- Exists: `Keputusan Akhir` takes samples with a recipient, a reason, and pcs, and posts them as a Goods Issue (final-decision BR16, BR19).
  It can hold the units that a test destroyed. No new code is needed.
- Exists: the database objects are in one migration, `20261221152205_qc_special_test`: three columns, the checks
  `qc_decision_special_tests_destructive_check`, `qc_issues_special_test_check`, `qc_lots_special_sample_qty_check`, a branch of
  `qc_lots_quality_status_check`, and the triggers for the issue match and the sample balance. The frozen guard and the
  published-standard guard protect every special test, so they stay.
- Exists: the API readers and writers of the removed fields, all under `apps/api/src/modules/application/`:
  - `qc/incoming/incoming.decision.service.ts:262-316`, `:320-346` (posting, held quantity, refusal), and `qc/incoming/internal/`:
    `incoming-decision-rules.shared.ts:45-80`, `:119`, `incoming-decision-posting.shared.ts:43-65` (`statusOf`), `:147-166`,
    `incoming-decision-view.shared.ts`, `incoming-decision-correction.shared.ts:19-22`.
  - `qc/internal/goods-issue.shared.ts:89-128`: `applyLotChanges` writes and reads `special_sample_qty` in raw SQL on every Goods Issue, return,
    settlement, and reversal. The type check cannot find it after the column goes away, so its tests must run.
  - `qc/internal/goods-issue.shared.ts:143-257` (`specialTestHold`), `qc/issue/issue.service.ts:87`, `:212-235`, `:552-579`, and
    `purchase/internal/reject-followup.shared.ts:66-87`.
- Exists: the web readers, all under `apps/web/src/features/qc/`: `incoming/incoming-decision-forms.ts`, `incoming/incoming-decision-form.schema.ts`,
  `incoming/use.incoming-decide.ts:24`, `issue/use.issue.ts:85`, `issue/components/issue-detail.tsx:49`, `:93`, `issue/components/issue-list-table.tsx`,
  `incoming/prints/ba-hold-print.ts:52-81`, `incoming/prints/quality-report-print.ts:43-72`, and in `incoming/components/`:
  `special-test-card.tsx`, `decision-hold-panel.tsx:30-43`, `incoming-decision-history.tsx:144-159`, `incoming-lot-quantities.tsx:93-94`.
- Exists: `staging` holds the same feature with a renumbered migration (`20261222090400_qc_special_test`). The port needs its own migration.
- Exists: the special test is not deployed. It runs only on local databases (user, 2026-12-23), so production and staging hold no
  destructive test. The migration keeps its guard for a local database that has one.
- Exists: the entries that the device keeps pass a strict card schema (`SpecialTestFormSchema`, `incoming-decision-form.schema.ts`). An
  unknown field there drops the whole draft, visual entries included. BR30 therefore needs a step that removes the old tick first.
- Exists: a stored result passes `ResponseQCIncomingSchema`, whose objects drop unknown fields. An answer stored with the old fields still replays.
- Recommendation: remove the branch and keep the normal special-test path. It already gives the result of BR25–BR27.
- Exists on `feature/qc-full-inspection` ("Sortir 100%"), which merges to `main` first (user, 2026-12-23; read at `2f2dcabb2` and `453795d5e`):
  - Shared: `destructiveTestAtRe`, its branch in `needsDeviationReason`, `SpecialTestCheck.destructive`, and the sample of a destructive test in `takenByRecheck`.
  - API: the required reason of a move (`incoming.full-inspection.service.ts`), and the flag in `recheck-issue.shared.ts`.
  - Web: `DestructiveSortWarning`, `sortMoveNeedsReason`, `sortMissesDestructiveTest`, and the reason field of `FullInspectionMoveCard`.
  - `reversal_blocked` gets the value `LOT_SORTED` for every Goods Issue from undecided units. It does not depend on a special test, so it stays.
  - Its migration `20261222090500_qc_full_inspection` reads no column that this change removes.
- Practice: SAP QM posts the destroyed quantity at the usage decision, not at the result entry
  ([SAP Help, sample destroyed](https://help.sap.com/saphelp_46c/helpdata/en/c6/f842ee4afa11d182b90000e829fbfe/content.htm)) `[Certain]`.
  The new way, a sample at Keputusan Akhir, follows this practice.

Weak points of this change (told to the user):

- W1: ERP no longer forces QC to record destroyed units. If QC forgets the sample line in Keputusan Akhir, GOOD is too high by those units.
- W2: a destroyed unit with a defect is in REJECT already. QC records only destroyed units without a defect as a sample, or the unit leaves twice.
- W4: when a real test destroys its sample and fails, "Sortir 100%" no longer warns that a sort cannot check that characteristic. QC must know it.
- W3: each test still takes its own units (BR21). On a small lot with a full visual inspection, no unit is left for a special test, so the save
  is refused.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Publisher of the standard | Move the mark "Default Uji Khusus" to a version (no clear action, as the visual default) | `qc:sampling-standard:publish` (existing) | all | implemented |
| QC staff | Add special tests with the Default Uji Khusus, save the check, and so post the destroyed units; start "Mulai Cek N" after a Hold | `qc:incoming:decide` (existing) | PO category grant, as the decision | implemented |
| QC staff, Kepala QC | Pick another version for a special test, with a reason | `qc:incoming:sampling-choose` (existing) | PO category grant | implemented |
| Kepala QC | Keputusan Akhir, Release of a held lot without a new check, "Tolak seluruh lot" | `qc:incoming:release` (existing) | PO category grant | implemented |
| Corrector | Correct a check (the destructive Goods Issue stays) | `qc:incoming:correct` (existing, `incoming.service.ts:418`) | PO category grant | implemented |
| Goods Issue reverser | Reverse a destructive Goods Issue while the lot is undecided (BR23) | `qc:issue:reverse` (existing, `issue.route.ts:47`) | as the Goods Issue reversal today | implemented |

No new permission key. A missing PO category grant answers 403 `FORBIDDEN`, as the decision today (`qc.shared.ts:75-79`). A system
position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

In scope:
- The tick "Ada uji khusus" and one to three special tests in "Cek Kualitas".
- Per special test: typed name, version and plan, the tick "Uji merusak sampel", baris issue with photos, Jumlah cacat, Ac / Re.
- The mark "Default Uji Khusus" in "Standar Sampling".
- The recommendation over all tests, and the Hold follow-up hint.
- The Goods Issue of destroyed units at the save, and its effect on the sorting base, Keputusan Akhir, the correction, and the BA.
- The special tests in the lot history ("Riwayat"), the BA of a quality HOLD, and Laporan Kualitas.

Out of scope: see the non-goals.

## Rules that this change replaces

| Rule | New rule |
|---|---|
| final-decision BR12 (the outcome choice only with a visual Total Reject above 0) | The outcome choice opens when any test has an issue (BR24) |
| final-decision BR14 (a check moves no stock), and the Goods Issue guards of BR14 and BR16 for the units of BR11 | A check with a destructive special test posts its destroyed units (BR11) |
| final-decision BR15–BR17 (samples of Keputusan Akhir lower GOOD; Laporan Kualitas subtracts all samples) | The destroyed units are Goods Issues of the check, already out of the undecided quantity. Keputusan Akhir does not show them; Laporan Kualitas shows them per test and never subtracts them again (BR17) |
| final-decision BR53 (at most 5 photos per decision) | At most 5 photos per test (BR10) |
| lot-inspection BR55 and final-decision BR16 correction guard, for the Goods Issue of BR11 | A correction keeps that Goods Issue (BR19) |
| final-decision BR13 and the quantity guard of "Tolak seluruh lot" (a lot that lost goods to a Goods Issue answers 422) | Destroyed units of special tests do not block "Tolak seluruh lot"; the lot ends as REJECT (BR22) |
| lot-inspection BR48 (the REJECT follow-up shows the lines of the decision) | It shows only the lines that make up REJECT (BR13) |

Change 2026-12-22 (no destructive test):

| Rule | New rule |
|---|---|
| BR11, BR12, BR15, BR17, BR19, BR22, BR23 | Go away with the destructive test (BR25, BR27, BR28) |
| BR13 (the lines of a destructive test do not count for REJECT) | The lines of every special test count as Issue Kualitas and REJECT (BR26) |
| BR14, BR16 (destroyed units) | The sorting base is the undecided quantity minus the open issue of BR26. "Its destructive tests destroy new units" goes away; the rest of BR16 stays |
| BR18 (destroyed units in the BA) | The BA shows each special test as before, without a line for destroyed units. Its held quantity is the undecided quantity |
| AC25–AC28, AC31–AC35, AC38–AC42, AC44 | Go away or lose their destructive part. AC46–AC58 replace them |
| AB1, AB2, AB6 (first part), AB8–AB12 | Go away with the Goods Issue of a check. AB13–AB15 replace them |
| BR13 on lot-inspection BR48 (Purchasing sees only a part of the lines) | Goes away. The follow-up shows the lines of every special test again (BR26) |
| final-decision BR14 exception, final-decision BR15–BR17 change, BR19 and BR22 exceptions of the table above | Go away. The rules of final-decision and lot-inspection apply as written (BR27, BR28) |

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | "Cek Kualitas" holds the visual test (Uji Visual, the check of today) and the tick "Ada uji khusus". The tick shows the special tests. A check without the tick works as today | user 2026-12-21 | form | implemented |
| BR2 | With the tick, a check holds one to three special tests. Without the tick it holds none | user 2026-12-21 (maximum 3) | contract, service, form | implemented |
| BR3 | Each special test has a typed name: required, at most 100 characters, unique in its check (case and outer spaces ignored) | user 2026-12-21 (typed by QC); ASSUMPTION A4 (length, unique) | contract, DB constraint, form | implemented |
| BR4 | A special test counts defects only. It has a Total Issue (0 says "no defect") and baris issue whose numbers are whole and above 0 and add up to it, at most n unit. Each line has a reason and photos as the visual lines (lot-inspection BR45, final-decision BR10) | user 2026-12-21 ("hanya hitung cacat") | contract, service, form | implemented |
| BR5 | Each special test has its own plan: one sampling standard version at its default level, computed as the visual plan (sampling-standard BR7, BR8, BR10, BR11, BR13), and bound to the save by its own plan key | user 2026-12-21 (standard from Standar Sampling) | service | implemented |
| BR6 | A publisher marks at most one `PUBLISHED` version as "Default Uji Khusus". The mark can sit on the visual default too. The mark moves; it has no clear action. The first mark asks a confirmation, because ERP cannot go back to "no Default Uji Khusus". An archive of the marked version is refused | user 2026-12-21 (needs a default, same permission); ASSUMPTION A6 | service, DB constraint, page | implemented |
| BR7 | A new special test starts with the Default Uji Khusus. A user with `qc:incoming:sampling-choose` picks another `PUBLISHED` version with a reason, per test. Without a Default Uji Khusus, only that user can add a special test, and each test needs a chosen version | user 2026-12-21 (same permission as today); ASSUMPTION A1 | service, form | implemented |
| BR8 | Only a lot with a Rencana Sampling can have a special test | ASSUMPTION A2 (`docs/product-context.md` → Rencana Sampling) | service, form | implemented |
| BR9 | The recommendation is "HOLD" when the visual Jumlah cacat or the Jumlah cacat of any special test is at or above its Re. Otherwise it is "Terima". The deviation reason of lot-inspection BR40 and final-decision BR12 follows this recommendation | proposal 2026-12-21, not refused; ASSUMPTION A3 | pure function, service, form | implemented |
| BR10 | Each test has at most 5 photos: the visual test 5, and each special test 5. A quality Hold needs a photo on each baris issue of every test (final-decision BR50) | user 2026-12-21 (5 per test) | contract, service, form | implemented |
| BR11 | A special test with the tick "Uji merusak sampel" destroys its n unit. The save of the check posts them as one `CONSUMPTION` Goods Issue with purpose `SAMPLING` from the undecided quantity in Gudang QC, for every outcome. The server computes the quantity. `qc:incoming:decide` is enough | user 2026-12-21 (deduct at the check; posted with the decide permission); SAP sample destroyed | service, DB constraint | implemented |
| BR12 | The tick "Uji merusak sampel" is refused when the lot's stock is in the destination warehouse (`stock_place = DESTINATION`, older lots), when the lot is not counted yet, or when the test's plan is a full inspection. A lot in Gudang QC, `DIRECT` included, can have a destructive test. The form shows the reason under the tick | user 2026-12-21 (small lot, count first, stock place); final-decision BR28 (stock steps wait for the count) | service, form | implemented |
| BR13 | Each test takes its own units. REJECT and the sorting base count the lines of the visual test and of the special tests without "Uji merusak sampel", once, on the decision that took the sample. The lines of a destructive test count only for its Jumlah cacat, the recommendation, and the BA. The REJECT follow-up of Purchasing shows only the lines that make up REJECT | user 2026-12-21 (separate units per test) | pure function, service | implemented |
| BR14 | The sorting base ("Hasil sortir", Diperiksa) is the undecided quantity minus the open issue of BR13. Destroyed units are already out of the undecided quantity | user 2026-12-21 (sorting uses the available pcs); `decision-calculation.ts:111-117` | pure function | implemented |
| BR15 | The Hold follow-up keeps Release, "Tolak seluruh lot", "Mulai Cek N", and sorting. When a destructive test reached its Re, it shows the hint "Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini" | user 2026-12-21 ("tetap tampil") | form | implemented |
| BR16 | A saved check that takes a new sample (after Cek ulang, or "Mulai Cek N" with a new plan key) has its own special tests. The form starts them empty: it does not copy the special tests or the destructive tick of the earlier check. Its destructive tests destroy new units at the save. A later decision that reuses the first sample (lot-inspection BR44) shows the stored special tests and destroys nothing | `incoming.decision.service.ts:227,245-254`; physical fact | service, form | implemented |
| BR17 | The destroyed units are Goods Issues of the check, not samples of Keputusan Akhir. Keputusan Akhir shows no line for them; the Goods Issue list and Riwayat show them. GOOD is the undecided quantity minus REJECT minus the samples that Keputusan Akhir adds; the destroyed units are never subtracted again. Laporan Kualitas shows each special test with its destroyed units and does not subtract them from GOOD | user 2026-12-21 (Goods Issue at the check, not a sample of Keputusan Akhir) | pure function, form, print | implemented |
| BR18 | The BA of a quality HOLD shows each special test (name, version, n unit, Ac / Re, Jumlah cacat, baris issue, photos) and the destroyed units as part of the claim. Its held quantity is the undecided quantity after the destroyed units left | user 2026-12-21 (BA records the destroyed units) | service, print | implemented |
| BR19 | A correction of a check keeps the Goods Issue of its destroyed units, and is not refused because of it | user 2026-12-21 (Goods Issue stays) | service | implemented |
| BR20 | The special tests of a saved check never change (S13). "Riwayat" and Laporan Kualitas show them; a later change of a default or a version does not change them | S13; sampling-standard-simplify BR12; ASSUMPTION A5 (Laporan Kualitas) | service, DB constraint, print | implemented |
| BR21 | The n unit of the visual test and of every special test add up to at most the undecided quantity. Otherwise the save is refused, and QC removes a test or picks a version with a smaller n | user 2026-12-21 (refuse, pick another standard) | service, form | implemented |
| BR22 | After destroyed units left, "Tolak seluruh lot" stays available. It rejects the whole undecided rest, and the lot ends as REJECT. The lot carries the quantity of its posted special-test Goods Issues. The reject and status rules ("Tolak seluruh lot", the lot status) compare with the accepted quantity minus it; the count comparison keeps the accepted quantity, so the destroyed units never show as Issue Kuantitas. The BA of the Hold names the destroyed units for the claim | user 2026-12-21 (BA records the destroyed units); follows BR11 | pure function, service, DB constraint | implemented |
| BR23 | A destructive Goods Issue can be reversed only while the lot has an undecided quantity and no final decision or "Tolak seluruh lot". After that the reversal is refused | review r1 F28; S13 (downstream documents stay valid) | service | implemented |
| BR24 | The outcome choice (Cek ulang, Hold, Release) opens when the visual test or any special test has an issue. Without any issue the check is a Release | user 2026-12-21 (choice with any issue) | contract, service, form | implemented |
| BR25 | A special test has no tick "Uji merusak sampel". It follows the rules of the visual test for its sample, issue lines, photos, and Ac / Re | user 2026-12-22 ("uji merusak sampel gausah, terapkan aja sama seperti uji kualitas visual") | contract, form | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| BR26 | The issue lines of every special test count as Issue Kualitas and make up REJECT, once, on the decision that took the sample. The Purchasing REJECT follow-up shows them with their photos | user 2026-12-22 (defects count as the visual test) | pure function, service | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| BR27 | A quality check posts no Goods Issue and moves no stock, for every outcome. So "Tolak seluruh lot", the correction, and the lot status follow final-decision and lot-inspection without an exception | user 2026-12-22 (no stock leaves at Cek Kualitas); final-decision BR14 | service, DB constraint | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| BR28 | Units that a test destroyed are recorded in Keputusan Akhir as a sample (final-decision BR16) | user 2026-12-22 (existing feature, no new code) | form (existing) | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| BR29 | The columns, constraints, and triggers of the destructive test leave the database. The migration stops without any change when a destructive test, a Goods Issue of a test, or a lot with `special_sample_qty` above 0 exists | user 2026-12-22 (remove down to the database; guard) | migration | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| BR30 | A request that still sends the tick is refused, and nothing is saved. An entry that the device kept with the tick opens as a normal special test | ASSUMPTION A7 | contract, form | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| BR31 | "Sortir 100%" treats every special test as the visual test. The warning of a destructive test, its required reason, and its destroyed units go away from the check, the move of a Hold, and "Cek ulang". The block "Lot sudah disortir" of a Goods Issue stays | user 2026-12-23 (remove the destructive parts of "Sortir 100%" too) | pure function, service, form | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |

## Acceptance criteria

Data of the examples: lot L1 of 1.000 `PCS`, counted, in Gudang QC (`stock_place QC_WAREHOUSE`), with a plan. Every version has full-inspection limit
0. The visual default "Umum AQL 4,0" (level II) gives n 80, Ac 7 / Re 8. The Default Uji Khusus "Uji Khusus AQL 1,0" (level S2) gives
n 13, Ac 0 / Re 1. "Kritis AQL 0,65" (level S2) gives n 20, Ac 0 / Re 1. Values from `sampling-iso.shared.ts:92`.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given L1, when QC opens "Cek Kualitas", then it shows the visual test and "Ada uji khusus" unticked, and no special test | Incoming detail → Cek Kualitas | FE UI test |
| AC2 | BR1, BR2, BR7 | Given L1, when QC ticks "Ada uji khusus", then one special test shows with "Uji Khusus AQL 1,0", 13 pcs, Diterima 0, Ditahan 1 or more | Cek Kualitas | FE UI test |
| AC3 | BR2 | Given three special tests, when QC looks for "Tambah Uji Khusus", then it is off with the hint "Paling banyak 3 uji khusus" | Cek Kualitas | FE UI test |
| AC4 | BR2 | Given a request with four special tests, when it is sent, then it is refused and nothing is saved | - | API test |
| AC5 | BR2 | Given "Ada uji khusus" ticked and every card removed, when QC saves, then the form refuses with "Tambahkan minimal satu uji khusus". A request with an empty `special_tests` array is refused | Cek Kualitas | FE logic test + API test |
| AC6 | BR3 | Given two special tests named "Uji Bocor" and " uji bocor ", when QC saves, then the save is refused with "Nama uji sudah dipakai" on the second | Cek Kualitas | API test + FE logic test |
| AC7 | BR3 | Given a special test with an empty name, when QC saves, then it is refused with "Nama uji wajib diisi" | Cek Kualitas | FE logic test + API test |
| AC8 | BR4 | Given a special test without a Total Issue, when QC saves, then it is refused. With Total Issue 0 and no line it saves | Cek Kualitas | API test |
| AC9 | BR4 | Given a special test of 13 pcs with Total Issue 14, when QC saves, then it is refused, because Jumlah cacat is at most n unit | Cek Kualitas | API test |
| AC10 | BR5 | Given QC opened the check and ticked "Ada uji khusus" with the Default Uji Khusus, and a publisher then moves the mark, when QC saves, then the save is refused with the plan-changed conflict and "Tampilkan Rencana Terbaru" | Cek Kualitas | API test |
| AC11 | BR6 | Given "Kritis AQL 0,65" `PUBLISHED`, when a publisher marks it "Default Uji Khusus", then it holds the mark and "Uji Khusus AQL 1,0" loses it | Standar Sampling | API test |
| AC12 | BR6 | Given a user without `qc:sampling-standard:publish`, when the user marks a version "Default Uji Khusus", then it is refused with 403 | - | API test |
| AC13 | BR6 | Given "Uji Khusus AQL 1,0" marked, when a publisher archives it, then the archive is refused | Standar Sampling | API test |
| AC14 | BR6 | Given a draft version, when a publisher marks it "Default Uji Khusus", then it is refused | - | API test |
| AC15 | BR7 | Given a user with `qc:incoming:sampling-choose`, when the user picks "Kritis AQL 0,65" for a special test with the reason "Botol kaca baru", then the test shows 20 pcs, Ac 0 / Re 1, and the save stores the version and the reason | Cek Kualitas | API test + FE UI test |
| AC16 | BR7 | Given a user without `qc:incoming:sampling-choose`, when the request names another version for a special test, then it is refused and nothing is saved | - | API test |
| AC17 | BR7 | Given no Default Uji Khusus and a user without `qc:incoming:sampling-choose`, when the user opens the check, then "Ada uji khusus" is off with the hint "Belum ada standar default uji khusus" | Cek Kualitas | FE UI test |
| AC18 | BR8 | Given a `KG` lot without a plan, when QC opens the check, then "Ada uji khusus" does not show, and a request with a special test is refused | Cek Kualitas | API test + FE UI test |
| AC19 | BR9 | Given visual Jumlah cacat 3 and a special test with Jumlah cacat 1, when QC looks at the recommendation, then it is "HOLD" and names the special test | Cek Kualitas | shared unit test + FE UI test |
| AC20 | BR9 | Given visual Jumlah cacat 3 and a special test with Total Issue 0, when QC chooses Release, then it saves without a deviation reason | Cek Kualitas | API test |
| AC21 | BR9 | Given the recommendation "HOLD" of AC19, when QC chooses Release without a reason, then it is refused; with a reason it saves | Cek Kualitas | API test |
| AC22 | BR10 | Given the visual test with 5 photos and a special test with 5 photos, when QC saves, then the save succeeds | Cek Kualitas | API test |
| AC23 | BR10 | Given a special test with 6 photos over two lines, when QC saves, then it is refused before any file is stored, and the form shows "Paling banyak 5 foto per uji" | Cek Kualitas | API test + FE logic test |
| AC24 | BR10 | Given Hold chosen and a special-test baris issue without a photo, when QC saves, then the line shows "Foto wajib untuk Hold" and nothing is sent | Cek Kualitas | FE logic test + API test |
| AC25 | BR11 | Given L1 with 1.000 undecided and a destructive special test of 13 pcs, when QC saves "Cek ulang", then one Goods Issue `SAMPLING` of 13 exists and the lot has 987 undecided | Cek Kualitas | API test |
| AC26 | BR11 | Given the request of AC25 with a quantity field for the destroyed units, when it is sent, then the request is refused and nothing is posted | - | API test |
| AC27 | BR11 | Given a QC user with `qc:incoming:decide` and without `qc:issue` write, when the user saves AC25, then the save succeeds | - | API test |
| AC28 | BR12 | Given a counted lot of 10 pcs and "Uji Khusus AQL 1,0" (cell n 13, so the plan is a full inspection of 10), when QC opens the card, then "Uji merusak sampel" is off with "Uji merusak tidak bisa dipakai pada pemeriksaan penuh". A request with `destructive: true` is refused with `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` (BR12 is checked before BR21) | Cek Kualitas | FE UI test + API test |
| AC29 | BR21 | Given a counted lot of 30 pcs, the visual test (AQL 4,0 level II: 13 pcs) and two special tests of 13 pcs (39 in all), when QC saves, then it is refused with "Jumlah sampel semua uji melebihi sisa lot". With one special test (26) it saves | Cek Kualitas | API test + FE logic test |
| AC30 | BR13 | Given visual baris issue 3 and a non-destructive special test with baris issue 2, when Kepala QC opens Keputusan Akhir after a Release, then Issue Kualitas is 5 | Keputusan Akhir | API test + shared unit test |
| AC31 | BR13, BR17 | Given visual baris issue 3 and a destructive special test of 13 pcs with baris issue 1, saved as Release with a reason, when Kepala QC opens Keputusan Akhir, then Issue Kualitas is 3, Issue Kuantitas is 0, Good is 984, and no "Sampel uji khusus" line shows. The Goods Issue of 13 shows in the Goods Issue list and in Riwayat | Keputusan Akhir, Goods Issue list | API test + FE UI test |
| AC32 | BR14, BR15, BR18 | Given L1, visual baris issue 3 and the destructive test "Uji Bocor" (13 pcs) with baris issue 1, each line with a photo, when QC saves Hold, then the decision has a BA number, held 987, and a Goods Issue of 13. When Kepala QC opens the follow-up, "Hasil sortir" shows Diperiksa 984, the hint of BR15, and sorting stays available | Cek Kualitas (follow-up) | API test + FE UI test |
| AC33 | BR16 | Given the HOLD of AC32, when QC starts "Mulai Cek 2", then the form shows no special test. When QC adds the same destructive test and saves, then a new Goods Issue of 13 exists and the lot has 974 undecided | Cek Kualitas | API test + FE UI test |
| AC34 | BR18 | Given the HOLD of AC32, when QC prints the BA, then it shows held 987, the special test with its version, 13 pcs, Ac 0 / Re 1, Jumlah cacat 1, its line with the photo, and "Unit rusak karena uji: 13 pcs" | BA print | FE logic test + visual |
| AC35 | BR19 | Given the check of AC25, when a user with `qc:incoming:correct` corrects it with a reason, then the correction succeeds, the Goods Issue of 13 stays `POSTED`, the lot has 987 undecided, and Riwayat shows "Goods Issue uji khusus tetap keluar: 13 Pcs" | Riwayat | API test |
| AC36 | BR20 | Given the check of AC15 saved as Release and its Keputusan Akhir saved, when a publisher later archives "Kritis AQL 0,65" and marks another Default Uji Khusus, then "Riwayat" and Laporan Kualitas still show "Kritis AQL 0,65", 20 pcs, Ac 0 / Re 1 | Riwayat, Laporan Kualitas | API test + FE logic test |
| AC37 | BR1 | Given L1, when QC saves a check without the tick, then it saves as today: no special test, no Goods Issue, the visual plan key only | Cek Kualitas | API test |
| AC38 | BR12 | Given a lot that is not counted yet, when QC opens the card, then "Uji merusak sampel" is off with "Selesaikan Cek Kuantitas dulu". A request with `destructive: true` is refused | Cek Kualitas | FE UI test + API test |
| AC39 | BR12 | Given an older lot whose stock is in the destination warehouse, when QC opens the card, then "Uji merusak sampel" is off with "Uji merusak tidak bisa dipakai: stok lot sudah di gudang tujuan", and a request with `destructive: true` is refused; a non-destructive special test saves. Given a `DIRECT` lot in Gudang QC, a destructive test saves and posts its Goods Issue from HOLD | Cek Kualitas | FE UI test + API test |
| AC40 | BR16 | Given the HOLD of AC32, when Kepala QC saves a Release from the follow-up without a new check, then no Goods Issue is added and the lot keeps 987 undecided | Cek Kualitas (follow-up) | API test |
| AC41 | BR22 | Given the HOLD of AC32, when Kepala QC chooses "Tolak seluruh lot", then REJECT is 987, the lot status is REJECT (987 + 13 = 1.000), and the BA still shows "Unit rusak karena uji: 13 pcs". Given the check of AC25 corrected (AC35) and a new HOLD, "Tolak seluruh lot" still compares with 1.000 − 13 | Cek Kualitas (follow-up) | API test + shared unit test |
| AC42 | BR23 | Given the check of AC25 and no final decision, when a user with `qc:issue:reverse` reverses its Goods Issue, then the lot has 1.000 undecided. Given the final decision of L1 saved, the same reversal is refused | Goods Issue detail | API test |
| AC43 | BR24 | Given visual Total Issue 0 and a special test with Jumlah cacat 1, when QC opens the outcome, then Cek ulang, Hold, and Release show; Release needs a reason against "HOLD" | Cek Kualitas | FE UI test + API test |
| AC44 | BR13 | Given the lot of AC31 decided with REJECT 3, when Purchasing opens its REJECT follow-up, then it shows the 3 visual lines and their photos, not the line of the destructive test | Purchasing follow-up | API test |
| AC45 | BR6 | Given no version with the mark, when a publisher clicks "Jadikan Default Uji Khusus", then a confirmation says the mark can move but cannot be removed, with the buttons "Jadikan Default Uji Khusus" and "Batal"; after the first button the mark is set. Given another version holds the mark, the same click asks nothing | Standar Sampling | FE UI test |

Change 2026-12-22 (no destructive test), with the data above:

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC46 | BR25 | Given L1, when QC ticks "Ada uji khusus", then the card has no "Uji merusak sampel". Its name, standard, Total Issue, lines, and photos are as before | Cek Kualitas | FE UI test |
| AC47 | BR26 | Given visual issue lines of 3 and the special test "Uji Bocor" (13 pcs) with an issue line of 1, saved as Release with a reason, when Kepala QC opens Keputusan Akhir, then Issue Kualitas is 4 and Good is 996 | Keputusan Akhir | shared unit test, API test |
| AC48 | BR27 | Given L1, when QC saves a check with a special test as Cek ulang, Hold, or Release, then no Goods Issue exists and the lot has 1.000 undecided | Cek Kualitas | API test |
| AC49 | BR26, BR27 | Given visual issue lines of 3 and a special-test line of 1, saved as Hold with a photo per line, when Kepala QC opens the follow-up and chooses Release, then "Hasil sortir" shows Diperiksa 996 without the hint about a destructive test | Cek Kualitas (follow-up) | API test, FE UI test |
| AC50 | BR27 | Given the Hold of AC49, when Kepala QC chooses "Tolak seluruh lot", then REJECT is 1.000 and the lot status is REJECT | Cek Kualitas (follow-up) | API test |
| AC51 | BR25, BR27 | Given the Hold of AC49, when QC prints the BA, then it shows held 1.000 and the special test with its version, 13 pcs, Ac 0 / Re 1, and its line, without "Unit rusak karena uji". Laporan Kualitas and Riwayat show no destroyed units | BA, Laporan Kualitas, Riwayat | FE logic test, FE UI test |
| AC52 | BR26 | Given the lot of AC47 decided with REJECT 4, when Purchasing opens its REJECT follow-up, then it shows the 3 visual lines and the line of "Uji Bocor" with their photos | Purchasing follow-up | API test |
| AC53 | BR28 | Given the lot of AC47 with 12 destroyed units without a defect, when Kepala QC adds a sample of 12 with the reason "Uji Bocor", then Total Good is 984 and one Goods Issue `SAMPLING` of 12 exists | Keputusan Akhir | API test (existing sample test, with a special test) |
| AC54 | BR29 | Given a database without destructive data, when the migration runs, then the three columns are gone and every other special test stays the same. Given one destructive test, then the migration fails and changes nothing | - | migration test |
| AC55 | BR31 | Given L1, visual issue lines of 3, and the special test "Uji Bocor" with an issue line of 1 at its Re 1, each line with a photo, when QC saves "Sortir 100%" without a reason, then it saves. No warning shows, no Goods Issue exists, the BA holds 1.000, and the rest to sort is 996 | Cek Kualitas | shared unit test, API test, FE UI test |
| AC56 | BR31 | Given the plain Hold of AC49, when Kepala QC moves it to "Sortir 100%" without a reason, then the move saves, and no warning shows | Cek Kualitas (follow-up) | API test, FE UI test |
| AC57 | BR31 | Given a lot of a `COUNT` or `LEGACY` Incoming with a Goods Issue that took undecided units, and an active sort result, when a user with `qc:issue:reverse` opens that Goods Issue, then "Balik Pengeluaran" is off with "Lot sudah disortir. Koreksi hasil sortir dulu.", and a direct reversal is refused | Goods Issue detail | API test, FE UI test (existing) |
| AC58 | BR30 | Given the device kept an entry with visual lines and the special test "Uji Bocor" with the old tick, when QC opens "Cek Kualitas", then every visual and special-test entry is back, without the tick, and it saves. Given a direct request with `destructive`, also with the value false, then it is refused and nothing is saved | Cek Kualitas | FE logic test, API test |

QA scope: report needed: black box AC1–AC45, white box BR1–BR24.

Change 2026-12-22 (no destructive test): report needed: black box AC46–AC53 and AC55–AC58, white box BR25–BR31, plus the re-run of AC1–AC24, AC29, AC30, AC36,
AC37, AC43, and AC45. The migration test covers AC54.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered destroyed quantity | The client sends a destroyed quantity or a Goods Issue line for a special test | Refused (strict object); the server alone posts n unit of the stored plan | BR11, S10 | API test | implemented |
| AB2 | Double submit | The same check with a destructive test sent twice, or in parallel, with one `idempotency_key` | One decision and one Goods Issue per destructive test; the replay returns the first result. The same key with another body is refused | BR11, S11 | API test | implemented |
| AB3 | Version without the right | A user without `qc:incoming:sampling-choose` names a version for a special test | 403; no decision, no Goods Issue | BR7 | API test | implemented |
| AB4 | Cross-scope lot | A user without the PO category grant saves a check with a special test | 403 `FORBIDDEN`, as the decision today (`qc.shared.ts:75-79`); nothing saved | S05, S09 | API test | implemented |
| AB5 | Photo flood | A special test with more than 5 photos, or more than 3 tests | Refused before any file is stored | BR2, BR10, S19 | API test | implemented |
| AB6 | Whole lot destroyed | Destructive tests on a full-inspection plan, or samples above the undecided quantity | Refused; no Goods Issue | BR12, BR21, D14 | API test | implemented |
| AB12 | Forged special balance | A direct write links a Goods Issue to a non-destructive test, changes the condition of its item or adds a second item, inserts a lot with `special_sample_qty` above 0, posts a special-test Goods Issue without raising the balance, or raises `special_sample_qty` without a posted special-test Goods Issue, to reach REJECT | Refused at commit by the deferred triggers | BR22, D13 | migration test | implemented |
| AB7 | Stale plan | The Default Uji Khusus moves between open and save | Refused with the plan-changed conflict; nothing is posted | BR5 | API test | implemented |
| AB8 | Correction to recover stock | QC corrects a destructive check to get the destroyed units back | The correction keeps the Goods Issue; undecided stays lower | BR19, S13 | API test | implemented |
| AB9 | Concurrent Goods Issue | A manual Goods Issue and a destructive check on the same lot at once | The lot lock serializes them; `hold_qty` never goes below 0 | BR11, D12–D14 | API test | implemented |
| AB10 | Late reversal | A user reverses a destructive Goods Issue after Keputusan Akhir or `Penyerahan` to add units back | Refused; the lot, its batch, and downstream documents stay | BR23, S13 | API test | implemented |
| AB11 | Claim inflation | The destructive lines reach the Purchasing REJECT follow-up | Only the lines that make up REJECT show | BR13 | API test | implemented |
| AB13 | Forged tick | An old tab or a direct request sends the tick of a destructive test, to take units out of the lot | 422; no decision and no Goods Issue | BR30, S10 | API test | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| AB14 | Double submit | The same check with a special test sent twice, or in parallel, with one `idempotency_key` | One decision; the replay gives the first answer, also for a check without a special test that was saved before this change | S11 | API test | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |
| AB15 | Data loss by the migration | The migration runs on a database with a destructive test | It fails before the first change; the data stays | BR29, D11 | migration test | planned (docs/plans/2026-12-22-qc-no-destructive-test.md) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Every contract change is additive; new response fields are optional; the photo link shape stays | stored results replay with the old shape; old clients parse the links |
| D11 | Special tests and their Goods Issues are never deleted; a Goods Issue is reversed by the existing reversal, only while the lot is undecided | S13; BR19, BR23 |
| D12–D14 | The destructive Goods Issue posts under the lot lock of the decision, in the same transaction; a deferred constraint trigger checks the test ↔ Goods Issue match at commit | AB9; `hold_qty` never below 0 |
| S05 | A missing PO category grant answers 403, as the decision today | `qc.shared.ts:75-79` |
| S10 | The destroyed quantity comes from the stored plan; the request cannot carry it | AB1 |
| S11 | The request hash adds `special_tests` only when present; the Goods Issues share the parent key of the decision | an old retry keeps its hash; AB2 |
| S13 | Special test rows are frozen; a correction writes a correction row | BR20 |
| S19 | Photo counts are checked before any upload | AB5 |
| DS-F04 | Cek Kualitas stays a dialog with stacked sections (known deviation) | user 2026-12-21; lot-inspection DEC21 |
| DS-M03 | The first "Jadikan Default Uji Khusus" asks a confirmation; a move of the mark does not | BR6 |

Change 2026-12-22 (no destructive test). These rows replace the rows of the same rule above:

| Rule | Decision | Reason |
|---|---|---|
| H06 | The contract loses fields and two error codes. This is a breaking change | accepted: the feature is not deployed, and both apps change in one release |
| D11 | Special tests are never deleted. The migration deletes no row; it stops when destructive data exists | BR29, AB15 |
| D12–D14 | A check writes no Goods Issue. The deferred match and balance triggers go away. The lot lock and the replay lookups stay | BR27 |
| S10 | The strict request refuses the old tick. No destroyed quantity exists | BR30, AB13 |
| S11 | The hash adds `special_tests` only when present. The refusal of the old tick is a parse error, before the replay lookup | AB14 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-21 |
| C2 | Actors, permissions, scope | Clear | user 2026-12-21 (same keys); `permissions.ts:197,209` |
| C3 | Scope and non-goals | Clear | user 2026-12-21; issue #1028 |
| C4 | Rules and examples | Clear | BR1–BR24, AC1–AC45 |
| C5 | Data, lifecycle, delete strategy | Clear | S13; `schema.prisma:4150-4183` (rows never change); BR19 |
| C6 | States and transitions | Clear | outcomes unchanged (final-decision BR12, BR13); BR16 |
| C7 | UX flow and list mode | Clear | screens: Cek Kualitas, Keputusan Akhir, BA, Standar Sampling; no new list (list mode N/A). Layout in `ui.md` (design) |
| C8 | Edge, failure, and abuse cases | Clear | BR12, BR16, BR19, BR21–BR23; AB1–AB12 |
| C9 | Integrations and background work | Clear | photos use the existing S3 path; no job; the integration API does not read decisions |
| C10 | Non-functional, privacy, compliance | Clear | 3 tests, 5 photos per test (parse limit 30 holds 20), checked before upload (S19); audit as the decision; stock invariant AB9 |
| C11 | Impact on modules and the contract | Clear | Codebase findings; `@erp/shared` decision and standard DTOs; `purchase` REJECT follow-up |
| C12 | Terminology | Clear | new terms from the user: Uji Visual, Uji Khusus, Uji merusak sampel, Default Uji Khusus. a plan task adds them to `docs/product-context.md` (not a planning path) |
| C13 | Completion signal | Clear | AC1–AC45 |

Change 2026-12-22 (no destructive test):

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-22 |
| C2 | Actors, permissions, scope | Clear | no new key; the reversal of a destructive Goods Issue goes away |
| C3 | Scope and non-goals | Clear | user 2026-12-22 |
| C4 | Rules and examples | Clear | BR25–BR31, AC46–AC58 |
| C5 | Data, lifecycle, delete strategy | Clear | BR29; not deployed, so no data on production or staging (user 2026-12-23) |
| C6 | States and transitions | Clear | outcomes unchanged; "Tolak seluruh lot" without an exception (BR27) |
| C7 | UX flow and list mode | Clear | the tick, its hints, and the destroyed-units lines go away; no new screen |
| C8 | Edge, failure, and abuse cases | Clear | AC54, AB13–AB15 |
| C9 | Integrations and background work | N/A | none |
| C10 | Non-functional, privacy, compliance | Clear | stock moves once, at Keputusan Akhir (BR27, BR28) |
| C11 | Impact on modules and the contract | Clear | Codebase findings; `@erp/shared` decision DTOs; `purchase` REJECT follow-up |
| C12 | Terminology | Clear | the terms "Uji merusak sampel" and the REJECT part of "Uji Khusus" leave `docs/product-context.md` in a plan task |
| C13 | Completion signal | Clear | AC46–AC58 |

## Clarifications

### Session 2026-12-21

- Q: What is a special test? → A: a second test next to the visual test, with another standard from Standar Sampling, shown by the tick "Ada uji khusus" (user)
- Q: Defect count or measured values? → A: defect count only; QC types the test (user)
- Q: Test name typed by QC? → A: yes (user)
- Q: How many special tests per lot? → A: a list, at most 3 (user, recommended)
- Q: A default standard for the special test, and who chooses? → A: yes, a default; the same permissions as today (user)
- Q: Best practice for a destructive test? → A: a tick "Uji merusak sampel"; the units leave the lot (user, after SAP QM practice)
- Q: When do destroyed units leave the lot? → A: at the save of Cek Kualitas (user). Changed later the same day: not shown in Keputusan Akhir (below)
- Q: Permission for that Goods Issue? → A: automatic with `qc:incoming:decide`; the server computes it (user)
- Q: Correction of a check with destroyed units? → A: the Goods Issue stays (user)
- Q: Destructive test on a small lot or a full inspection? → A: refused (user)
- Q: Sample units and REJECT? → A: separate units per test; issue of a non-destructive test goes to REJECT; issue of a destructive test only to the recommendation and the BA (user, after SAP QM practice)
- Q: Sorting with a destructive test? → A: sorting stays; the base is the available pcs (user)
- Q: Photo cap? → A: 5 per test (user)
- Q: "Tolak seluruh lot" and destroyed units? → A: the BA records them for the claim (user)
- Q: Who decides that an item needs a special test? → A: QC per lot now (option B); a flag per RM item later, issue #1028 (user)
### Session 2026-12-21 (design)

- Q: Layout of the special tests in Cek Kualitas? → A: the dialog with stacked sections, a recorded DS-F04 deviation (user)
- Decision (design, no question): the mark "Default Uji Khusus" moves between versions and has no clear action, as the visual default
- Decision (design, no question): approach A of `data.md` (additive table), because no stored row changes

### Session 2026-12-21 (DESIGN review r1)

- Q: Destructive test before the count? → A: no; wait for Cek Kuantitas (user)
- Q: Destructive test on a `DIRECT` lot? → A: refused; a non-destructive special test stays allowed (user). Corrected in r2: the question
  said that a `DIRECT` lot has its goods in the destination warehouse, which is wrong for new lots (L605)
- Q (r2): refuse by `DIRECT` or by the stock place? → A: refuse only when the lot's stock is in the destination warehouse; every lot in
  Gudang QC, `DIRECT` included, can have a destructive test (user)
- Q: Samples of all tests above the lot? → A: refused; pick another standard (user)
- Q: Outcome choice when only a special test has an issue? → A: the choice opens with an issue in any test (user)
- Q (user iteration): the units of a special test go to a Goods Issue, not to a sample of Keputusan Akhir? → A: the Goods Issue at the save of Cek Kualitas stays; Keputusan Akhir shows no "Sampel uji khusus" line; the Goods Issue list and Riwayat show the units (user)
- Decision (design, from the BA answer): "Tolak seluruh lot" after destroyed units rejects the whole undecided rest; the lot ends as REJECT (BR22)
- Decision (design, review F28): a destructive Goods Issue is reversed only while the lot is undecided (BR23)
- Decision (design, review F29): the first mark "Default Uji Khusus" asks a confirmation (BR6)

### Assumptions accepted at Ready

- ASSUMPTION A1: without a Default Uji Khusus, only a user with `qc:incoming:sampling-choose` can add a special test → BR7
- ASSUMPTION A2: a special test needs a Rencana Sampling (`PCS` lot) → BR8
- ASSUMPTION A3: the recommendation is HOLD when any test reaches its Re → BR9
- ASSUMPTION A4: the test name is at most 100 characters and unique in its check → BR3
- ASSUMPTION A5: Laporan Kualitas shows the special tests → BR20
- ASSUMPTION A6: the Default Uji Khusus can be the visual default version too → BR6

### Session 2026-12-22 (no destructive test)

- Q: What happens to "Uji merusak sampel"? → A: "uji merusak sampel gausah (terapkan aja sama seperti uji kualitas visual). jadi konsepnya masuk
  seperti uji kualitas tambahan gitu" (user)
- Q: Hide it, or remove it down to the database? → A: remove it completely, down to the database, when no such data exists (user, BR29)
- Q: Does a defect of a special test count as REJECT? → A: yes, as the visual test (user, BR26)
- Q: Where are destroyed units recorded? → A: no stock leaves at Cek Kualitas; Keputusan Akhir records them as a sample, the existing feature
  (user, BR27, BR28)
- Q: Does production or staging hold such data? → A: "Belum tahu, saya cek dulu"; the migration also gets a guard (user, BR29)
- Q: Result of the count? → A (2026-12-23): "belum diterapkan saat ini masih jalan dilocalku aja". The feature is not deployed (user, BR29)
- Q: BR25–BR30, A7, and A8 at the Ready stop, and the removal merges before "Sortir 100%"? → A (2026-12-23): "ya" (user)
- Q: Which change merges first, this removal or "Sortir 100%"? → A (2026-12-23): "Sortir 100%" first. This change then removes its
  destructive parts too (user, BR31). This answer replaces the order of the "ya" above
- Design note: the refusal of BR30 is a parse error, so it comes before the replay lookup. A resend from an old tab of a check that has a
  special test answers 422, also when the first send was saved. AB14 covers saved checks without a special test, and new requests. No
  such old tab exists outside local use
- ASSUMPTION A7: a request with the old tick is refused, and an entry that the device kept opens without the tick (BR30)
- ASSUMPTION A8: each test keeps its own units, and their sum stays at most the undecided quantity (BR21, W3)

## Ready

Ready: 2026-12-21, Kujangga (SA), with 20 rules, 36 examples, and the assumptions A1–A6, which the user accepted at the Ready stop.
Reopened: 2026-12-21, by the DESIGN review r1, for BR12, BR13, BR17 and the new BR21–BR24. The user answered the four questions; the
rules now count 24, the examples 45.
Ready: 2026-12-21, Kujangga (SA), again after the reopen, with 24 rules, 45 examples, and A1–A6.

Next: SA writes the `ui.md` requirements (`feature-design` step 6 part A), then the SA hand-off to ARC.

SA hand-off (2026-12-21, Kujangga as SA): part A passed. Every user answer is in the README or `ui.md`; A1–A6 stay as accepted; each
AC is testable; every screen has its Screen flow entry, `Elements` table, and a full permission matrix. Open for ARC: none. The same
holder writes the ARC files in this session (all positions: Kujangga).

Reopened: 2026-12-22, by the user, to remove the destructive test (BR25–BR30, AC46–AC54, AB13–AB15).
Ready: 2026-12-23, Kujangga (SA), for the change 2026-12-22, with the assumptions A7 and A8, which the user accepted.
Extended: 2026-12-23, by the user, with "Sortir 100%" (BR31, AC55–AC57). The DESIGN review r1 added AC58 for BR30.

SA hand-off (2026-12-23, Kujangga as SA): part A passed for the change. Open for ARC: none. The same holder writes the ARC files.

## Open questions

Change 2026-12-22: None. The feature is not deployed, and the user accepted A7 and A8 on 2026-12-23.

Change 2026-12-21: None. The user accepted A1–A6 at the Ready stop on 2026-12-21.
