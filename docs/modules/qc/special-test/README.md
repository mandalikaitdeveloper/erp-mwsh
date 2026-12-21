# QC special test (Uji Khusus)

Status: designed (plan not written yet)
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, `qc/sampling-standard/`, `qc/internal/`; contract `packages/shared/src/qc/incoming/`, `packages/shared/src/qc/sampling-standard/`; frontend `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/sampling-standard/`
Base path: `/api/app/qc`
Plans: none yet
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
- Success signal: AC1–AC36 pass.
- Non-goals:
  - A "Wajib uji khusus" flag per RM item that ticks and locks the checkbox: issue
    [#1028](https://github.com/mandalikaitdeveloper/erp-mwsh/issues/1028) (user 2026-12-21, option B).
  - A master list of test names: the name is typed, as the defect reason is (lot-inspection DEC18).
  - Measured results (mm, gram) and variables sampling (ISO 3951): a special test counts defects only (user 2026-12-21).
  - A shared physical sample between tests (the SAP QM pattern): each test takes its own units (user 2026-12-21).
  - A special test on a lot without a Rencana Sampling (`KG`, plastic roll).
  - Switching rules (normal, tightened, reduced) and double sampling, as in S1.
- Affected modules and data: `qc` Incoming (check request, plan snapshot, defect lines, photos, recommendation, Goods Issue at a check,
  correction, Keputusan Akhir summary, BA print, Laporan Kualitas, lot history), `qc` sampling standard (a second default mark),
  `@erp/shared` (decision request and read DTOs, sampling standard DTOs).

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
- Exists: the dialog files. `incoming-decision-lot.tsx` (199 lines) and `decision-defect-lines.tsx` (216 lines) are the largest. A
  special test section needs its own component to stay under 400 lines (FU advisory).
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

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Publisher of the standard | Move the mark "Default Uji Khusus" to a version (no clear action, as the visual default) | `qc:sampling-standard:publish` (existing) | all | planned |
| QC staff | Add special tests with the Default Uji Khusus, save the check, and so post the destroyed units | `qc:incoming:decide` (existing) | PO category grant, as the decision | planned |
| QC staff, Kepala QC | Pick another version for a special test, with a reason | `qc:incoming:sampling-choose` (existing) | PO category grant | planned |
| Kepala QC | Final decision and Hold follow-up, as today | `qc:incoming:release` (existing) | PO category grant | planned |

No new permission key. A system position passes every permission check. Do not use it to show a 403 or a hidden control.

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
| final-decision BR14 (a check moves no stock), and the Goods Issue guards of BR14 and BR16 for the units of BR11 | A check with a destructive special test posts its destroyed units (BR11) |
| final-decision BR53 (at most 5 photos per decision) | At most 5 photos per test (BR10) |
| lot-inspection BR55 and final-decision BR16 correction guard, for the Goods Issue of BR11 | A correction keeps that Goods Issue (BR19) |

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | "Cek Kualitas" holds the visual test (Uji Visual, the check of today) and the tick "Ada uji khusus". The tick shows the special tests | user 2026-12-21 | form | planned |
| BR2 | With the tick, a check holds one to three special tests. Without the tick it holds none | user 2026-12-21 (maximum 3) | contract, service, form | planned |
| BR3 | Each special test has a typed name: required, at most 100 characters, unique in its check (case and outer spaces ignored) | user 2026-12-21 (typed by QC); ASSUMPTION A4 (length, unique) | contract, form | planned |
| BR4 | A special test counts defects only: its baris issue and Jumlah cacat follow lot-inspection BR36 and BR45 and final-decision BR10, in its own sample | user 2026-12-21 ("hanya hitung cacat") | contract, service, form | planned |
| BR5 | Each special test has its own plan: one sampling standard version at its default level, computed as the visual plan (sampling-standard BR7, BR8, BR10, BR11, BR13), and bound to the save by its own plan key | user 2026-12-21 (standard from Standar Sampling) | service | planned |
| BR6 | A publisher marks at most one `PUBLISHED` version as "Default Uji Khusus". The mark can sit on the visual default too. An archive of the marked version is refused | user 2026-12-21 (needs a default, same permission); ASSUMPTION A6 | service, DB constraint | planned |
| BR7 | A new special test starts with the Default Uji Khusus. A user with `qc:incoming:sampling-choose` picks another `PUBLISHED` version with a reason. Without a Default Uji Khusus, only that user can add a special test | user 2026-12-21 (same permission as today); ASSUMPTION A1 | service, form | planned |
| BR8 | Only a lot with a Rencana Sampling can have a special test | ASSUMPTION A2 (`docs/product-context.md` → Rencana Sampling) | service, form | planned |
| BR9 | The recommendation is "HOLD" when the visual Jumlah cacat or the Jumlah cacat of any special test is at or above its Re. Otherwise it is "Terima". The deviation reason of lot-inspection BR40 and final-decision BR12 follows this recommendation | proposal 2026-12-21, not refused; ASSUMPTION A3 | pure function, service, form | planned |
| BR10 | Each test has at most 5 photos: the visual test 5, and each special test 5. A quality Hold needs a photo on each baris issue of every test (final-decision BR50) | user 2026-12-21 (5 per test) | contract, service, form | planned |
| BR11 | A special test with the tick "Uji merusak sampel" destroys its n unit. The save of the check posts them as one `CONSUMPTION` Goods Issue with purpose `SAMPLING` from the undecided quantity, for every outcome. The server computes the quantity. `qc:incoming:decide` is enough | user 2026-12-21 (deduct at the check; posted with the decide permission); SAP sample destroyed | service | planned |
| BR12 | The tick "Uji merusak sampel" is refused when the test's plan is a full inspection, or when the destroyed units of the check would leave no undecided unit | user 2026-12-21 (refuse on a small lot) | service, form | planned |
| BR13 | Each test takes its own units. The baris issue of the visual test and of a special test without "Uji merusak sampel" add to Total Issue and REJECT. The baris issue of a destructive test count only for its Jumlah cacat, the recommendation, and the BA | user 2026-12-21 (separate units per test) | pure function, service | planned |
| BR14 | The sorting base ("Hasil sortir", Diperiksa) is the undecided quantity minus the open issue. Destroyed units are already out of it | user 2026-12-21 (sorting uses the available pcs); `decision-calculation.ts:111-117` | pure function | planned |
| BR15 | The Hold follow-up keeps Release, "Tolak seluruh lot", "Mulai Cek N", and sorting. When a destructive test reached its Re, it shows the hint "Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini" | user 2026-12-21 ("tetap tampil") | form | planned |
| BR16 | A check that takes a new sample (Cek ulang, "Mulai Cek N", or a new plan key) asks for its special tests again, and a destructive test destroys new units. A later decision that reuses the first sample (lot-inspection BR44) shows the stored special tests and destroys nothing | `incoming.decision.service.ts:227,245-254`; physical fact | service, form | planned |
| BR17 | Keputusan Akhir shows the destroyed units of the lot as the read-only line "Sampel uji khusus", apart from the samples QC adds. Its totals count them | user 2026-12-21 (read-only) | form, pure function | planned |
| BR18 | The BA of a quality HOLD shows each special test (name, version, n unit, Ac / Re, Jumlah cacat, baris issue, photos) and the destroyed units as part of the claim | user 2026-12-21 (BA records the destroyed units) | print | planned |
| BR19 | A correction of a check keeps the Goods Issue of its destroyed units, and is not refused because of it. A user with the Goods Issue reversal right can reverse that Goods Issue on its own | user 2026-12-21 (Goods Issue stays) | service | planned |
| BR20 | The special tests of a saved check never change (S13). "Riwayat" and Laporan Kualitas show them; a later change of a default or a version does not change them | S13; sampling-standard-simplify BR12; ASSUMPTION A5 (Laporan Kualitas) | service, DB constraint, print | planned |

## Acceptance criteria

Data of the examples: lot L1 of 1.000 `PCS` with a plan. The visual default "Umum AQL 4,0" (level II) gives n 80, Ac 7 / Re 8. The
Default Uji Khusus "Uji Khusus AQL 1,0" (level S2) gives n 13, Ac 0 / Re 1. "Kritis AQL 0,65" (level S2) gives n 20, Ac 0 / Re 1.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given L1, when QC opens "Cek Kualitas", then it shows the visual test and "Ada uji khusus" unticked, and no special test | Incoming detail → Cek Kualitas | FE UI test |
| AC2 | BR1, BR2, BR7 | Given L1, when QC ticks "Ada uji khusus", then one special test shows with "Uji Khusus AQL 1,0", 13 pcs, Diterima 0, Ditahan 1 or more | Cek Kualitas | FE UI test |
| AC3 | BR2 | Given three special tests, when QC looks for "Tambah Uji Khusus", then it is off with the hint "Paling banyak 3 uji khusus" | Cek Kualitas | FE UI test |
| AC4 | BR2 | Given a request with four special tests, when it is sent, then it is refused and nothing is saved | - | API test |
| AC5 | BR2 | Given "Ada uji khusus" ticked and no special test in the request, when it is sent, then it is refused | - | API test + FE logic test |
| AC6 | BR3 | Given two special tests named "Uji Bocor" and " uji bocor ", when QC saves, then the save is refused with "Nama uji sudah dipakai" on the second | Cek Kualitas | API test + FE logic test |
| AC7 | BR3 | Given a special test with an empty name, when QC saves, then it is refused with "Nama uji wajib diisi" | Cek Kualitas | FE logic test + API test |
| AC8 | BR4 | Given a special test with neither a baris issue nor "Tidak ada cacat", when QC saves, then it is refused | Cek Kualitas | API test |
| AC9 | BR4 | Given a special test of 13 pcs with baris issue of 14, when QC saves, then it is refused, because Jumlah cacat is at most n unit | Cek Kualitas | API test |
| AC10 | BR5 | Given QC opened the check, and a publisher then changes the Default Uji Khusus, when QC saves, then the save is refused with the plan-changed conflict and "Tampilkan Rencana Terbaru" | Cek Kualitas | API test |
| AC11 | BR6 | Given "Kritis AQL 0,65" `PUBLISHED`, when a publisher marks it "Default Uji Khusus", then it holds the mark and "Uji Khusus AQL 1,0" loses it | Standar Sampling | API test |
| AC12 | BR6 | Given a user without `qc:sampling-standard:publish`, when the user marks a version "Default Uji Khusus", then it is refused with 403 | - | API test |
| AC13 | BR6 | Given "Uji Khusus AQL 1,0" marked, when a publisher archives it, then the archive is refused | Standar Sampling | API test |
| AC14 | BR6 | Given a draft version, when a publisher marks it "Default Uji Khusus", then it is refused | - | API test |
| AC15 | BR7 | Given a user with `qc:incoming:sampling-choose`, when the user picks "Kritis AQL 0,65" for a special test with the reason "Botol kaca baru", then the test shows 20 pcs, Ac 0 / Re 1, and the save stores the version and the reason | Cek Kualitas | API test + FE UI test |
| AC16 | BR7 | Given a user without `qc:incoming:sampling-choose`, when the request names another version for a special test, then it is refused and nothing is saved | - | API test |
| AC17 | BR7 | Given no Default Uji Khusus and a user without `qc:incoming:sampling-choose`, when the user opens the check, then "Ada uji khusus" is off with the hint "Belum ada standar default uji khusus" | Cek Kualitas | FE UI test |
| AC18 | BR8 | Given a `KG` lot without a plan, when QC opens the check, then "Ada uji khusus" does not show, and a request with a special test is refused | Cek Kualitas | API test + FE UI test |
| AC19 | BR9 | Given visual Jumlah cacat 3 and a special test with Jumlah cacat 1, when QC looks at the recommendation, then it is "HOLD" and names the special test | Cek Kualitas | shared unit test + FE UI test |
| AC20 | BR9 | Given visual Jumlah cacat 3 and a special test with "Tidak ada cacat", when QC chooses Release, then it saves without a deviation reason | Cek Kualitas | API test |
| AC21 | BR9 | Given the recommendation "HOLD" of AC19, when QC chooses Release without a reason, then it is refused; with a reason it saves | Cek Kualitas | API test |
| AC22 | BR10 | Given the visual test with 5 photos and a special test with 5 photos, when QC saves, then the save succeeds | Cek Kualitas | API test |
| AC23 | BR10 | Given a special test with 6 photos, when QC saves, then it is refused, and the form shows "Paling banyak 5 foto per uji" | Cek Kualitas | API test + FE logic test |
| AC24 | BR10 | Given Hold chosen and a special-test baris issue without a photo, when QC saves, then the line shows "Foto wajib untuk Hold" and nothing is sent | Cek Kualitas | FE logic test + API test |
| AC25 | BR11 | Given L1 with 1.000 undecided and a destructive special test of 13 pcs, when QC saves "Cek ulang", then one Goods Issue `SAMPLING` of 13 exists and the lot has 987 undecided | Cek Kualitas | API test |
| AC26 | BR11 | Given the request of AC25 with a quantity field for the destroyed units, when it is sent, then the request is refused and nothing is posted | - | API test |
| AC27 | BR11 | Given a QC user with `qc:incoming:decide` and without `qc:issue` write, when the user saves AC25, then the save succeeds | - | API test |
| AC28 | BR12 | Given a lot of 10 pcs and "Uji Khusus AQL 1,0" (n 13, full inspection), when QC ticks "Uji merusak sampel", then the save is refused with "Uji merusak tidak bisa dipakai pada pemeriksaan penuh" | Cek Kualitas | API test + FE UI test |
| AC29 | BR12 | Given a lot of 30 pcs and three destructive tests of 13 pcs each (39), when QC saves, then it is refused, because no unit would stay undecided | Cek Kualitas | API test |
| AC30 | BR13 | Given visual baris issue 3 and a non-destructive special test with baris issue 2, when Kepala QC opens Keputusan Akhir after a Release, then Issue Kualitas is 5 | Keputusan Akhir | API test + shared unit test |
| AC31 | BR13, BR17 | Given visual baris issue 3 and a destructive special test of 13 pcs with baris issue 1, when Kepala QC opens Keputusan Akhir, then Issue Kualitas is 3, "Sampel uji khusus" is 13, and Good is 984 | Keputusan Akhir | API test + FE UI test |
| AC32 | BR14, BR15 | Given L1 on HOLD from the destructive test of AC25 with visual baris issue 3, when Kepala QC opens the follow-up, then "Hasil sortir" shows Diperiksa 984 and the hint of BR15, and sorting stays available | Cek Kualitas (follow-up) | FE UI test |
| AC33 | BR16 | Given the HOLD of AC32, when QC starts "Mulai Cek 2" with the same destructive test, then a new Goods Issue of 13 exists and the lot has 974 undecided; a Release from the follow-up without a new check destroys nothing | Cek Kualitas | API test |
| AC34 | BR18 | Given the HOLD of AC32, when QC prints the BA, then it shows the special test with its version, 13 pcs, Ac 0 / Re 1, Jumlah cacat 1, its baris issue with photos, and "Unit rusak karena uji: 13 pcs" | BA print | FE logic test + visual |
| AC35 | BR19 | Given the check of AC25, when QC corrects it with a reason, then the correction succeeds, the Goods Issue of 13 stays, and the lot has 987 undecided | Riwayat | API test |
| AC36 | BR20 | Given the saved check of AC15, when a publisher later archives "Kritis AQL 0,65" and marks another Default Uji Khusus, then "Riwayat" and Laporan Kualitas still show "Kritis AQL 0,65", 20 pcs, Ac 0 / Re 1 | Riwayat, Laporan Kualitas | API test + FE logic test |

QA scope: report needed: black box AC1–AC36, white box BR1–BR20.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered destroyed quantity | The client sends a destroyed quantity or a Goods Issue line for a special test | Refused; the server alone posts n unit of the stored plan | BR11, S10 | API test | planned |
| AB2 | Double submit | The same check with a destructive test sent twice, or in parallel, with one `idempotency_key` | One decision and one Goods Issue; the replay returns the first result | BR11, S11 | API test | planned |
| AB3 | Version without the right | A user without `qc:incoming:sampling-choose` names a version for a special test | Refused; no decision, no Goods Issue | BR7 | API test | planned |
| AB4 | Cross-scope lot | A user without the PO category grant saves a check with a special test | 404 `NOT_FOUND`, as the decision today | S09 | API test | planned |
| AB5 | Photo flood | A special test with more than 5 photos, or more than 3 tests | Refused before any file is stored | BR2, BR10, S18 | API test | planned |
| AB6 | Whole lot destroyed | Destructive tests whose n unit cover the undecided quantity, or a full-inspection plan | Refused; no Goods Issue | BR12, D14 | API test | planned |
| AB7 | Stale plan | The Default Uji Khusus changes between open and save | Refused with the plan-changed conflict; nothing is posted | BR5 | API test | planned |
| AB8 | Correction to recover stock | QC corrects a destructive check to get the destroyed units back | The correction keeps the Goods Issue; undecided stays lower | BR19, S13 | API test | planned |
| AB9 | Concurrent Goods Issue | A manual Goods Issue and a destructive check on the same lot at once | The lot lock serializes them; `hold_qty` never goes below 0 | BR11, D12–D14 | API test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Every contract change is additive; new response fields are optional | stored results replay with the old shape |
| D11 | Special tests and their Goods Issues are never deleted; a Goods Issue is reversed by the existing reversal | S13; BR19 |
| D12–D14 | The destructive Goods Issue posts under the lot lock of the decision, in the same transaction | AB9; `hold_qty` never below 0 |
| S10 | The destroyed quantity comes from the stored plan; the request cannot carry it | AB1 |
| S11 | The request hash adds `special_tests` only when present | an old retry keeps its hash |
| S13 | Special test rows are frozen; a correction writes a correction row | BR20 |
| DS-F04 | Cek Kualitas stays a dialog with stacked sections (known deviation) | user 2026-12-21; lot-inspection DEC21 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-21 |
| C2 | Actors, permissions, scope | Clear | user 2026-12-21 (same keys); `permissions.ts:197,209` |
| C3 | Scope and non-goals | Clear | user 2026-12-21; issue #1028 |
| C4 | Rules and examples | Clear | BR1–BR20, AC1–AC36 |
| C5 | Data, lifecycle, delete strategy | Clear | S13; `schema.prisma:4150-4183` (rows never change); BR19 |
| C6 | States and transitions | Clear | outcomes unchanged (final-decision BR12, BR13); BR16 |
| C7 | UX flow and list mode | Clear | screens: Cek Kualitas, Keputusan Akhir, BA, Standar Sampling; no new list (list mode N/A). Layout in `ui.md` (design) |
| C8 | Edge, failure, and abuse cases | Clear | BR12, BR16, BR19; AB1–AB9 |
| C9 | Integrations and background work | Clear | photos use the existing S3 path; no job; the integration API does not read decisions |
| C10 | Non-functional, privacy, compliance | Clear | 3 tests, 5 photos per test (parse limit 30 holds 20); audit as the decision; stock invariant AB9 |
| C11 | Impact on modules and the contract | Clear | Codebase findings; `@erp/shared` decision and standard DTOs |
| C12 | Terminology | Clear | new terms from the user: Uji Visual, Uji Khusus, Uji merusak sampel, Default Uji Khusus, Sampel uji khusus. `feature-design` adds them to `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC36 |

## Clarifications

### Session 2026-12-21

- Q: What is a special test? → A: a second test next to the visual test, with another standard from Standar Sampling, shown by the tick "Ada uji khusus" (user)
- Q: Defect count or measured values? → A: defect count only; QC types the test (user)
- Q: Test name typed by QC? → A: yes (user)
- Q: How many special tests per lot? → A: a list, at most 3 (user, recommended)
- Q: A default standard for the special test, and who chooses? → A: yes, a default; the same permissions as today (user)
- Q: Best practice for a destructive test? → A: a tick "Uji merusak sampel"; the units leave the lot (user, after SAP QM practice)
- Q: When do destroyed units leave the lot? → A: at the save of Cek Kualitas; read-only in Keputusan Akhir (user)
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

### Assumptions accepted at Ready

- ASSUMPTION A1: without a Default Uji Khusus, only a user with `qc:incoming:sampling-choose` can add a special test → BR7
- ASSUMPTION A2: a special test needs a Rencana Sampling (`PCS` lot) → BR8
- ASSUMPTION A3: the recommendation is HOLD when any test reaches its Re → BR9
- ASSUMPTION A4: the test name is at most 100 characters and unique in its check → BR3
- ASSUMPTION A5: Laporan Kualitas shows the special tests → BR20
- ASSUMPTION A6: the Default Uji Khusus can be the visual default version too → BR6

## Ready

Ready: 2026-12-21, Kujangga (SA), with 20 rules, 36 examples, and the assumptions A1–A6, which the user accepted at the Ready stop.

Next: SA writes the `ui.md` requirements (`feature-design` step 6 part A), then the SA hand-off to ARC.

SA hand-off (2026-12-21, Kujangga as SA): part A passed. Every user answer is in the README or `ui.md`; A1–A6 stay as accepted; each
AC is testable; every screen has its Screen flow entry, `Elements` table, and a full permission matrix. Open for ARC: none. The same
holder writes the ARC files in this session (all positions: Kujangga).

## Open questions

None. The user accepted A1–A6 at the Ready stop on 2026-12-21.
