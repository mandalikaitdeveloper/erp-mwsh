# QC — sampling standard and sampling plan per lot

Status: implemented ([plan](../../../plans/2026-12-04-qc-sampling-standard.md), branch `feature/qc-aql-engine`)
Changed by: [`../sampling-standard-simplify/`](../sampling-standard-simplify/README.md) (implemented). It replaces BR1, BR2, BR3, BR4, BR5, BR6, BR9, BR14, and BR15 of this file (its Scope). The Status cell of each replaced row names its new rule.
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)
Owner modules: backend `apps/api/src/modules/application/qc/sampling-standard/` (new), `qc/internal/` (plan calculation and active version reader), `qc/incoming/` (plan read and plan write); contract `packages/shared/src/qc/sampling-standard/` (new), `packages/shared/src/qc/incoming/`; frontend `apps/web/src/features/qc/sampling-standard/` (new), `apps/web/src/features/qc/incoming/`
Base path: `/api/app/qc`
Plans: [2026-12-04-qc-sampling-standard](../../../plans/2026-12-04-qc-sampling-standard.md)

## Purpose

QC decides each Incoming lot by hand today. The ERP gives no sample size and no accept or reject
limit. This change brings the AQL calculation of the IQC application into the ERP. Kepala QC
maintains the sampling standard as versions, without a deploy. Each `PCS` lot in Incoming shows
its sampling plan: the units to inspect (n unit) and the limits Ac and Re.

## Problem and impact

- Problem: the ERP records a quality decision as typed GOOD and REJECT quantities
  (`apps/api/prisma/schema.prisma:3354-3355`). No rule tells QC how many units to inspect.
- Problem: the AQL calculation exists only in the IQC application, a separate repository
  (`iqc-mandalika/packages/shared/src/sampling/sampling.calc.ts:240`). Its standard changes only
  through a seed; the screen to edit it was never built (`iqc-mandalika/docs/07-akun-peran-master.md:85-96`).
- Who has it: Kepala QC (owns the standard) and QC staff (inspect and decide lots).
- Outcome: Kepala QC publishes a new version of the standard in the ERP. Every `PCS` lot shows
  its plan with the calculation steps. Every new decision keeps the plan that applied.
- Success signal: a new version takes effect without a deploy; AC1–AC40 pass.
- Direction (user 2026-12-04): the ERP replaces the IQC application. This change is the first
  step. It does not change the IQC repository.
- Non-goals of this change: box sampling (box count, box numbers, units per box); inspection
  results (defect counts); a decision proposed from Ac and Re; an adjustment per lot by Kepala
  QC; a level exception per RM category; switching rules; major and critical defect classes;
  the SPT and Berita Acara documents; export or print of the standard.
- Affected modules and data: `qc` Incoming (lot read, decision write), `rbac` (one new key), new
  tables for the standard and its matrix, a plan snapshot on the decision.

## Codebase findings

The findings describe the code before this change. Their `path:line` citations hold at commit `a0b848780` (fork SHA of the plan); the change moved later lines.

- Exists: the Incoming flow `AWAITING_RECEIPT → QUANTITY_CHECK → QUALITY_CHECK →
  INSPECTION_COMPLETED` (the success path; `CANCELLED` also exists,
  `apps/api/prisma/schema.prisma:3021-3027`); one `QCLot` per receipt item with
  `received_qty`, `accepted_qty`, and `counted_at` (`schema.prisma:3281`, `:3282`, `:3291`).
- Exists: `recordDecisions` writes immutable `QCDecision` rows
  (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:1485`, `:1525`). One lot can
  take several decisions while HOLD remains (count-decision-ux BR8, BR9).
- Exists: the `Keputusan Kualitas` action shows only for a counted lot with HOLD above 0
  (`apps/web/src/features/qc/incoming/components/incoming-detail.tsx:55`, `:187`;
  `incoming-decision-dialog.tsx:43`). The lots show per receipt item in `incoming-lots.tsx`.
- Exists: the unit of a line is the snapshot `uom_snapshot` (`schema.prisma:3248`), copied from the
  PO line `rm_uom_snapshot` (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:613`).
  The detail returns it as `rm.uom`, with the RM unit name as fallback (`incoming.service.ts:353`;
  `packages/shared/src/qc/incoming/incoming.schema.ts:51`).
- Exists: the unit is free text of the `units` master. The seed writes `PCS`
  (`apps/api/prisma/seed-data/rm.json:35`). A production copy (dump 2026-12-02) writes `Pcs`: 428 RM
  rows, then `ML` 29, `ROLL` 5, `KG` 2. Its PO lines hold `Pcs` 567, `ML` 38, `ROLL` 2. So the
  `PCS` test must ignore case and outer spaces, as IQC `normalizeUom` does
  (`iqc-mandalika/packages/shared/src/arrival/arrival.checks.ts:96`).
- Exists: `UnitConversion` belongs to `Item` only (`schema.prisma:4068`, `:4139`). `RawMaterial`, the
  PO line, and the QC line hold one unit and no conversion. This change needs no conversion.
- Exists: that production copy has no `qc_incomings`, `qc_lots`, or `qc_decisions` row. No
  production decision exists without a plan yet.
- Exists: QC keys `qc:incoming:*` with levels (`packages/shared/src/rbac/permission-levels.ts:206-212`)
  and the sidebar group "QC Incoming" (`apps/web/src/components/layout/sidebar.config.ts:397`).
- Reuse: from IQC only the unit normalization (`arrival.checks.ts:96`), the whole-quantity
  check, the AQL lookup (`iqc-mandalika/packages/shared/src/sampling/sampling.calc.ts:230`), the
  unit sample rule, and the 105-cell fixture `SAMPLING_STANDARD_V1`
  (`sampling.fixtures.ts:27-58`). `calculateSampling` (`:240`) needs the box count, the box
  formula, and a shuffle, and `integerSqrt` (`:116`) serves the box formula. Box sampling is a
  non-goal, so neither is copied. The steps of BR11 are ERP data, not the IQC formatter. The
  repositories are separate, so reuse is a copy into the ERP.
- Exists: the decision request is a strict object
  (`packages/shared/src/qc/incoming/incoming.schema.ts:195`, `:210`); the decide route picks its
  fields (`apps/api/src/modules/application/qc/incoming/incoming.route.ts:57`). An unknown field
  answers 422.
- Exists: the "Keputusan Kualitas" dialog shows a lost answer as a failure
  (`incoming-decision-dialog.tsx:111-118`). `docs/DESIGN.md:931` lists it as a known deviation and
  says to adopt DS-M07 and FS12 when the dialog is touched.
- Exists: that dialog follows each reload of the detail while it is open and keeps the typed
  values (`apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:74-91`). So
  a plan line read from the live detail can change without a sign.
