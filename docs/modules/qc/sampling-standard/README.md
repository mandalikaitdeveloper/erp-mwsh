# QC — sampling standard and sampling plan per lot

Status: designed (module docs written; no plan yet; branch `feature/qc-aql-engine`)
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)
Owner modules: backend `apps/api/src/modules/application/qc/sampling-standard/` (new), `qc/internal/` (plan calculation and active version reader), `qc/incoming/` (plan read and plan write); contract `packages/shared/src/qc/sampling-standard/` (new), `packages/shared/src/qc/incoming/`; frontend `apps/web/src/features/qc/sampling-standard/` (new), `apps/web/src/features/qc/incoming/`
Base path: `/api/app/qc`
Plans: none yet (`feature-plan` adds it)

## Purpose

QC decides each Incoming lot by hand today. The ERP gives no sample size and no accept or reject
limit. This change brings the AQL calculation of the IQC application into the ERP. Kepala QC
maintains the sampling standard as versions, without a deploy. Each `PCS` lot in Incoming shows
its sampling plan: the units to inspect (n unit) and the limits Ac and Re.

## Problem and impact

- Problem: the ERP records a quality decision as typed GOOD and REJECT quantities
  (`apps/api/prisma/schema.prisma:3299-3300`). No rule tells QC how many units to inspect.
- Problem: the AQL calculation exists only in the IQC application, a separate repository
  (`iqc-mandalika/packages/shared/src/sampling/sampling.calc.ts:240`). Its standard changes only
  through a seed; the screen to edit it was never built (`iqc-mandalika/docs/07-akun-peran-master.md:85-96`).
- Who has it: Kepala QC (owns the standard) and QC staff (inspect and decide lots).
- Outcome: Kepala QC publishes a new version of the standard in the ERP. Every `PCS` lot shows
  its plan with the calculation steps. Every new decision keeps the plan that applied.
- Success signal: a new version takes effect without a deploy; AC1–AC26 pass.
- Direction (user 2026-12-04): the ERP replaces the IQC application. This change is the first
  step. It does not change the IQC repository.
- Non-goals of this change: box sampling (box count, box numbers, units per box); inspection
  results (defect counts); a decision proposed from Ac and Re; an adjustment per lot by Kepala
  QC; a level exception per RM category; switching rules; major and critical defect classes;
  the SPT and Berita Acara documents; export or print of the standard.
- Affected modules and data: `qc` Incoming (lot read, decision write), `rbac` (one new key), new
  tables for the standard and its matrix, a plan snapshot on the decision.

## Codebase findings

- Exists: the Incoming flow `AWAITING_RECEIPT → QUANTITY_CHECK → QUALITY_CHECK →
  INSPECTION_COMPLETED` (`apps/api/prisma/schema.prisma:2996`); one `QCLot` per receipt item with
  `received_qty`, `accepted_qty`, and `counted_at` (`schema.prisma:3226`, `:3227`, `:3236`).
- Exists: `recordDecisions` writes immutable `QCDecision` rows
  (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:1469`, `:1509`). One lot can
  take several decisions while HOLD remains (count-decision-ux BR8, BR9).
- Exists: the `Keputusan Kualitas` action shows only for a counted lot with HOLD above 0
  (`apps/web/src/features/qc/incoming/components/incoming-detail.tsx:55`, `:187`;
  `incoming-decision-dialog.tsx:43`). The lots show per receipt item in `incoming-lots.tsx`.
- Exists: the unit of a line is the snapshot `uom_snapshot` (`schema.prisma:3193`), copied from the
  PO line `rm_uom_snapshot` (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:597`).
  The detail returns it as `rm.uom`, with the RM unit name as fallback (`incoming.service.ts:337`;
  `packages/shared/src/qc/incoming/incoming.schema.ts:49`).
- Exists: the unit is free text of the `units` master. The seed writes `PCS`
  (`apps/api/prisma/seed-data/rm.json:35`). A production copy (dump 2026-12-02) writes `Pcs`: 428 RM
  rows, then `ML` 29, `ROLL` 5, `KG` 2. Its PO lines hold `Pcs` 567, `ML` 38, `ROLL` 2. So the
  `PCS` test must ignore case and outer spaces, as IQC `normalizeUom` does
  (`iqc-mandalika/packages/shared/src/arrival/arrival.checks.ts:96`).
- Exists: `UnitConversion` belongs to `Item` only (`schema.prisma:3849`, `:3918`). `RawMaterial`, the
  PO line, and the QC line hold one unit and no conversion. This change needs no conversion.
