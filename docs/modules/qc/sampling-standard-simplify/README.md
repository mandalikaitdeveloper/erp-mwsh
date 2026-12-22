# QC — sampling standard simplified (slice S1)

Status: implemented (plan: [`docs/plans/2026-12-09-qc-sampling-standard-simplify.md`](../../../plans/2026-12-09-qc-sampling-standard-simplify.md))
Owner modules: backend `apps/api/src/modules/application/qc/sampling-standard/`, `qc/internal/`, `qc/incoming/`; contract `packages/shared/src/qc/sampling-standard/`, `packages/shared/src/qc/incoming/`, `packages/shared/src/rbac/`; frontend `apps/web/src/features/qc/sampling-standard/`, `apps/web/src/features/qc/incoming/`
Base path: `/api/app/qc`
Since 2026-12-16, [lot-inspection](../lot-inspection/README.md) changes BR12 and BR13: the version choice belongs to the shown lot, and a later decision keeps the plan of the first one (BR44).
Changes: [`../sampling-standard/`](../sampling-standard/README.md) (the rules that this file replaces are listed in Scope)

## Purpose

Kepala QC finds the sampling standard hard to maintain, and QC cannot choose the standard that
fits a lot. This change makes each version a named standard that Kepala QC builds from an AQL
value, not from 105 typed cells. One version is the default. A permitted QC user picks another
version per lot, with a reason. The standard gets read, write, and publish permissions like the
other settings.

## Problem and impact

- Problem 1 (RBAC): one key `qc:sampling-standard:manage` holds create, edit, delete, and publish
  (`packages/shared/src/rbac/permissions.ts:210`). The read has no key of its own: it uses
  `qc:incoming:read` (`permission-dependencies.ts:181`, `sampling-standard/ui.md` → Screens).
  Other settings split read and write keys (`permissions.ts:12-19`).
- Problem 2 (setup): Kepala QC types 105 cells and fills eight fields before a publish
  (`sampling-standard/ui.md` → Version). The screen does not say who maintains the standard. The
  three states draft, published, and active by effective date confuse users (user 2026-12-08).
- Problem 3 (choice): the plan of a lot always uses the active version by date and its default
  level (`sampling-standard/README.md` BR6, BR9). QC cannot use a stricter or looser standard for
  one lot.
- Who has it: Kepala QC (maintains the standard), QC staff (decide lots).
- Outcome: Kepala QC creates a version by name and AQL value; the matrix fills itself. One
  version is the default. In "Keputusan Kualitas", a permitted user picks a version per lot.
- Success signal: AC1–AC33 pass; a new standard needs no typed cell.
- Non-goals (later slices, user 2026-12-08): S2 — count and decision in one flow, defect count
  in the sample with a proposed accept or reject, an Incoming worklist; S3 — the handover to the
  RM warehouse. Also out: switching rules (normal, tightened, reduced), double sampling, a
  default per RM category, a level choice apart from the version.
- Affected: `qc` sampling standard (versions, matrix, lifecycle, events), `qc` Incoming (plan
  read, decision write, plan snapshot), `rbac` (keys, role data migration).

## Codebase findings

- Exists: versioned standard `DRAFT → PUBLISHED`, one draft, active by `effective_from`
  (`apps/api/prisma/schema.prisma:3739-3769`). Event history `CREATED`, `UPDATED`, `PUBLISHED`,
  `DELETED` (`schema.prisma:3116-3121`). Plan snapshot per decision with `standard_id` and
  `level` (`schema.prisma:3800-3819`).
- Exists: the built-in template is ISO 2859-1 Tables I and II-A, AQL 4.0, normal single sampling
  (`qc/internal/sampling-template.shared.ts:1-4`). Its cells match the ISO arrow rule, for
  example 10.001–35.000 × III gives 315 / 21, the cell of the arrow target M
  (`sampling-template.shared.ts:67`).
- Exists: the four writes use `requirePerm(P.samplingStandardManage)`
  (`sampling-standard.route.ts:43-67`). Menu entry "Standar Sampling" in the group "QC Incoming"
  (`apps/web/src/components/layout/sidebar.config.ts:387`).
- Exists: the decision binds its submit to the shown plan through `sampling_plan_key`, refusal
  409 `SAMPLING_PLAN_CHANGED`, and the action "Tampilkan Rencana Terbaru"
  (`sampling-standard/README.md` BR12, AC35).