- Exists: a lot unit falls back to the current unit name of the RM when the Incoming item has no
  snapshot (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:353`). A unit
  rename raises no lot version (`apps/api/src/modules/application/master/unit/unit.service.ts:125-140`).
- Exists: the decision write reads its replay again under the Incoming row lock
  (`incoming.service.ts:1501`). A key lock without a row uses `pg_advisory_xact_lock`
  (`apps/api/src/modules/integration/stock-document/stock-document.service.ts:152`).
- Exists: the request logger keeps a validated body and reads a refused small JSON body again
  (`apps/api/src/middleware/request.logger.ts:38-47`). `OMIT_BODY` names the paths without a
  body in the log (`apps/api/src/app.ts:77`).
- Exists: the QC transactions run at `READ COMMITTED` (`incoming.service.ts:145`).
- Reuse: `BUSINESS_TIME_ZONE` = `Asia/Jakarta` for the effective date (`packages/shared/src/lib/period-month.ts:11`).
- Affected: the Incoming detail response and page, and the decision write path, gain the plan.
- Not found in the ERP: a box count, a quantity per box, an inspection level, a defect count, a
  sampling table, or a role seed named Kepala QC (roles are table-driven).
- Not found in IQC: a write route for the standard
  (`iqc-mandalika/apps/qc-api/src/modules/sampling/sampling.route.ts:7-11`, read only).
- Practice: sampling procedures and sampling schemes are master data; a scheme maps lot size and
  AQL to a sample size. Source: SAP Help, "Sample Determination (QM-PT-BD-SPL)",
  <https://help.sap.com/saphelp_46c/helpdata/en/2d/350bcb448c11d189420000e829fbbd/content.htm>.
- Practice: an ERP loads an AQL table that follows ANSI/ASQ Z1.4 or ISO 2859-1. Source:
  Microsoft Learn, "Quality acceptance sampling",
  <https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/quality-acceptance-sampling>.
- Practice: ISO 2859-1:2026 (edition 3, 2026-01) replaced the 1999 edition and adds a skip-lot
  procedure. Source: ISO, <https://www.iso.org/standard/85464.html>. The IK Rev 00 matrix follows
  the 1999 tables (`iqc-mandalika/docs/modules/sampling/README.md:47`). Changes to the plans are
  not confirmed (full text not read).
- Recommendation: copy the calculation into one pure file of `apps/api` (A09); store the standard
  as versions with a publish step; compute the plan on read and store it with the decision.

Weak points found (discovery step 3):

1. The ERP has no box inputs, so the box part of the engine cannot run. The user defers it.
2. The plan has no comparison value until inspection results exist. In this change Ac and Re are
   guidance only.
3. Version 1 is the work instruction of one organization (IK.QC.01.01). Its document code must
   not be a constant in product code (`docs/product-context.md`, product identity). The matrix
   itself follows a public standard, so it can be a template (`Approach`).
4. The ERP copy and the IQC copy can differ until the IQC application retires.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader of Incoming | See the standard versions (the draft too, read-only), the matrix, and the plan of a lot | `qc:incoming:read` (existing, level `view`) | PO category grant for a lot; none for the standard | replaced 2026-12-09 by [simplify BR15](../sampling-standard-simplify/README.md#business-rules): the versions need `qc:sampling-standard:read`; the plan of a lot keeps `qc:incoming:read` |
| Kepala QC | Create, edit, delete a draft; publish a version | `qc:sampling-standard:manage` (new; proposed level `full`, depends on `qc:incoming:read`) | all (no scope) | replaced 2026-12-09 by [simplify BR15, BR16](../sampling-standard-simplify/README.md#business-rules): the keys `read`, `write`, and `publish` |
| QC staff | Decide a lot; the plan is stored with the decision | `qc:incoming:decide` (existing) | PO category grant | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

In scope:
- The sampling standard as versions: draft, publish, active version by effective date.
- The screen "Standar Sampling": list of versions, one version with its matrix, edit of a draft.
- The built-in template of 105 cells, and the development seed of IK.QC.01.01 Rev 00.
- The sampling plan of each `PCS` lot in the Incoming detail, with its calculation steps.
- The plan snapshot stored with each new quality decision.
- The uncertain-outcome states (DS-M07) of the "Keputusan Kualitas" dialog, because this change
  touches that dialog.
- The history of the standard writes (`qc_sampling_standard_events`), without a screen.

Out of scope: the non-goals in Problem and impact. Each one is a later change.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A sampling standard version holds: document code, revision, basis, AQL value, default inspection level, full-inspection limit, effective date, notes, and the AQL matrix (lot ranges × seven levels; each cell has n unit and Ac). Re is always Ac + 1 | user 2026-12-04; IQC sampling BR1 | service, DB constraint | replaced 2026-12-09 by [simplify BR1](../sampling-standard-simplify/README.md#business-rules): a name; the effective date is history only |
| BR2 | A version is `DRAFT` or `PUBLISHED`. A published version and its matrix never change and are never deleted. A change is a new version | user 2026-12-04; IQC sampling BR1, BR14 | service, DB constraint | replaced 2026-12-09 by [simplify BR7](../sampling-standard-simplify/README.md#business-rules): `ARCHIVED` added; the content stays frozen, the status and the default mark change |
| BR3 | At most one draft exists at a time. "Buat Versi Baru" copies the active version into the draft | user 2026-12-04 | service, DB constraint | replaced 2026-12-09 by [simplify BR4, BR7](../sampling-standard-simplify/README.md#business-rules): a new draft comes from a name, an AQL value, and a level, with the ISO matrix; one draft stays |
| BR4 | Kepala QC can change every field of a draft (BR1) and can delete the draft | user 2026-12-04 | service | replaced 2026-12-09 by [simplify BR4, BR5](../sampling-standard-simplify/README.md#business-rules): the 15 ISO ranges are fixed; only cells are corrected |
| BR5 | Publish is refused unless: the document code and the revision are filled; every level has a cell in every range; the ranges are contiguous, do not overlap, and the last range has no upper bound; n unit ≥ 1; 0 ≤ Ac < n unit. A draft save also refuses a cell outside the n unit and Ac bounds | IQC sampling data rules (range policy); user 2026-12-04 (template; Ac below n unit, review r1) | service, DB constraint | replaced 2026-12-09 by [simplify BR8](../sampling-standard-simplify/README.md#business-rules): the document code and the revision are no longer required; the range and cell policy of this row stays the publish check |
| BR6 | The active version is the published version with the latest effective date on or before today in Asia/Jakarta. On equal dates the highest version number is active | user 2026-12-04 | service | replaced 2026-12-09 by [simplify BR9, BR11](../sampling-standard-simplify/README.md#business-rules): the default version replaces the active version |
| BR7 | AQL applies only to a lot whose unit is `PCS`. The test ignores case and outer spaces (`Pcs` is `PCS`). Any other unit shows "Tidak berlaku" | user 2026-12-04; IQC sampling BR5; `arrival.checks.ts:96` | pure calculation | implemented |
| BR8 | The lot quantity of the plan is `accepted_qty` of the `QCLot` after its count. Before the count the plan uses `received_qty` and is marked "Sementara" | user 2026-12-04 | service, pure calculation | implemented |
| BR9 | Lookup: the cell of the active version, its default level, and the range that holds the lot quantity gives n unit, Ac, and Re. A lot below the first range uses the first range | IQC sampling BR6 | pure calculation | replaced 2026-12-09 by [simplify BR11, BR12](../sampling-standard-simplify/README.md#business-rules): the lookup reads the default version or the version chosen for the lot; the cell and range lookup stays |
| BR10 | Full inspection: a lot at or below the full-inspection limit, or not larger than n unit of its cell, is inspected in full (n unit = lot) with the Ac of its cell. At a full inspection Ac is at most n unit − 1. Re is Ac + 1 | IQC sampling BR6; user 2026-12-04 (Ac below n unit, review r1) | pure calculation | implemented |
| BR11 | The plan shows its calculation steps with the values of the lot | IQC sampling BR9; user 2026-12-04 (scope) | pure calculation, page | implemented |
| BR12 | Until a decision, the plan is computed on read from the active version. Each quality decision stores the plan that applied (version, level, range, the cell values, n unit, Ac, Re, lot quantity). A stored plan never changes. A decision that sends `sampling_plan_key` is refused when the plan of a decided lot is not the plan that the operator saw, for any cause; the operator checks the new plan and sends again. A request without the key (an older client; the field is optional, L464) skips that check and stores the plan of the server (QA Q3) | user 2026-12-04 (also review r1, review r2) | service, DB constraint | implemented |
| BR13 | A lot without a plan can still be decided. The page shows one reason; the decision stores no plan. Reasons, in this order: a unit that is empty or not `PCS`, a `PCS` quantity that is not a whole number, a `PCS` quantity above 999.999.999.999, or no active version | user 2026-12-04 | service, page | implemented |
| BR14 | Only an actor with `qc:sampling-standard:manage` creates, edits, deletes, or publishes. A reader of Incoming sees the versions, the draft too (read-only), and the plans | user 2026-12-04 (draft read: review r1) | route, page | replaced 2026-12-09 by [simplify BR15](../sampling-standard-simplify/README.md#business-rules): keys `qc:sampling-standard:read`, `:write`, and `:publish` |
| BR15 | The product holds one built-in template: the 105 cells of IK.QC.01.01 Rev 00 (ISO 2859-1:1999, AQL 4.0, levels S1–III), without a document code or a revision. The first draft of a deployment starts from it. Kepala QC fills the document fields and publishes version 1. The development seed publishes IK.QC.01.01 Rev 00 as version 1 (Level III, full-inspection limit 3, effective 2026-07-13) | user 2026-12-04 (second answer); `sampling.fixtures.ts:27-58` | service, seed | replaced 2026-12-09 by [simplify BR4](../sampling-standard-simplify/README.md#business-rules): the ISO table fills each new draft, and its AQL 4,0 output equals these 105 cells; the seed names version 1 "IK.QC.01.01 Rev 00" and makes it the default |
| BR16 | The list of versions is paged | user 2026-12-04 (`AGENTS.md` → Open decisions) | page | implemented |

## Acceptance criteria

All examples use version 1 (BR15) unless they say otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR15 | Given a deployment without a version, when Kepala QC clicks "Buat Versi Baru", then the draft shows 15 ranges × 7 levels, the cell 3.201–10.000 × Level III shows n 315, Ac 21, Re 22, and "Kode Dokumen" and "Revisi" are empty | `/qc/sampling-standard/$slug` | API test + QA black box |
| AC2 | BR2 | Given published version 1, when a client sends an edit or a delete for it, then the API refuses it and version 1 does not change | - | API test |
| AC3 | BR3 | Given no draft, when Kepala QC clicks "Buat Versi Baru", then a draft opens with the 105 cells and settings of the active version. Without an active version, the draft copies the published version with the highest number. The draft takes today (Asia/Jakarta) as its effective date (user 2026-12-05) | `/qc/sampling-standard` | API test + QA black box |
| AC4 | BR3 | Given one draft, when a client asks for a second draft, then the API refuses it and one draft remains | - | API test |
| AC5 | BR4 | Given a draft, when Kepala QC sets the cell 281–500 × Level III to n 50, Ac 5 and saves, then the draft shows n 50, Ac 5, Re 6 | `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC6 | BR4 | Given a draft, when Kepala QC deletes it, then the draft is gone and "Buat Versi Baru" shows again | `/qc/sampling-standard/$slug`, `/qc/sampling-standard` | API test |
| AC7 | BR5 | Given a stored draft with ranges 2–8 and 10–15 (9 is missing), when a client publishes it, then publish is refused with a message that names the gap. The screen cannot build this draft (`ui.md` → Range editing) | - | API test |
| AC8 | BR5 | Given a stored draft whose last range is 500.001–900.000, when a client publishes it, then publish is refused: the last range needs no upper bound | - | API test |
| AC9 | BR5 | Given a draft with a cell n 0 or Ac −1, when Kepala QC saves, then the cell shows an error and nothing is saved | `/qc/sampling-standard/$slug` | shared schema test + FE UI test |
| AC10 | BR6 | Given version 2 published with effective date 2026-12-10, when a reader opens a lot on 2026-12-09 (Asia/Jakarta), then the plan uses version 1; on 2026-12-10 it uses version 2 | `/qc/incoming/$slug` | API test |
| AC11 | BR6 | Given versions 2 and 3 both published with effective date 2026-12-10, when a reader opens a lot on 2026-12-10, then the plan uses version 3 | `/qc/incoming/$slug` | API test |
| AC12 | BR7 | Given a lot with unit `ML`, when a reader opens the detail, then n unit and Ac / Re show "Tidak berlaku" | `/qc/incoming/$slug` | calculation test + FE UI test |
| AC13 | BR8 | Given a `PCS` lot received 152 and not counted, when a reader opens the detail, then the plan shows 50 pcs, Ac 5 / Re 6, marked "Sementara"; after a count of 150 it shows 32 pcs, Ac 3 / Re 4, without the mark | `/qc/incoming/$slug` | API test + FE UI test |
| AC14 | BR9 | Given a counted `PCS` lot of 10.000, then the plan shows 315 pcs, Ac 21 / Re 22 from the range 3.201–10.000 × Level III; a lot of 600.000 shows 315 pcs, Ac 21 / Re 22 from the range ≥ 500.001 | `/qc/incoming/$slug` | calculation test + API test |
| AC15 | BR9, BR10 | Given a counted `PCS` lot of 1, then the plan uses the first range (2–8) and shows 1 pcs (100 %), Ac 0 / Re 1 | `/qc/incoming/$slug` | calculation test |
| AC16 | BR10 | Given a counted `PCS` lot of 3, then the plan shows 3 pcs (100 %), Ac 0 / Re 1; a lot of 10 shows 3 pcs, Ac 0 / Re 1 | `/qc/incoming/$slug` | calculation test |
| AC17 | BR10 | Given an active version whose cell 16–25 × Level III has n 20, Ac 1, and a counted lot of 18, then the plan shows 18 pcs (100 %), Ac 1 / Re 2. The lot is above the limit 3, so the steps show only the cause "lot tidak lebih besar dari n sel" | `/qc/incoming/$slug` | calculation test |
| AC18 | BR11 | Given the lot of AC14 (10.000), when the reader opens the steps, then they show the lot 10.000, Level III, the range 3.201–10.000, and the result 315 pcs, Ac 21 / Re 22 | `/qc/incoming/$slug` | calculation test + FE UI test |
| AC19 | BR12 | Given a lot of 10.000 decided on 2026-12-05 under version 1, and version 2 (cell n 200, Ac 14) effective 2026-12-10, when a reader opens the lot on 2026-12-11, then the decision still shows version 1, 315 pcs, Ac 21 / Re 22 | `/qc/incoming/$slug` | API test + QA black box |
| AC20 | BR12 | Given a client that sends n unit, Ac, or Re in the decision request, then the API answers 422 and stores no decision, no stock posting, and no plan | - | API test |
| AC21 | BR13 | Given a `PCS` lot of 100,50, when a reader opens the detail, then the plan shows "Qty lot PCS bukan bilangan bulat"; a decision on it returns success and stores no plan | `/qc/incoming/$slug` | API test + FE UI test |
| AC22 | BR13 | Given no active version (today is before every effective date), when a reader opens a `PCS` lot, then the page shows "Standar sampling belum berlaku" and a decision still succeeds | `/qc/incoming/$slug` | API test |
| AC23 | BR14 | Given a user with `qc:incoming:read` and without `qc:sampling-standard:manage`, when the user opens the standard, then the versions show and no create, edit, delete, or publish control shows; a direct API call for each returns 403 | `/qc/sampling-standard` | API test + FE UI test |
| AC24 | BR16 | Given 3 versions, when a reader opens the list, then the list shows them newest first with status, effective date, and an "Aktif" mark on the active one | `/qc/sampling-standard` | FE UI test + QA black box |
| AC25 | BR7 | Given a counted lot of 150 with unit `Pcs`, when a reader opens the detail, then the plan shows 32 pcs, Ac 3 / Re 4, as for `PCS`; a lot with unit `ROLL` shows "Tidak berlaku" | `/qc/incoming/$slug` | calculation test |
| AC26 | BR5, BR15 | Given the draft of AC1, when Kepala QC publishes it with an empty "Kode Dokumen", then publish is refused. After Kepala QC enters IK.QC.01.01, Rev 00, Level III, limit 3, and today as the effective date, publish succeeds: the version is version 1 and is active | `/qc/sampling-standard/$slug` | API test + QA black box |
| AC27 | BR16 | Given one draft and 25 published versions, when a reader opens the list, then page 1 shows 25 rows (the draft, then versions 25 to 2) and page 2 shows version 1. A request with `page` 101 and `take` 100 returns 422. A request with `take` 501 returns 422 | `/qc/sampling-standard` | API test + FE UI test |
| AC28 | BR14 | Given a draft and a user with `qc:incoming:read` and without `qc:sampling-standard:manage`, when the user opens the list, the filter "Draft", and the draft by its slug, then each shows the draft, and no edit, publish, or delete control shows | `/qc/sampling-standard`, `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC29 | BR3 | Given the answer of "Buat Versi Baru" is lost, when Kepala QC sends again, then the same draft opens and one draft exists. When another session published that draft before the resend, then the resend still returns the first draft and creates no second draft; the page loads that version and shows it as published, without draft controls. When another session deleted that draft before the resend, then the resend returns the first draft, no draft exists, and the page shows the not-found state | `/qc/sampling-standard`, `/qc/sampling-standard/$slug` | API test + FE logic test |
| AC30 | BR5 | Given a draft in edit mode with the ranges 2–8, 9–15, and 16 "dan seterusnya", when Kepala QC removes the last row, then the ranges are 2–8 and 9 "dan seterusnya". When Kepala QC removes the first row instead, then the ranges are 2–15 and 16 "dan seterusnya" | `/qc/sampling-standard/$slug` | FE logic test |
| AC31 | BR10 | Given an active version with the matrix of version 1 and full-inspection limit 1.000.000, and a counted `PCS` lot of 1.000.000, then the plan shows 1.000.000 pcs (100 %), Ac 21 / Re 22, and a decision stores that plan. Given a draft, when Kepala QC saves full-inspection limit 1.000.001, then the field shows an error and nothing is saved | `/qc/incoming/$slug`, `/qc/sampling-standard/$slug` | calculation test + API test |
| AC32 | BR13 | Given a `PCS` lot counted as 0, then the plan cell shows "—". Given a lot whose unit is empty, then the cell shows "Tidak berlaku" with "Satuan kosong". Given a lot with unit `ROLL` and no active version, then the one reason is the unit | `/qc/incoming/$slug` | calculation test + API test |
| AC33 | BR2 | Given a draft open in edit mode, and another session publishes it, when Kepala QC clicks "Simpan", then nothing is saved and the page shows the published version without draft controls | `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC34 | BR12 | Given the answer of a decision (GOOD 100 of a lot with HOLD 150) is lost, when the operator closes the dialog and opens it again, then the dialog shows the uncertain attempt. "Kirim Ulang" returns the first result, and one decision with one plan exists | `/qc/incoming/$slug` | FE logic test + FE UI test |
| AC35 | BR12 | Given a counted `PCS` lot of 10.000 open in "Keputusan Kualitas" with the plan of version 1 (315 pcs), and version 2 (cell n 200, Ac 14) becomes active, when the operator submits, then the API refuses with "Rencana sampling berubah" and stores nothing. The dialog still shows 315 pcs. After "Tampilkan Rencana Terbaru" the line shows 200 pcs, Ac 14 / Re 15 with "Rencana berubah", and the next submit stores the plan of version 2. When the detail reloads in the background before the submit, then the dialog still shows 315 pcs with the same warning, and "Simpan" sends no request before "Tampilkan Rencana Terbaru" | `/qc/incoming/$slug` | API test + FE UI test |
| AC36 | BR5, BR10 | Given a draft, when Kepala QC saves a cell with n 3 and Ac 3, then the cell shows an error and nothing is saved. Given an active version with full-inspection limit 3 whose cell 2–8 × Level III has n 5, Ac 2, then a counted lot of 2 shows 2 pcs (100 %), Ac 1 / Re 2, and a lot of 1 shows 1 pcs (100 %), Ac 0 / Re 1. Both conditions of BR10 hold for each lot, and the steps show the one cause "lot tidak melebihi batas inspeksi penuh" | `/qc/sampling-standard/$slug`, `/qc/incoming/$slug` | shared schema test + calculation test + FE UI test |
| AC37 | BR7, BR12, BR13 | Given a counted lot of 150 whose Incoming item has no unit snapshot and whose RM unit is `PCS`, open in "Keputusan Kualitas" with the plan 32 pcs, Ac 3 / Re 4, and the name of that unit changes to `ROLL`, when the operator submits, then the API refuses with "Rencana sampling berubah" and stores nothing. After "Tampilkan Rencana Terbaru" the line shows "Rencana sampling tidak berlaku: Satuan ROLL", and the next submit stores the decision without a plan | `/qc/incoming/$slug` | API test + FE UI test |
| AC38 | BR7, BR12, BR13 | Given a counted lot whose Incoming item has no unit snapshot and whose RM unit is `ROLL`, open in "Keputusan Kualitas" with the line "Rencana sampling tidak berlaku: Satuan ROLL", and the name of that unit changes to `ML`, when the operator submits, then the API refuses with "Rencana sampling berubah" and stores nothing. After "Tampilkan Rencana Terbaru" the line shows "Satuan ML", and the next submit stores the decision without a plan. The same holds for a lot whose unit was empty ("Satuan kosong") and becomes `ROLL` | `/qc/incoming/$slug` | API test + FE UI test |
| AC39 | BR12 | Given two counted `PCS` lots A and B, both checked in "Keputusan Kualitas", and another session decides the whole HOLD of B, when the detail reloads, then the dialog still shows both lots with the warning, and "Simpan" sends no request. After "Tampilkan Rencana Terbaru" the dialog shows lot A only, with its typed quantities, and the next submit decides A | `/qc/incoming/$slug` | FE UI test |
| AC40 | BR12 | Fixture for both cases: lot A counted with HOLD, lot B with HOLD and not counted. Case 1: the operator opens "Keputusan Kualitas"; the dialog shows lot A only. The detail reloads with B still not counted: no warning shows, and "Simpan" sends the decision of A only. Case 2: the operator opens the dialog, checks A, types its quantities, and does not submit. Another session counts B, B keeps its HOLD, and the detail reloads: the warning shows and "Simpan" sends no request. After "Tampilkan Rencana Terbaru" the dialog shows A with its typed quantities and B without a check | `/qc/incoming/$slug` | FE UI test |

QA scope: report needed: black box AC1–AC40, white box BR1–BR16.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Changed standard | A client edits or deletes a published version or its cells | Refused; no change | BR2, D13 | API test | implemented |
| AB2 | Publish race | Two parallel publish requests for one draft, or an edit that races the publish | One publish; the edit after it is refused | BR2, D12, D14 | API test | implemented |
| AB3 | Two drafts | Two parallel "Buat Versi Baru" requests | One draft; the other is refused | BR3, D13 | API test | implemented |
| AB4 | Cross-scope read | N/A for the standard: it has no scope. A lot plan follows the existing PO category grant of the Incoming detail | Existing 403 of the detail | S05, S09 | existing Incoming tests | implemented |
| AB5 | Tampered plan | A client sends n unit, Ac, or Re with a decision | 422; no decision, no stock posting, no plan. A valid request stores the server calculation (AC19) | BR12, S10, H02 | API test | implemented |
| AB6 | Costly matrix | A draft with thousands of ranges, or a lot quantity above the safe range | Refused by a fixed cap; the lot shows no plan | C01 | API test | implemented |
| AB7 | Stale edit | Two sessions edit the draft; the second saves old data | 409 `STALE_VERSION` | D12 | API test | implemented |
| AB8 | Lost answer resend | The answer of a standard write is lost; another session changes, publishes, or deletes the draft; the client sends again. Or two sends of one key run in parallel. Or one key comes with another body or another slug. Or one key comes in upper case and in lower case. Or the resend reaches a server without the route | The resend returns the first result and has no second effect. Parallel sends: one effect, and each answer is the first result. Another body or slug: 409 `IDEMPOTENCY_CONFLICT`. The two letter cases are one key. A state refusal comes only after the key check. A generic 404 `NOT_FOUND` or a 422 `VALIDATION_ERROR` answer to a resend comes before the key check: it keeps the outcome uncertain, with the key and the payload, for the four standard writes and for the decision. A 422 `SAMPLING_STANDARD_INCOMPLETE` or `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` answer to a publish resend comes after the key check: a confirmed failure | S11, T08, FS12, DS-M07 | API test (held lock) + FE logic test | implemented |
| AB9 | Oversized body | A body above 64 KiB, a range with eight cells or one level twice, or a text above its maximum | 413 or 422; nothing saved | S06, S22 | API test + shared schema test | implemented |
| AB10 | Guard bypass | A direct database write: an insert with `PUBLISHED`; an update to `PUBLISHED` with a gap, a missing cell, or 51 ranges; a cell change while a save, a delete, or a publication holds the row lock; a publish from a `REPEATABLE READ` transaction after another session deleted a cell; an insert of a range under a standard that another transaction creates and publishes | The database refuses each. The range insert runs while the creating transaction is open, and its refusal is the error of the matrix guard, not the FK error (SQLSTATE 23503). A draft delete still removes its matrix by the cascade. The cell change fails at once and no deadlock forms. A publish with 50 ranges passes | BR2, BR5, C01, D13, D14 | API test (database, held lock, two connections) | implemented |
| AB11 | Delete races save | Session A confirms "Hapus Draft" on row version 4; session B saves version 5 first | 409 `STALE_VERSION`; the draft of B stays | D12 | API test | implemented |
| AB12 | Changed stored plan | A direct update or delete of a stored plan row, or a delete of its decision | The database refuses it | BR12, S13 | API test (database) | implemented |
| AB13 | Stale plan | A client sends a decision item with one of three plan keys. One: the lower-case digest of the plan on the locked lot. Two: another lower-case digest of 64 characters (another version is active, the unit changed, or the key is invented). Three: a digest of 64 characters with one capital letter A–F or more | One: the decision is stored, with the plan that the server computed. Two: 409 `SAMPLING_PLAN_CHANGED`, nothing stored for any item. Three: 422, nothing stored, the same as a key of another length | BR12, S10 | API test | implemented |
| AB14 | Changed history | A direct update or delete of a row of `qc_sampling_standard_events` | The database refuses it. A later replay returns the same first result | S11, S17 | API test (database) | implemented |
| AB15 | Decision key reuse | One idempotency key of a decision comes again with another plan key, or once with the field and once without it. Or a retry without the field, started before the deploy, comes after it | 409 `IDEMPOTENCY_CONFLICT`. The old retry is a replay of its first result | S11, T08, H06 | API test | implemented |

## Approach

One approach: a versioned master with a publish step, and a server-side plan.

- The plan is computed in `apps/api` and sent with the Incoming detail. The web app shows it and
  computes nothing (FA01). So the calculation is not in `@erp/shared`; only the wire schemas are.
- Version 1 is published by Kepala QC from a built-in template (user 2026-12-04):

| Way for version 1 | Cost | Risk | Reversible |
|---|---|---|---|
| Built-in template, Kepala QC publishes (chosen) | One constant of 15 ranges and 105 cells in `apps/api`; publish checks the document fields | Production has no active version until Kepala QC publishes. Until then a lot shows "Standar sampling belum berlaku" and a decision still works (BR13) | yes |
| Insert IK.QC.01.01 Rev 00 in the migration | One SQL block | The document code of one organization is in a product migration (`AGENTS.md` → Project) | a new version replaces it, the row stays |
| One-time script at deploy | Data in `prisma/seed-data/`, one runbook step | The step can be forgotten. `prisma/seed.ts` itself rewrites accounts and passwords (`apps/api/src/lib/seed-guard.ts:1-6`), so it is not a production step | yes |

The template fills: the matrix, AQL 4.0, the basis text, Level II (the general level of
ISO 2859-1), full-inspection limit 0, and today as the effective date. The document code and the
revision stay empty.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Draft: hard delete. Published version and stored plan: never deleted | BR2, BR4, BR12 |
| D12 | Draft save, publish, and delete each match `status` and `expected_version`, in one conditional write or under the row lock. Stale → 409 `STALE_VERSION` | AB7, AB11 |
| D13 | Partial unique index for the one draft; unique `version_number`; CHECK rules on rows (Ac below n unit); insert guard, publish guard with the range policy and the limit of 50 ranges, matrix guard, and frozen plan guard (`data.md` → Data rules) | BR2, BR3, BR5, BR12, AB1, AB3, AB10, AB12 |
| D14 | Each standard write takes its key lock first. A create then takes the table lock; a save, a publish, and a delete then take the standard row lock. Publish checks BR5 and the date under that lock. A matrix trigger locks the parent `FOR SHARE NOWAIT` before it reads its status; an insert or an update needs a visible `DRAFT` parent. The guards refuse an isolation level that is not `read committed`. The seed and the create take one table lock | AB2, AB8, AB10 |
| D10, FD04 | Paged list, `take` 1–500 with default 25 (`zListTake`, ADR 0026), fixed order, no dynamic sort | user 2026-12-04 |
| S05 | The standard has no row scope. The plan of a lot keeps the PO category grant of the Incoming detail | AB4 |
| S10 | The server computes and stores the plan. A decision item carries only the key of the plan that the operator saw; the server compares it with its own plan on the locked lot and never stores from it | BR12, AB5, AB13 |
| S11 | Applied to the four standard writes: an `idempotency_key`; a lock on scope and the lower-case key before the replay read and every state guard; a request hash of slug, body without the key, and delete query; a domain 404 code for a missing standard; scope and key unique in `qc_sampling_standard_events`; the first result stored in the transaction of the write (`flow.md` → Idempotency). The decision hash gets the plan key only when the item has it | AB8, AB15, DS-M07 |
| S14 | One dedicated key, `qc:sampling-standard:manage`, for the four writes; it is apart from the Incoming keys (user 2026-12-04). No second approver (user 2026-12-04). The event rows are the history of the standard: each holds the state before and after its write. No reason field: the user asked for none, and "Catatan" of the version holds the note of a change `[Guessing]` | BR14, AB14 |
| S17 | `qc_sampling_standard_events` is append-only: a trigger refuses every update and delete. No endpoint writes it apart from the four writes | AB14 |
| S03 | The request log keeps no body of a sampling standard request (`api.md` → Request bounds). The actor label is the account email, as in Incoming | `api.md` |
| S06, S22, C01 | `bodyLimit` 64 KiB; at most 50 ranges; exactly seven cells per range; a maximum on every number and text; `withListWindow` on the list; one lookup per lot (`api.md` → Request bounds) | AB6, AB9 |
| H06 | Additive only: optional `sampling_plan` on plain `z.object` response schemas, and one optional field on the decision item. A request without the field keeps its hash shape | `api.md` → Contract changes |
| J02 | No job | The calculation is bounded and synchronous |
| A02, A09 | Calculation and active version reader in `qc/internal/`; the calculation file is pure | `flow.md` |
| T13 | A golden fixture set for the plan calculation. Its cases are AC rows with values computed by hand; the user approves them in the start bundle | ADR 0019 |
| DS-M07, FS12 | The four new writes and the touched "Keputusan Kualitas" dialog use the shared outcome layer | `docs/DESIGN.md` → Known Deviations |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request and answers 2026-12-04; Problem and impact |
| C2 | Actors, permissions, scope | Clear | user 2026-12-04 (Kepala QC alone); key name and level are an ASSUMPTION |
| C3 | Scope and non-goals | Clear | user 2026-12-04 (rounds 1–4) |
| C4 | Rules and examples | Clear | BR1–BR16, AC1–AC40 |
| C5 | Data, lifecycle, delete strategy | Clear | BR2, BR4: published never deleted; a draft is hard-deleted (user 2026-12-04) |
| C6 | States and transitions | Clear | BR2, BR3: `DRAFT → PUBLISHED`; a draft can be deleted |
| C7 | UX flow and list mode | Clear | paged list (user 2026-12-04); screens named in Scope; layout in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AC15–AC17, AC21, AC22, AC29–AC40; AB1–AB15 |
| C9 | Integrations and background work | N/A | the calculation is synchronous and bounded; no job, no external call |
| C10 | Non-functional, privacy, compliance | Clear | activity log on every write (S02); the identity field is the account email of the actor, shown to readers of Incoming as today; "Catatan" is free text that every reader sees and the events keep, so the form warns against personal data; no request body in the log; 105 cells in the template, at most 350 cells in a published version (50 ranges × 7 levels) |
| C11 | Impact on modules and the contract | Clear | Incoming detail response and decision write (additive, H06); `rbac` key |
| C12 | Terminology | Clear | the new UI terms are in `docs/product-context.md` → Domain Vocabulary (T28, L366) |
| C13 | Completion signal | Clear | AC1–AC40 |

## Clarifications

### Session 2026-12-04

- Q: Role of the IQC application after this change? → A: the ERP replaces IQC (user)
- Q: Scope of the first change? → A: standard master and the plan per lot; decisions stay manual (user)
- Q: Meaning of "diatur manual oleh Kepala QC"? → A: a versioned standard; no adjustment per lot (user)
- Q: Box sampling? → A: units only for now (user)
- Q: Which quantity is the lot? → A: per `QCLot`, the quantity after the count; `received_qty` and "Sementara" before it (user)
- Q: When is the plan stored? → A: when the lot decision is recorded (user)
- Q: Who creates and publishes a version? → A: Kepala QC alone, one new key; readers of Incoming can view (user)
- Q: Units for AQL? → A: `PCS` only (user)
- Q: Inspection level? → A: one default level per version (user)
- Q: Source of version 1? → A: seed IK Rev 00, published (user)
- Q: List mode of "Standar Sampling"? → A: paged (user)
- Q: Editable parts of a draft? → A: every field, lot ranges included (user)
- Q: Fix of a wrong published version? → A: a new version; equal effective dates are allowed and the highest version number is active (user)
- Q: Decision without a plan? → A: allowed, with the reason on the page (user)
- Q: Drafts? → A: one draft at a time; a draft can be deleted (user)
- Q: A lot with unit `ROLL` (5 RM rows in the production copy)? → A: `PCS` only; `ROLL`, `ML`, and `KG` show "Tidak berlaku" (user)
- Q: Position holders of this job? → A: SA, ARC, BE, FE = Kujangga; QA = Mikael (user)
- Q (design): Place of the plan in the Incoming detail? → A: a column in the lot table and a line in the "Keputusan Kualitas" dialog; steps in a popover (user)
- Q (design): Entry of lot ranges in a draft? → A: the upper bound only; the lower bound follows the row above; the last range is open (user)
- Q (design): Place of the menu "Standar Sampling"? → A: the sidebar group "QC Incoming" (user)
- ASSUMPTION: a lot without HOLD shows the plan stored with its latest decision that is not corrected; a lot with HOLD shows the plan of the active version
- ASSUMPTION: "Buat Versi Baru" without an active version copies the published version with the highest number (AC3, user 2026-12-05); without any published version the draft starts from the built-in template (BR15)
- ASSUMPTION: the new key is `qc:sampling-standard:manage`, level `full`, group "QC — Standar Sampling", and depends on `qc:incoming:read`; the start bundle shows it
- ASSUMPTION: the effective date of a version at publish is today or later (Asia/Jakarta); the seed of version 1 is the exception `[Guessing]`
- ASSUMPTION: a version gets its number at publish (1, 2, 3 … without gaps); a draft has no number
- ASSUMPTION: each decision of a lot stores the plan at its own time; a decision recorded before this change has no plan and shows "—"
- ASSUMPTION: a correction of a decision does not change its stored plan
- ASSUMPTION: a `PCS` lot above 999.999.999.999 shows no plan (the limit of the IQC calculation)
- ASSUMPTION: the UI terms are "Standar Sampling", "Rencana Sampling", "Matriks AQL", "Level inspeksi", "n unit", "Ac / Re", "Terbitkan", "Draft", "Aktif", "Sementara", and "Tidak berlaku"; a plan task adds them to `docs/product-context.md` (L366)
- Q (design): How does version 1 reach production? → A: a built-in template; Kepala QC fills the document fields and publishes version 1; development and staging get IK Rev 00 from the seed (user). This replaces the answer "seed IK Rev 00, published" for production
- ASSUMPTION: the template fills Level II and full-inspection limit 0; Kepala QC sets Level III and limit 3 for IK.QC.01.01 Rev 00; the start bundle shows it

### Session 2026-12-04 — DESIGN review r1

Review record: `docs/reviews/2026-12-04-qc-sampling-standard-design-r1.md`.

- Q (review F4): The active version changes while "Keputusan Kualitas" is open? → A: refuse the decision and ask the operator to check again (user). BR12 changed
- Q (review F9): A decision request that carries plan values? → A: 422, nothing stored (user). AC20 and AB5 changed
- Q (review F5): Relation of Ac and n unit? → A: Ac is below n unit in every cell, also at a full inspection (user). BR5 and BR10 changed
- Q (review F15): Who sees the draft? → A: every reader of Incoming, read-only (user). BR14 changed
- BR13 now names the reason "quantity above 999.999.999.999". It was the ASSUMPTION row above, accepted at the Ready stop. An empty unit counts as a unit that is not `PCS` (BR7)
- ASSUMPTION: a decision item without the plan key skips the plan check, so a browser tab with the old code still works after a deploy; the web app always sends the field (field renamed in review r2)
- ASSUMPTION: the text bounds are 50 (Kode Dokumen), 20 (Revisi), 200 (Dasar Standar), and 1.000 (Catatan) characters; AQL is at most 1.000; the full-inspection limit is at most 1.000.000 `[Guessing]`
- ASSUMPTION: the "Keputusan Kualitas" dialog adopts the uncertain-outcome states of DS-M07 in this change; the "Hitung Kuantitas" dialog does not
- ASSUMPTION: the golden fixture cases of the plan calculation are the AC rows; the approval of the start bundle is their approval (T13)

### Session 2026-12-04 — DESIGN review r2

Review record: `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md`.

- Q (review F4): The plan that the operator saw differs from the plan on the locked lot, by a background reload or a unit rename? → A: refuse when the plan of a lot differs, for any cause (user). BR12, AB13, and AC35 changed; AC37 added
- The check is per lot now. A decision that holds no lot with a changed plan is not refused after a version change. This replaces the ASSUMPTION of review r1 about a decision without a `PCS` lot
- ASSUMPTION: the dialog keeps the plans of its open and replaces them only on "Tampilkan Rencana Terbaru"
- ASSUMPTION: the UI terms "Tampilkan Rencana Terbaru" and "Rencana berubah" are new
- ASSUMPTION: when both causes of a full inspection hold, the steps show the limit cause (AC36)
- ASSUMPTION: the actor label of a version is the account email, as the Incoming detail shows it today
- ASSUMPTION: the request log keeps no body of a sampling standard request; the event row is the record of the content
- ASSUMPTION: the development seed does nothing when any version exists, a draft too (`data.md` → Seed)
- ASSUMPTION: an event row has no reason field (S14) `[Guessing]`; the start bundle shows it

### Session 2026-12-04 — DESIGN review r3

Review record: `docs/reviews/2026-12-04-qc-sampling-standard-design-r3.md`.

- BR12 keeps its text. Two more cases follow from it: a unit rename between two units that are not `PCS` (AC38), and a lot that leaves or enters the dialog (AC39)
- ASSUMPTION: the warning of the dialog reads "Lot atau rencana sampling berubah sejak dialog dibuka. Periksa data terbaru sebelum menyimpan."
- ASSUMPTION: "Catatan" gets the hint "Catatan terlihat oleh semua pembaca dan tersimpan permanen. Jangan isi data pribadi."
- ASSUMPTION: a missing standard answers 404 `SAMPLING_STANDARD_NOT_FOUND` on the sampling standard endpoints

### Session 2026-12-04 — DESIGN review r4

Review record: `docs/reviews/2026-12-04-qc-sampling-standard-design-r4.md`.

- The lots of "Keputusan Kualitas" stay the counted lots with HOLD, as today. A lot that is outside that set before and after a reload raises no warning (AC40). A lot of the dialog that leaves the set, for example by a reversed count, raises the warning

### Session 2026-12-04 — PLAN review r1

- The review changed no BR, AC, or AB row. Its 22 findings are in
  `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md`.
- Author finding while planning T6: `api.md` → Request bounds gets two rows of the database
  rules of `data.md`. One `lot_min` comes once in a request, and `lot_max` is empty or at least
  `lot_min`. Without them such a save reaches the unique key or the CHECK of the range. The
  service is not written yet, so its answer is not known. An unmapped database error would be a
  500: that is the risk.
- `ASSUMPTION`: the first version step of the seed writes no event row (plan note N6). An event
  needs an idempotency key, and the seed has none.
  Superseded (plan change 2026-12-06, T43): the step writes the events `CREATED` and `PUBLISHED`
  with a seed idempotency record (QA Q16). `data.md` → Seed holds the current rule.
- `ASSUMPTION`: `ARC` commits reach `feature/qc-aql-engine` through a PR of the `ARC` holder
  (plan → Commit attribution). The commits of this branch are unsigned.

### Session 2026-12-04 — PLAN review r2

- The review changed no BR, AC, or AB row. Its 25 findings are in
  `docs/reviews/2026-12-04-qc-sampling-standard-plan-r2.md`.
- Wire form (`api.md` → Request bounds): the open range sends `lot_max` as the JSON value `null`.
- `ui.md` → States gets three lines from the review. One: a reload of the Incoming detail that
  ends access hides the detail and the dialog, also during an uncertain decision. Two: a
  temporary failed reload keeps the last detail only during a decision recovery. Three: a lost
  answer whose dialog is closed shows its `Alert` on the page. The texts are existing ones:
  "Periksa Akses" of the Tracking page, and the DS-M07 `Alert`.
- The fork SHA is the contract commit (`orchestrator` O5). The test reset commit comes after it.

### Session 2026-12-04 — PLAN review r3

- The review changed no BR, AC, or AB row. Its 12 findings are in
  `docs/reviews/2026-12-04-qc-sampling-standard-plan-r3.md`.
- `flow.md` → plan of a lot now says what "one read" is: one statement per table of the version,
  and one statement for the stored plans of all decisions.
- `ui.md` → States: a "Kirim Ulang" answered 401 or 403 shows "Periksa Akses". A change of the
  session ends a decision recovery, and the page shows its loading state, never the old detail.
- The Incoming detail key gets the session scope (plan note N16), as the Tracking keys have it.

### Session 2026-12-04 — PLAN review r4

- The review changed no BR, AC, or AB row. Its 8 findings are in
  `docs/reviews/2026-12-04-qc-sampling-standard-plan-r4.md`.
- The scope in the key is not enough alone. The Incoming detail also gets a cleanup of the
  other scopes and a guard around its read, as Tracking has them (plan note N16).
- `ui.md` → States: a "Kirim Ulang" refused for access shows "Periksa Akses", which only reads.
  The PLAN review r5 session below corrects the rule that decides it.

### Session 2026-12-04 — PLAN review r5 (SA follow-up)

- The review changed no BR, AC, or AB row. Its 6 findings are in
  `docs/reviews/2026-12-04-qc-sampling-standard-plan-r5.md`.
- `ui.md` → States: the effect on the session decides, not the status code. An access refusal
  that leaves the session unchanged keeps the key and the payload, and shows "Periksa Akses". A
  refusal that ends the session drops them: a 401 that the session refresh cannot repair, or a
  403 of an inactive account.
- `ui.md` → States: the notice "Status penyimpanan belum pasti" of the Incoming detail needs an
  unchanged session (a 403 or a 404). A 401 that ends the active session is a session change.
  A 401 that the session refresh repairs is not: the page gets the answer of the repeated
  request.
- These text fixes are `SA` work. The `SA` holder made them after the boundary question, and
  handed back to `ARC` (plan ledger row `sa-follow-up`).
- Q: The `SA` holder continues for these text fixes, then hands back to `ARC`? → A: yes (user,
  2026-12-04).
- Q: The review cap of 5 is reached with medium findings open. What is the next step? → A: one
  more PLAN round, round 6, with the same reviewer (user, 2026-12-04).

### Session 2026-12-04 — PLAN review r6 (SA follow-up)

- The review changed no BR, AC, or AB row. Its 3 findings are in
  `docs/reviews/2026-12-04-qc-sampling-standard-plan-r6.md`.
- `ui.md` → States: the page states after a session change hold while the page stays open. The
  end of an act-as session opens the user page, and an inactive account opens the login page.
- Q: The `SA` holder continues for these text fixes, then hands back to `ARC`? → A: yes (user,
  2026-12-04).
- Q: Round 6 was the last allowed round, and one medium finding was open. What is the next
  step? → A: one more PLAN round, round 7, with the same reviewer (user, 2026-12-04).

### Session 2026-12-04 — PLAN review r7 (SA follow-up)

- Round 7 answered `APPROVED` with four low findings
  (`docs/reviews/2026-12-04-qc-sampling-standard-plan-r7.md`). No BR, AC, or AB row changed.
- `ui.md` → States: the act-as end and the inactive account are examples of a session change
  that leaves the page, not the full list.
- Q: The `SA` holder continues for this wording fix, then hands back to `ARC`? → A: yes (user,
  2026-12-04).

### Session 2026-12-04 — start bundle and PR base merge (SA follow-up)

- Q: Does "ya lanjutkan" approve the six questions of the start bundle with the recommended
  values? → A: yes (user, 2026-12-04). The plan records it (`Execution Context` → Start bundle).
- `origin/staging` moved 190 commits after the plan base. The branch merged it (`13f5a516d`).
  It holds ADR 0026 (`docs/architecture/0026-paged-list-take-500.md`): each paged list takes 1
  to 500 rows, default 25.
- Q: Does the list of versions follow ADR 0026? → A: yes (user, 2026-12-04). AC27 changes its
  example from 20 to 25 rows per page and adds the 422 for `take` 501. BR16 does not change.
- `ui.md` → List loading mode and List state in the URL: the page size is 25.
- The code citations of this file name the merged lines of `schema.prisma` and
  `incoming.service.ts`. No cited line changed its content.
- Q: The `SA` holder continues for this change, then hands back to `ARC`? → A: yes (user,
  2026-12-04).

### Session 2026-12-04 — PLAN delta review d1 (SA follow-up)

- The delta round answered `REVISE` with four findings
  (`docs/reviews/2026-12-04-qc-sampling-standard-plan-d1.md`). No BR, AC, or AB row changed.
- `ui.md` → Standar Sampling list → Pager: the row names the size select (10 to 500, default
  25) and its `take` param (F3).
- Q: The `SA` holder continues for this row, then hands back to `ARC`? → A: yes (user,
  2026-12-04).

## Ready

Ready: 2026-12-04, Kujangga (`SA`)

### SA hand-off (2026-12-04)

- SA executor: claude:fable (the session of Kujangga).
- Self-review SA (`feature-design` step 6 part A): pass. Every user answer is in the README or
  `ui.md`. Each assumption is an `ASSUMPTION` row. Each AC is a testable case. `ui.md` has the
  Screen flow, the Screen design decisions before the `Elements` tables, and no empty
  permission cell.
- Hand-off to: `ARC` (Kujangga). Files for `ARC`: `api.md`, `data.md`, `flow.md`, the plan.

Open questions for `ARC`:

- The identifier of a version in the URL (`$slug`): a draft has no version number.
- The level and the dependency of `qc:sampling-standard:manage` (ASSUMPTION row).
- The fixed caps of AB6: ranges per version and the largest lot quantity.
- The idempotency of the four new writes (DS-M07, FS12).
- The lock that keeps "at most one draft" and "publish once" (AB2, AB3).

## Open questions

- Does IK Rev 00 need a Rev 01 for ISO 2859-1:2026? — owner: user (QA), blocks: nothing; it would be a new version