- Exists: that production copy has no `qc_incomings`, `qc_lots`, or `qc_decisions` row. No
  production decision exists without a plan yet.
- Exists: QC keys `qc:incoming:*` with levels (`packages/shared/src/rbac/permission-levels.ts:206-212`)
  and the sidebar group "QC Incoming" (`apps/web/src/components/layout/sidebar.config.ts:397`).
- Reuse: the IQC pure functions `calculateSampling`, `integerSqrt`, and the AQL lookup
  (`iqc-mandalika/packages/shared/src/sampling/sampling.calc.ts:116`, `:230`, `:240`), the step
  formatter (`sampling.format.ts`), and the 105-cell fixture `SAMPLING_STANDARD_V1`
  (`sampling.fixtures.ts:27-43`). The repositories are separate, so reuse is a copy into the ERP.
- Reuse: `BUSINESS_TIME_ZONE` = `Asia/Jakarta` for the effective date (`packages/shared/src/lib/period-month.ts:11`).
- Affected: the Incoming detail response and page, and the decision write path, gain the plan.
- Not found in the ERP: a box count, a quantity per box, an inspection level, a defect count, a
  sampling table, or a role seed named Kepala QC (roles are table-driven).
- Not found in IQC: a write route for the standard (`sampling.schema.ts:8-10`, read only).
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
| Reader of Incoming | See the standard versions, the matrix, and the plan of a lot | `qc:incoming:read` (existing, level `view`) | PO category grant for a lot; none for the standard | planned |
| Kepala QC | Create, edit, delete a draft; publish a version | `qc:sampling-standard:manage` (new; proposed level `full`, depends on `qc:incoming:read`) | all (no scope) | planned |
| QC staff | Decide a lot; the plan is stored with the decision | `qc:incoming:decide` (existing) | PO category grant | planned |

A system position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

In scope:
- The sampling standard as versions: draft, publish, active version by effective date.
- The screen "Standar Sampling": list of versions, one version with its matrix, edit of a draft.
- The built-in template of 105 cells, and the development seed of IK.QC.01.01 Rev 00.
- The sampling plan of each `PCS` lot in the Incoming detail, with its calculation steps.
- The plan snapshot stored with each new quality decision.

Out of scope: the non-goals in Problem and impact. Each one is a later change.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A sampling standard version holds: document code, revision, basis, AQL value, default inspection level, full-inspection limit, effective date, notes, and the AQL matrix (lot ranges × seven levels; each cell has n unit and Ac). Re is always Ac + 1 | user 2026-12-04; IQC sampling BR1 | service, DB constraint | planned |
| BR2 | A version is `DRAFT` or `PUBLISHED`. A published version and its matrix never change and are never deleted. A change is a new version | user 2026-12-04; IQC sampling BR1, BR14 | service, DB constraint | planned |
| BR3 | At most one draft exists at a time. "Buat Versi Baru" copies the active version into the draft | user 2026-12-04 | service, DB constraint | planned |
| BR4 | Kepala QC can change every field of a draft (BR1) and can delete the draft | user 2026-12-04 | service | planned |
| BR5 | Publish is refused unless: the document code and the revision are filled; every level has a cell in every range; the ranges are contiguous, do not overlap, and the last range has no upper bound; n unit ≥ 1; Ac ≥ 0 | IQC sampling data rules (range policy); user 2026-12-04 (template) | service, DB constraint | planned |
| BR6 | The active version is the published version with the latest effective date on or before today in Asia/Jakarta. On equal dates the highest version number is active | user 2026-12-04 | service | planned |
| BR7 | AQL applies only to a lot whose unit is `PCS`. The test ignores case and outer spaces (`Pcs` is `PCS`). Any other unit shows "Tidak berlaku" | user 2026-12-04; IQC sampling BR5; `arrival.checks.ts:96` | pure calculation | planned |
| BR8 | The lot quantity of the plan is `accepted_qty` of the `QCLot` after its count. Before the count the plan uses `received_qty` and is marked "Sementara" | user 2026-12-04 | service, pure calculation | planned |
| BR9 | Lookup: the cell of the active version, its default level, and the range that holds the lot quantity gives n unit, Ac, and Re. A lot below the first range uses the first range | IQC sampling BR6 | pure calculation | planned |
| BR10 | Full inspection: a lot at or below the full-inspection limit, or not larger than n unit of its cell, is inspected in full (n unit = lot) with the Ac and Re of its cell | IQC sampling BR6 | pure calculation | planned |
| BR11 | The plan shows its calculation steps with the values of the lot | IQC sampling BR9; user 2026-12-04 (scope) | pure calculation, page | planned |
| BR12 | Until a decision, the plan is computed on read from the active version. Each quality decision stores the plan that applied (version, level, range, n unit, Ac, Re, lot quantity). A stored plan never changes | user 2026-12-04 | service | planned |
| BR13 | A lot without a plan can still be decided. The page shows the reason; the decision stores no plan. Reasons: no active version, unit not `PCS`, or a `PCS` quantity that is not a whole number | user 2026-12-04 | service, page | planned |
| BR14 | Only an actor with `qc:sampling-standard:manage` creates, edits, deletes, or publishes. A reader of Incoming sees the versions and the plans | user 2026-12-04 | route, page | planned |
| BR15 | The product holds one built-in template: the 105 cells of IK.QC.01.01 Rev 00 (ISO 2859-1:1999, AQL 4.0, levels S1–III), without a document code or a revision. The first draft of a deployment starts from it. Kepala QC fills the document fields and publishes version 1. The development seed publishes IK.QC.01.01 Rev 00 as version 1 (Level III, full-inspection limit 3, effective 2026-07-13) | user 2026-12-04 (second answer); `sampling.fixtures.ts:27-58` | service, seed | planned |
| BR16 | The list of versions is paged | user 2026-12-04 (`AGENTS.md` → Open decisions) | page | planned |