- Reuse: plan calculation `qc/internal/sampling-plan.calc.utils.ts`, active reader
  `qc/internal/sampling-standard.shared.ts`, outcome layer `@/hooks/use-command-outcome`.
- Practice: AQL and inspection level are agreed per product characteristic, and inspection
  starts at normal severity ([NIST/SEMATECH 6.2.3.1](https://itl.nist.gov/div898/handbook/pmc/section2/pmc231.htm)).
- Practice: SAP QM keeps sampling schemes and procedures as master data that the quality
  planner maintains; the lot sample is computed at lot creation; a quality engineer may reset it
  before results exist ([SAP Learning, sample determination](https://learning.sap.com/courses/implementing-sap-s-4hana-quality-management/setting-up-sample-determination_c29dda80-ff64-443e-bead-dc36904a7463), [help.sap.com](https://help.sap.com/saphelp_46c/helpdata/en/2d/351adc448c11d189420000e829fbbd/content.htm)).
- Practice: the table values of ISO 2859-1 match MIL-STD-105E, a public document
  ([MIL-STD-105D text](https://law.resource.org/pub/us/cfr/ibr/003/fedspec/MIL-STD-105D.PDF)) `[Likely]`.
- Practice (Fiori v1.154): a draft object shows its edit status; a routine task needs no
  wizard; one primary action per page ([draft handling](https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/object-handling/draft-handling), [wizard](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/usage), [action placement](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/action-placement)).
- Weak point (told to the user 2026-12-08): a free choice of version per lot lets an operator
  pick the loosest plan, and no ISO or SAP source endorses it. The user kept the free choice. The
  guards are: a dedicated key, a required reason, and "Arsipkan" for a version not to use.
- Recommendation: one slice (S1) on this branch; S2 and S3 as new PRD rows.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader of the standard | See the list, every version, and its matrix | `qc:sampling-standard:read` (new) | all | implemented |
| Editor of the standard | Create, edit, and delete the draft | `qc:sampling-standard:write` (new) | all | implemented |
| Publisher of the standard | Publish, set the default, archive, restore | `qc:sampling-standard:publish` (new) | all | implemented |
| QC staff, Kepala QC | Pick a version other than the default per lot at a decision | `qc:incoming:sampling-choose` (new) | PO category grant, as the decision | implemented |
| QC staff | Decide a lot with the default version | `qc:incoming:decide` (existing) | PO category grant | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

`qc:sampling-standard:manage` is removed. A system position passes every permission check. Do
not use it to show a 403 or a hidden control.

`qc:incoming:sampling-choose` depends on `qc:incoming:read`, `qc:incoming:decide`, and
`qc:sampling-standard:read` (`packages/shared/src/rbac/permission-dependencies.ts:167`). The
`qc:incoming:read` dependency adds to A3: the version choice reads the Incoming detail and the
`sampling-plans` route (`api.md`).

Deploy note: an access token keeps its permission list until it expires, at most
`ACCESS_TOKEN_TTL_SEC` (900 s by default, `apps/api/src/config/env.ts:45`). A role that held
`qc:sampling-standard:manage` gets the three new keys at its next token refresh. Until then, the
standard routes answer 403 for that session. An act-as session reads the role from the database
(`apps/api/src/middleware/auth.ts:55`), so it gets the new keys at once.

## Scope

In scope: named versions, a matrix filled from the AQL value with cell corrections, the
default version, archive and restore, the version choice per lot with a reason, the three
standard keys and the choose key, the role and data migration, the clear status labels.

This change replaces these rules of `../sampling-standard/README.md`: BR1 (fields), BR2
(lifecycle: the content stays frozen, the status and the default mark now change), BR3 (source of
a new draft), BR4 (draft fields: the ranges are fixed), BR5 (required fields), BR6 (active by
effective date), BR9 (lookup: the default or the chosen version), BR14 (permissions), and BR15
(template). BR7, BR8, BR10, BR11, and BR13 (the lot plan calculation) stay. BR12 (stored plan,
plan key) stays and gains the chosen version (BR12, BR13 here).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A version holds: a name, an AQL value, a default inspection level, the matrix (lot ranges × seven levels; each cell has n unit and Ac; Re = Ac + 1), a full-inspection limit, and the optional document code, revision, basis, and notes | user 2026-12-08 (name, fields) | service, DB constraint | implemented |
| BR2 | The name is required, at most 100 characters, and unique over all versions, case and outer spaces ignored | ASSUMPTION A9 | service, DB constraint | implemented |
| BR3 | The AQL value is one of 0,65 · 1,0 · 1,5 · 2,5 · 4,0 · 6,5 | user 2026-12-08 (AQL values) | shared schema | implemented |
| BR4 | When the AQL value of a draft is set, the matrix fills with ISO 2859-1 Tables I and II-A for that AQL: normal single sampling, the 15 lot ranges, levels S1–III. An arrow cell takes n unit and Ac of the plan that the arrow points to | user 2026-12-08 (matrix); ISO 2859-1; NIST 6.2.3.1 | service, pure calculation | implemented |
| BR5 | A draft cell can be corrected (n unit ≥ 1, 0 ≤ Ac < n unit). A cell that differs from the ISO value of its AQL shows the mark "Dikoreksi", on the draft and after publish | user 2026-12-08 (matrix) | service, page | implemented |
| BR6 | A change of the AQL value of a draft refills the whole matrix after a confirmation; the corrections are lost | ASSUMPTION A7 | page, service | implemented |
| BR7 | A version is `DRAFT`, `PUBLISHED`, or `ARCHIVED`. At most one draft exists. The draft can be deleted. The content and the matrix of a published or archived version never change, and it is never deleted. Only its status and its default mark change (BR9, BR10) | user 2026-12-08 (versions, archive); ASSUMPTION A8 (one draft) | service, DB constraint | implemented |
| BR8 | Publish is refused unless the name, the AQL value, and the default level are filled and the matrix is complete (the range policy of `../sampling-standard/README.md` BR5) | user 2026-12-08 (required fields) | service, DB constraint | implemented |
| BR9 | When at least one published version exists, exactly one published version is the default. The first publish makes its version the default. "Jadikan Default" moves the mark to another published version | user 2026-12-08 (default); ASSUMPTION A6 | service, DB constraint | implemented |
| BR10 | "Arsipkan" turns a published version that is not the default into `ARCHIVED`. "Pulihkan" turns it back into `PUBLISHED`. The default cannot be archived | user 2026-12-08 (archive) | service, DB constraint | implemented |
| BR11 | The effective date no longer selects a version. Until a decision, a lot shows the plan of the default version at its default level | user 2026-12-08 (default, level) | service | implemented |
| BR12 | In "Keputusan Kualitas" each decided lot with a plan carries one version, the default preselected. A user with `qc:incoming:sampling-choose` can pick any `PUBLISHED` version. Without the key the version is read-only. The plan uses the default level of the chosen version. A lot without a plan (`../sampling-standard/README.md` BR13) carries no version and no reason | user 2026-12-08 (choice, who, level); user 2026-12-09 (lot without a plan, review F10) | route, service, page | implemented |
| BR13 | A version other than the default needs a reason of 1–500 characters. The stored plan keeps the version, the reason, the actor, and whether the version was the default at the decision. "Riwayat" shows them; a later move of the default does not change them | user 2026-12-08 (reason); user 2026-12-09 (default at the decision, review F11); ASSUMPTION A10 (length) | shared schema, service, page | implemented |
| BR14 | A decision is refused with "Rencana sampling berubah" when the plan of a lot changed after the dialog opened: the chosen version left `PUBLISHED`, or the default moved for a lot on the default (rule BR12 of `../sampling-standard/README.md`) | existing BR12; user 2026-12-08 | service, page | implemented |
| BR15 | Keys: `qc:sampling-standard:read` sees; `qc:sampling-standard:write` creates, edits, and deletes the draft; `qc:sampling-standard:publish` publishes, sets the default, archives, and restores | user 2026-12-08 (three keys, publish scope) | route, page | implemented |
| BR16 | The migration gives `read`, `write`, and `publish` to every role with `qc:sampling-standard:manage`, and `read` to every role with `qc:incoming:read`. No role loses an action it has before the deploy. No role gets `qc:incoming:sampling-choose` from the migration | user 2026-12-08 (role migration) | migration | implemented |
| BR17 | The migration names each published version "Versi <n>". The version that is active on the deploy date becomes the default. The effective date stays on old versions as read-only history. Stored plans do not change | user 2026-12-08 (data migration; production data unknown) | migration | implemented |
| BR18 | The list and the version page show one status per version, "Draft", "Terbit", or "Arsip", and the mark "Default". A user without `write` and `publish` sees who maintains the standard | user 2026-12-08 (status, who) | page | implemented |
| BR19 | A version published before this change stays valid, also with an AQL value outside BR3 or with other ranges. It can be the default and can be chosen. Its matrix shows as stored, with the note "Matriks lama, tanpa pembanding ISO" and no "Dikoreksi" mark. A draft from before this change can be saved only after a new AQL value refills its matrix (BR6), and its cells stay exactly the ISO cells of that value: a legacy draft has no "Dikoreksi" mark, so it takes no correction. A correction needs a new version | user 2026-12-09 (review F5; CODE be r1 F1) | service, DB constraint, page | implemented |
| BR20 | A resend of a standard write whose first send was before this change is not replayed: the answer says that the old result cannot be replayed. The page keeps the uncertain outcome and asks the user to reload the page. No write runs twice | user 2026-12-09 (review F3) | service, page | implemented |

## Acceptance criteria

The ISO values below are computed from ISO 2859-1 Tables I and II-A. The golden fixture of the
plan checks every one of them (T13).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR4 | Given a new draft, when the editor selects AQL 4,0, then the 105 cells equal the built-in template: 3.201–10.000 × III shows n 315, Ac 21, Re 22, and no cell shows "Dikoreksi" | `/qc/sampling-standard/$slug` | calculation test + FE UI test |
| AC2 | BR4 | Given a draft, when the editor selects AQL 1,0, then 501–1.200 × II shows n 80, Ac 2, Re 3, and 91–150 × II shows n 13, Ac 0, Re 1 (arrow up) | `/qc/sampling-standard/$slug` | calculation test |
| AC3 | BR5 | Given a draft at AQL 4,0, when the editor sets 281–500 × III to n 50, Ac 5 and saves, then the cell shows n 50, Ac 5, Re 6 with "Dikoreksi"; after publish the mark stays | `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC4 | BR5 | Given a draft, when the editor saves a cell with n 3, Ac 3, then the cell shows "Ac harus lebih kecil dari n" and nothing is saved | `/qc/sampling-standard/$slug` | shared schema test + FE UI test |
| AC5 | BR6 | Given a draft at AQL 4,0 with the correction of AC3, when the editor selects AQL 1,0 and confirms, then every cell holds its AQL 1,0 value and no cell shows "Dikoreksi". With "Batal" the AQL stays 4,0 and the correction stays | `/qc/sampling-standard/$slug` | FE UI test |
| AC6 | BR1, BR8 | Given a draft with an empty name, when the publisher publishes, then publish is refused. With the name "Umum AQL 4,0", AQL 4,0, level II, and an empty document code, publish succeeds | `/qc/sampling-standard/$slug` | API test + QA black box |
| AC7 | BR2 | Given a published version "Umum AQL 4,0", when the editor saves a draft named " umum aql 4,0 ", then the name field shows "Nama versi sudah dipakai" and nothing is saved | `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC8 | BR9 | Given no published version, when the publisher publishes "Umum AQL 4,0", then it shows "Terbit" and "Default" | `/qc/sampling-standard` | API test |
| AC9 | BR9 | Given "Umum AQL 4,0" is the default and "Kritis AQL 1,0" is published, when the publisher clicks "Jadikan Default" on "Kritis AQL 1,0", then it has the mark "Default" and "Umum AQL 4,0" does not. A "Keputusan Kualitas" opened after that preselects "Kritis AQL 1,0" | `/qc/sampling-standard`, `/qc/incoming/$slug` | API test + QA black box |
| AC10 | BR10 | Given the default "Umum AQL 4,0", when the publisher opens it, then "Arsipkan" does not show; a direct archive request returns 409 and nothing changes | `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC11 | BR10 | Given a decision that stored "Kritis AQL 1,0", when the publisher archives "Kritis AQL 1,0", then the version shows "Arsip", the version list of "Keputusan Kualitas" does not hold it, and "Riwayat" of that decision still shows "Kritis AQL 1,0". After "Pulihkan" the version list holds it again | `/qc/sampling-standard/$slug`, `/qc/incoming/$slug` | API test + QA black box |
| AC12 | BR7 | Given a published or archived version, when a client sends an edit or a delete for it, then the API refuses it and the version does not change | - | API test |
| AC13 | BR11 | Given the default "Umum AQL 4,0" (level II) and a counted `PCS` lot of 1.000, when a reader opens the Incoming detail, then the plan shows 80 pcs, Ac 7 / Re 8 and "Umum AQL 4,0" | `/qc/incoming/$slug` | API test + FE UI test |
| AC14 | BR12 | Given the lot of AC13 and a user with `qc:incoming:sampling-choose`, when the user picks "Kritis AQL 1,0" (level II) in "Keputusan Kualitas", then the line shows 80 pcs, Ac 2 / Re 3, and the decision stores that plan | `/qc/incoming/$slug` | API test + FE UI test |
| AC15 | BR12 | Given a user with `qc:incoming:decide` and without `qc:incoming:sampling-choose`, when the user opens "Keputusan Kualitas", then the version shows as text without a choice. A direct decision request from that user with a version other than the default returns 403 and stores nothing | `/qc/incoming/$slug` | API test + FE UI test |
| AC16 | BR13 | Given "Kritis AQL 1,0" picked for a lot and an empty reason, when the user clicks "Simpan", then the reason field shows "Alasan wajib diisi" and no request is sent. A direct request without the reason returns 422 and stores nothing | `/qc/incoming/$slug` | shared schema test + FE UI test |
| AC17 | BR13 | Given the decision of AC14 with the reason "Botol kaca, supplier baru", when a reader opens "Riwayat", then the decision line shows "Kritis AQL 1,0" without the mark "Default", the reason, and the actor | `/qc/incoming/$slug` | API test + FE UI test |
| AC18 | BR14 | Given "Keputusan Kualitas" open with "Kritis AQL 1,0" picked for a lot, when another session archives "Kritis AQL 1,0" and the user submits, then the API refuses with "Rencana sampling berubah" and stores nothing. After "Tampilkan Rencana Terbaru" the lot shows the default version with "Rencana berubah" | `/qc/incoming/$slug` | API test + FE UI test |
| AC19 | BR14 | Given "Keputusan Kualitas" open with a lot on the default "Umum AQL 4,0", when another session sets "Kritis AQL 1,0" as the default and the user submits, then the API refuses with "Rencana sampling berubah" and stores nothing | `/qc/incoming/$slug` | API test |
| AC20 | BR12 | Given a decision request whose version is the draft, an archived version, or an unknown slug, then the API refuses it and stores no decision, no stock posting, and no plan | - | API test |
| AC21 | BR15 | Given a user with only `qc:sampling-standard:read`, when the user opens the list and a draft, then both show, and no "Buat Versi Baru", "Ubah", "Hapus Draft", "Terbitkan", "Jadikan Default", "Arsipkan", or "Pulihkan" shows; a direct request for each write returns 403 | `/qc/sampling-standard`, `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC22 | BR15 | Given a user with `read` and `write` and without `publish`, when the user opens the draft, then "Ubah" and "Hapus Draft" show and "Terbitkan" does not; a direct publish request returns 403 | `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC23 | BR15 | Given a user with `qc:incoming:read` and without `qc:sampling-standard:read`, when the user opens the app, then the menu "Standar Sampling" does not show and `GET /api/app/qc/sampling-standard` returns 403. The Incoming detail still shows the lot plan with the version name | `/qc/incoming/$slug` | API test + FE UI test |
| AC24 | BR16 | Given role R with `qc:sampling-standard:manage` and role Q with only `qc:incoming:read` before the deploy, when the migration runs, then R holds `read`, `write`, and `publish`, Q holds `read`, no role holds `qc:sampling-standard:manage`, and no role holds `qc:incoming:sampling-choose` | - | migration test |
| AC25 | BR17 | Given version 1 published with effective date 2026-07-13 and version 2 published with effective date 2026-12-20, and the deploy on 2026-12-10, when the migration runs, then the names are "Versi 1" and "Versi 2", and "Versi 1" is the default | - | migration test |
| AC26 | BR18 | Given one draft, one default, one published, and one archived version, when a reader opens the list, then the statuses read "Draft", "Terbit" with "Default", "Terbit", and "Arsip" | `/qc/sampling-standard` | FE UI test + QA black box |
| AC27 | BR18 | Given a user with only `qc:sampling-standard:read`, when the user opens a version, then the page names the maintainer of the standard (design sets the text) | `/qc/sampling-standard/$slug` | FE UI test |
| AC28 | BR3 | Given a draft, when a client saves the AQL value 3,0, then the API returns 422 and the draft does not change. The AQL select of the page offers only the six values | `/qc/sampling-standard/$slug` | shared schema test + FE UI test |
| AC29 | BR12 | Given "Keputusan Kualitas" with a counted `PCS` lot A of 1.000 and a lot B with unit `ML`, when the user picks "Kritis AQL 1,0" with a reason and decides both, then A stores the plan of "Kritis AQL 1,0" with the reason, and B stores no plan, no version, and no reason. A direct request that sends a version for B returns 409 "Rencana sampling berubah" and stores nothing | `/qc/incoming/$slug` | API test + FE UI test |
| AC30 | BR19 | Given version "Versi 1" published before this change with ranges 2–8, 9–500, and ≥ 501, when a reader opens it, then the matrix shows those three ranges, the note "Matriks lama, tanpa pembanding ISO", and no "Dikoreksi" mark; "Jadikan Default" works on it. Given a draft from before this change, when the editor clicks "Simpan" without a new AQL value, then the page shows "Pilih Nilai AQL untuk mengisi ulang matriks ISO" and nothing is saved. Given that draft refilled at AQL 1,0, when the API receives a save with one cell that differs from the ISO cell, then it answers 422 and nothing is saved | `/qc/sampling-standard/$slug` | API test + FE UI test |
| AC31 | BR13 | Given the decision of AC13 stored while "Umum AQL 4,0" was the default, when the publisher sets "Kritis AQL 1,0" as the default and a reader opens "Riwayat", then the decision line still shows "Umum AQL 4,0" with the mark "Default". A decision stored before this change shows no default mark | `/qc/incoming/$slug` | API test + FE UI test |
| AC32 | BR20 | Given a "Terbitkan" sent before the deploy whose answer was lost, when the publisher sends it again after the deploy, then the API answers 409 `IDEMPOTENCY_REPLAY_UNAVAILABLE`, the version is published once, and the page keeps the uncertain state with "Muat ulang halaman untuk memeriksa hasil". This text shows on a tab that runs the new web bundle. A tab that still runs the old bundle keeps its own uncertain state and never shows a false result (CODE fe r1 F5) | `/qc/sampling-standard/$slug` | API test + FE logic test |
| AC33 | BR20 | Given a "Buat Versi Baru" sent before the deploy (body with only the key) whose answer was lost, when the old page sends it again after the deploy, then the API answers 409 `IDEMPOTENCY_REPLAY_UNAVAILABLE`, one draft exists, and no second draft is created. The same old body with a key that has no event answers 422 and writes nothing | - | API test |

QA scope: report needed: black box AC1–AC33, white box BR1–BR20.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Choice without the key | A user without `qc:incoming:sampling-choose` sends another version for a lot | 403; nothing stored | BR12, S01 | API test | implemented |
| AB2 | Choice of a closed version | The request names the draft, an archived version, or an unknown slug | Refused; no decision, no stock posting, no plan | BR12, S10 | API test | implemented |
| AB3 | Reason bypass | Another version without a reason, or a reason above 500 characters | 422; nothing stored | BR13 | API test | implemented |
| AB4 | Cross-scope read | N/A for the standard: it has no scope. A lot plan keeps the PO category grant of the Incoming detail | Existing 403 of the detail | S05, S09 | existing Incoming tests | implemented |
| AB5 | Tampered plan | A client sends n unit, Ac, or Re with a decision | 422; the server computes the plan | S10 | existing API test | implemented |
| AB6 | Two defaults | Two parallel "Jadikan Default" requests for two versions | Exactly one default after both | BR9, D13, D14 | API test (parallel) | implemented |
| AB7 | Default archived | An archive of the default through the API, or a direct SQL transaction that unsets the default and archives the version in one or two statements, or an archive that races a "Jadikan Default" of the same version | Refused; one default stays, and it is `PUBLISHED` | BR9, BR10, D12, D13 | API test (parallel, database) | implemented |
| AB11 | Non-ISO new version | A direct SQL insert or publish of a new version with two ranges or with AQL 3,0, also with `iso_based` set to false | The database refuses it; a legacy version keeps its matrix (BR19) | BR3, BR4, D13 | API test (database) | implemented |
| AB12 | Default read race | A decision without `sampling_plan_key` runs while another session moves the default | The decision stores the plan of the default that committed last; it never stores a decision without a plan because of the move | BR11, D14 | API test (held lock) | implemented |
| AB8 | Old key after deploy | A role update that sends `qc:sampling-standard:manage` | Refused as an unknown key | BR15, BR16 | API test | implemented |
| AB9 | Lost answer resend | The answer of "Jadikan Default", "Arsipkan", or "Pulihkan" is lost and the client sends again | The first result; no second effect | S11 | API test (held lock) | implemented |
| AB10 | Changed history | A direct update or delete of an event row or a stored plan | The database refuses it | S13, S17 | existing API test | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Approach

One approach: keep the versioned master and its guards, add a name, a default mark, and an
archive state, and build each matrix from one pure ISO table. The web keeps no calculation
(FA01); the version choice reads the plans from the API. The ranges become the fixed 15 ISO
ranges, so the range editing of the old screen goes away (BR4, BR5: only cells are corrected).

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Draft: hard delete. Published and archived versions and stored plans: never deleted. Archive is a status | BR7, BR10 |
| D12 | Every write of a version matches `status` and `expected_version` under its lock; stale → 409 `STALE_VERSION` | AB7 |
| D13 | Unique name index, one-default partial unique index, default-only-published CHECK, deferred default-exists trigger, archive-of-default refusal in the state guard, ISO guard for new versions, changed frozen guard (`data.md`) | BR2, BR3, BR4, BR9, BR10, AB6, AB7, AB11 |
| D14 | Every standard write takes the table lock before a row lock; the decision takes the table lock in `SHARE` mode after its lot locks and then reads the default (`flow.md` → Locks) | AB6, AB7, AB12, BR14 |
| S01, S05 | Three standard keys and one choose key; no row scope on the standard; the lot plan keeps the PO category grant | BR12, BR15, AB1, AB4 |
| S10 | The server computes every plan, also for a chosen version. A decision item sends only the slug, the reason, and the plan key | AB2, AB5 |
| S11 | `set-default`, `archive`, and `restore` use the idempotency of the four existing writes, with their own post-replay codes. An event from before this change is not replayed (BR20) | AB9, AC32 |
| H06 | Breaking changes to the standard contract and the role keys ship with the web app in one release; the decision item stays additive (`api.md` → Contract changes) | BR15, BR16 |
| D10, FD04 | The list stays paged. The version picker of "Keputusan Kualitas" searches the published versions by name on the server, one list window per search, page by page. With a search, the exact name match comes first, so every version is reachable (CODE fe r1 F10) | `api.md`, `ui.md` |
| T13 | Golden fixture for the ISO table: AQL 4,0 equals the built-in template; the AQL 1,0 cells of AC2 | BR4 |
| DS-M07, FS12 | The three new writes use the shared outcome layer | `ui.md` |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-08; Problem and impact |
| C2 | Actors, permissions, scope | Clear | user 2026-12-08 (3 keys, publish scope, choose key, role migration); A3 |
| C3 | Scope and non-goals | Clear | user 2026-12-08 (slice S1) |
| C4 | Rules and examples | Clear | BR1–BR20, AC1–AC33 |
| C5 | Data, lifecycle, delete strategy | Clear | BR7 (draft hard delete, published and archived never deleted); BR17 data migration (user 2026-12-08) |
| C6 | States and transitions | Clear | BR7, BR9, BR10 |
| C7 | UX flow and list mode | Clear | paged list stays (`../sampling-standard/README.md` BR16); screens named in AC rows; layout in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AC18–AC20; AB1–AB10 |
| C9 | Integrations and background work | N/A | no job, no external call; the calculation stays synchronous |
| C10 | Non-functional, privacy, compliance | Clear | activity log on every write (S02); reason is free text that readers see, so the form warns against personal data |
| C11 | Impact on modules and the contract | Clear | `rbac` keys and role data, standard contract, decision item (additive) |
| C12 | Terminology | Clear | "Default", "Arsip", "Nama versi" from the user answers 2026-12-08; "Dikoreksi" is A11. Design adds them to `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC33 |

## Clarifications

### Session 2026-12-08

- Q: How to split the sampling standard permissions? → A: three keys, read, write, publish (user)
- Q: What does QC choose per lot at a decision? → A: free choice of a version, a default version
  preselected, versions have a name (user, after the risk of a looser plan was stated)
- Q: Who can change the version at a decision? → A: Kepala QC and staff who hold the access
  right (user) → a new key `qc:incoming:sampling-choose`
- Q: What makes the setup hard? → A: typed matrix, unclear owner, draft/publish/active, too many
  fields (user)
- Q: Matrix? → A: filled from the AQL value with ISO tables, cells can be corrected and are
  marked (user)
- Q: Lifecycle? → A: Draft → Terbit with clear status labels (user)
- Q: How is the default set? → A: the action "Jadikan Default"; the effective date leaves the
  logic (user)
- Q: Remove a version from the choice? → A: "Arsipkan", with "Pulihkan" (user)
- Q: Reason for a version other than the default? → A: required (user)
- Q: Level per lot? → A: follows the chosen version (user)
- Q: Scope of this branch? → A: S1 only; S2 and S3 later (user)
- Q: Which actions does `publish` cover? → A: "Terbitkan", "Jadikan Default", "Arsipkan",
  "Pulihkan" (user)
- Q: Role migration? → A: no role loses access; `manage` → read, write, publish;
  `qc:incoming:read` → read; nobody gets the choose key from the migration (user)
- Q: Data in production? → A: unknown; prepare the data migration (user)
- Q: AQL values? → A: 0,65 · 1,0 · 1,5 · 2,5 · 4,0 · 6,5 (user)
- ASSUMPTION A3: `qc:incoming:sampling-choose` depends on `qc:incoming:decide` and
  `qc:sampling-standard:read`.
- ASSUMPTION A6: the first publish sets the default.
- ASSUMPTION A7: an AQL change refills the matrix after a confirmation.
- ASSUMPTION A8: at most one draft stays.
- ASSUMPTION A9: the name is unique over all versions and fixed at publish.
- ASSUMPTION A10: the reason has at most 500 characters.
- ASSUMPTION A11: the mark of a corrected cell reads "Dikoreksi".

### Session 2026-12-09 — design

- Q: Flow of "Buat Versi Baru"? → A: a dialog of three fields (name, AQL value, level); the
  matrix comes from the ISO table (user)
- Q: Version choice in "Keputusan Kualitas"? → A: one select for the dialog, with a change per
  lot (user)
- Q: Was discovery based on the latest `main`? → A: yes, `main` 4b73716; the branch was rebased
  on 18353e0 (PR #842, forecast only, no QC change) (user asked, 2026-12-09)

### Session 2026-12-09 — DESIGN review r1

- Q: Version choice for a lot without a plan (F10)? → A: only lots with a plan carry a version
  and a reason (user)
- Q: Versions from before this change with another AQL or other ranges (F5)? → A: they stay
  valid, without an ISO comparison; an old draft refills from ISO before a save (user)
- Q: A resend after the deploy of a write sent before it (F3)? → A: no replay; the page keeps
  the uncertain state and asks for a reload (user)
- Q: The "Default" mark in "Riwayat" (F11)? → A: the default at the decision, stored in the plan
  snapshot; older decisions show no mark (user)


### Session 2026-12-09 — CODE be review r1

- Q: Can a legacy draft (BR19) take a cell correction after its refill? It has no "Dikoreksi"
  mark, so the deviation from ISO stays hidden from the publisher → A: No. The save needs the
  exact ISO cells of the chosen AQL value; a correction needs a new version (user)

## Ready

Ready: 2026-12-09, user — the Definition of Ready holds (`feature-discovery` step 7).

SA hand-off (2026-12-09): part A self-review passed: every user answer is in the docs, each
open item is an `ASSUMPTION` row, each AC is testable, and `ui.md` has the Screen flow, the
Elements per screen, and a full permission matrix. DESIGN review closed APPROVED at a035486f9
(r3). Open for `ARC`: confirm that `prisma migrate deploy` runs each migration file in one
transaction (`data.md` → Migration), and fold the product terms into `docs/product-context.md`.