## Acceptance criteria

All examples use version 1 (BR15) unless they say otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR15 | Given a deployment without a version, when Kepala QC clicks "Buat Versi Baru", then the draft shows 15 ranges × 7 levels, the cell 3.201–10.000 × Level III shows n 315, Ac 21, Re 22, and "Kode Dokumen" and "Revisi" are empty | `/qc/sampling-standard/$slug` | API test + QA black box |
| AC2 | BR2 | Given published version 1, when a client sends an edit or a delete for it, then the API refuses it and version 1 does not change | - | API test |
| AC3 | BR3 | Given no draft, when Kepala QC clicks "Buat Versi Baru", then a draft opens with the 105 cells and settings of the active version | `/qc/sampling-standard` | API test + QA black box |
| AC4 | BR3 | Given one draft, when a client asks for a second draft, then the API refuses it and one draft remains | - | API test |
| AC5 | BR4 | Given a draft, when Kepala QC sets the cell 281–500 × Level III to n 50, Ac 5 and saves, then the draft shows n 50, Ac 5, Re 6 | `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC6 | BR4 | Given a draft, when Kepala QC deletes it, then the draft is gone and "Buat Versi Baru" shows again | `/qc/sampling-standard/$slug`, `/qc/sampling-standard` | API test |
| AC7 | BR5 | Given a stored draft with ranges 2–8 and 10–15 (9 is missing), when a client publishes it, then publish is refused with a message that names the gap. The screen cannot build this draft (`ui.md` → Range editing) | - | API test |
| AC8 | BR5 | Given a stored draft whose last range is 500.001–900.000, when a client publishes it, then publish is refused: the last range needs no upper bound | - | API test |
| AC9 | BR5 | Given a draft with a cell n 0 or Ac −1, when Kepala QC saves, then the field shows an error and nothing is saved | `/qc/sampling-standard/$slug` | shared schema test |
| AC10 | BR6 | Given version 2 published with effective date 2026-12-10, when a reader opens a lot on 2026-12-09 (Asia/Jakarta), then the plan uses version 1; on 2026-12-10 it uses version 2 | `/qc/incoming/$slug` | API test |
| AC11 | BR6 | Given versions 2 and 3 both published with effective date 2026-12-10, when a reader opens a lot on 2026-12-10, then the plan uses version 3 | `/qc/incoming/$slug` | API test |
| AC12 | BR7 | Given a lot with unit `ML`, when a reader opens the detail, then n unit and Ac / Re show "Tidak berlaku" | `/qc/incoming/$slug` | calculation test + FE UI test |
| AC13 | BR8 | Given a `PCS` lot received 152 and not counted, when a reader opens the detail, then the plan shows 50 pcs, Ac 5 / Re 6, marked "Sementara"; after a count of 150 it shows 32 pcs, Ac 3 / Re 4, without the mark | `/qc/incoming/$slug` | API test + FE UI test |
| AC14 | BR9 | Given a counted `PCS` lot of 10.000, then the plan shows 315 pcs, Ac 21 / Re 22 from the range 3.201–10.000 × Level III; a lot of 600.000 shows 315 pcs, Ac 21 / Re 22 from the range ≥ 500.001 | `/qc/incoming/$slug` | calculation test + API test |
| AC15 | BR9, BR10 | Given a counted `PCS` lot of 1, then the plan uses the first range (2–8) and shows 1 pcs (100 %), Ac 0 / Re 1 | `/qc/incoming/$slug` | calculation test |
| AC16 | BR10 | Given a counted `PCS` lot of 3, then the plan shows 3 pcs (100 %), Ac 0 / Re 1; a lot of 10 shows 3 pcs, Ac 0 / Re 1 | `/qc/incoming/$slug` | calculation test |
| AC17 | BR10 | Given an active version whose cell 16–25 × Level III has n 20, Ac 1, and a counted lot of 18, then the plan shows 18 pcs (100 %), Ac 1 / Re 2 | `/qc/incoming/$slug` | calculation test |
| AC18 | BR11 | Given the lot of AC14 (10.000), when the reader opens the steps, then they show the lot 10.000, Level III, the range 3.201–10.000, and the result 315 pcs, Ac 21 / Re 22 | `/qc/incoming/$slug` | calculation test + FE UI test |
| AC19 | BR12 | Given a lot of 10.000 decided on 2026-12-05 under version 1, and version 2 (cell n 200, Ac 14) effective 2026-12-10, when a reader opens the lot on 2026-12-11, then the decision still shows version 1, 315 pcs, Ac 21 / Re 22 | `/qc/incoming/$slug` | API test + QA black box |
| AC20 | BR12 | Given a client that sends plan values in the decision request, then the stored plan is the server calculation, not the sent values | - | API test |
| AC21 | BR13 | Given a `PCS` lot of 100,50, when a reader opens the detail, then the plan shows "Qty lot PCS bukan bilangan bulat"; a decision on it returns success and stores no plan | `/qc/incoming/$slug` | API test + FE UI test |
| AC22 | BR13 | Given no active version (today is before every effective date), when a reader opens a `PCS` lot, then the page shows "Standar sampling belum berlaku" and a decision still succeeds | `/qc/incoming/$slug` | API test |
| AC23 | BR14 | Given a user with `qc:incoming:read` and without `qc:sampling-standard:manage`, when the user opens the standard, then the versions show and no create, edit, delete, or publish control shows; a direct API call for each returns 403 | `/qc/sampling-standard` | API test + FE UI test |
| AC24 | BR16 | Given 3 versions, when a reader opens the list, then the list shows them newest first with status, effective date, and an "Aktif" mark on the active one | `/qc/sampling-standard` | FE UI test + QA black box |
| AC25 | BR7 | Given a counted lot of 150 with unit `Pcs`, when a reader opens the detail, then the plan shows 32 pcs, Ac 3 / Re 4, as for `PCS`; a lot with unit `ROLL` shows "Tidak berlaku" | `/qc/incoming/$slug` | calculation test |
| AC26 | BR5, BR15 | Given the draft of AC1, when Kepala QC publishes it with an empty "Kode Dokumen", then publish is refused. After Kepala QC enters IK.QC.01.01, Rev 00, Level III, limit 3, and today as the effective date, publish succeeds: the version is version 1 and is active | `/qc/sampling-standard/$slug` | API test + QA black box |

QA scope: report needed: black box AC1–AC26, white box BR1–BR16.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Changed standard | A client edits or deletes a published version or its cells | Refused; no change | BR2, D13 | API test | planned |
| AB2 | Publish race | Two parallel publish requests for one draft, or an edit that races the publish | One publish; the edit after it is refused | BR2, D12, D14 | API test | planned |
| AB3 | Two drafts | Two parallel "Buat Versi Baru" requests | One draft; the other is refused | BR3, D13 | API test | planned |
| AB4 | Cross-scope read | N/A for the standard: it has no scope. A lot plan follows the existing PO category grant of the Incoming detail | Existing 403 of the detail | S05, S09 | existing Incoming tests | planned |
| AB5 | Tampered plan | A client sends n unit, Ac, or a version id with a decision | The server computes the stored plan | BR12, S10 | API test | planned |
| AB6 | Costly matrix | A draft with thousands of ranges, or a lot quantity above the safe range | Refused by a fixed cap; the lot shows no plan | C01 | API test | planned |
| AB7 | Stale edit | Two sessions edit the draft; the second saves old data | 409 `STALE_VERSION` | D12 | API test | planned |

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
| D12 | Draft save: one conditional write on `status` and `expected_version`. Stale → 409 `STALE_VERSION` | AB7 |
| D13 | Partial unique index for the one draft; unique `version_number`; CHECK rules on rows; triggers that refuse a change of a published version | BR2, BR3, AB1, AB3 |
| D14 | Publish locks the draft row, then checks BR5 and the date in the same transaction | AB2 |
| D10, FD04 | Paged list, take ≤ 100, fixed order, no dynamic sort | user 2026-12-04 |
| S05 | The standard has no row scope. The plan of a lot keeps the PO category grant of the Incoming detail | AB4 |
| S10 | The server computes and stores the plan. The decision request gets no plan field | BR12, AB5 |
| S11 | Not applied to the four standard writes: they post no stock, money, or document. Each is state-guarded and safe to send again (`flow.md` → publish) | DS-M07 through the 409 answers |
| S14 | Publish has its own key. No second approver (user 2026-12-04). Each version is its own before and after record | BR14 |
| S22, C01 | At most 50 ranges per version; bounds on every number; one lookup per lot | AB6 |
| H06 | Additive only: optional `sampling_plan` on two plain `z.object` response schemas | `api.md` → Contract changes |
| J02 | No job | The calculation is bounded and synchronous |
| A02, A09 | Calculation and active version reader in `qc/internal/`; the calculation file is pure | `flow.md` |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request and answers 2026-12-04; Problem and impact |
| C2 | Actors, permissions, scope | Clear | user 2026-12-04 (Kepala QC alone); key name and level are an ASSUMPTION |
| C3 | Scope and non-goals | Clear | user 2026-12-04 (rounds 1–4) |
| C4 | Rules and examples | Clear | BR1–BR16, AC1–AC26 |
| C5 | Data, lifecycle, delete strategy | Clear | BR2, BR4: published never deleted; a draft is hard-deleted (user 2026-12-04) |
| C6 | States and transitions | Clear | BR2, BR3: `DRAFT → PUBLISHED`; a draft can be deleted |
| C7 | UX flow and list mode | Clear | paged list (user 2026-12-04); screens named in Scope; layout in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AC15–AC17, AC21, AC22; AB1–AB7 |
| C9 | Integrations and background work | N/A | the calculation is synchronous and bounded; no job, no external call |
| C10 | Non-functional, privacy, compliance | Clear | activity log on every write (S02); no personal data; 105 cells per version |
| C11 | Impact on modules and the contract | Clear | Incoming detail response and decision write (additive, H06); `rbac` key |
| C12 | Terminology | Partial | new terms are an ASSUMPTION row; the user accepted the open item at the Ready stop; `feature-design` adds them to `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC26 |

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
- ASSUMPTION: "Buat Versi Baru" without an active version copies the latest published version; without any published version the draft starts from the built-in template (BR15)
- ASSUMPTION: the new key is `qc:sampling-standard:manage`, level `full`, group "QC — Standar Sampling", and depends on `qc:incoming:read`; the start bundle shows it
- ASSUMPTION: the effective date of a version at publish is today or later (Asia/Jakarta); the seed of version 1 is the exception `[Guessing]`
- ASSUMPTION: a version gets its number at publish (1, 2, 3 … without gaps); a draft has no number
- ASSUMPTION: each decision of a lot stores the plan at its own time; a decision recorded before this change has no plan and shows "—"
- ASSUMPTION: a correction of a decision does not change its stored plan
- ASSUMPTION: a `PCS` lot above 999.999.999.999 shows no plan (the limit of the IQC calculation)
- ASSUMPTION: the UI terms are "Standar Sampling", "Rencana Sampling", "Matriks AQL", "Level inspeksi", "n unit", "Ac / Re", "Terbitkan", "Draft", "Aktif", "Sementara", and "Tidak berlaku"; `feature-design` adds them to `docs/product-context.md`
- Q (design): How does version 1 reach production? → A: a built-in template; Kepala QC fills the document fields and publishes version 1; development and staging get IK Rev 00 from the seed (user). This replaces the answer "seed IK Rev 00, published" for production
- ASSUMPTION: the template fills Level II and full-inspection limit 0; Kepala QC sets Level III and limit 3 for IK.QC.01.01 Rev 00; the start bundle shows it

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
