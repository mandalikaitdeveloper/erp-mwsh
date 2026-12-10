# QA: qc-sampling-standard-simplify

Date: 2026-12-10 · Branch: `feature/qc-sampling-standard-simplify` (PR #857, base `main`) · Plan: [2026-12-09-qc-sampling-standard-simplify](../plans/2026-12-09-qc-sampling-standard-simplify.md)
Modules: [qc/sampling-standard-simplify](../modules/qc/sampling-standard-simplify/README.md), neighbor [qc/arrival-document](../modules/qc/arrival-document/README.md)
Head commit: `2e1c4ae1e` (code) · Team mode: team · QA holder: mikaeladityan
Result: PASS · Sign-off: mikaeladityan (QA), 2026-12-11

## Environment

- Bun 1.4.5. The branch merged `origin/main` at `b15fa9e38` (PR #879, PO arrival document and DIRECT lots).
- PostgreSQL: `flamboyan_qcss_merge` (development) and `flamboyan_qcss_merge_test`; never production.
- Redis: port 6383 (development index 0, test index 1); the parallel suite uses port 6380, one index per worker.
- Black box uses the API through `app.request` and the service boundary, and jsdom UI tests (Vitest), as in the QA of
  PR #753. A live browser run followed on 2026-12-11 after the user said yes (section Live browser QA).
- Live run: API `localhost:3030`, web `localhost:3031` (Vite dev), database `flamboyan_qcss_live_test` (seeded by the
  DIRECT fixture: one PCS lot received 60, counted 58; "Umum AQL 4,0" default and "Kritis AQL 1,0"). Orca embedded browser
  driven by a claude-haiku subagent, screenshots checked by the orchestrator. Evidence folder (not in the repository):
  `.design-board/qa/qc-sampling-standard-simplify/` (`live-qa-report.md`, `shots/`).
- Accounts per role: test tokens from `encryptAccess` and `staffActor` with the named permission keys; no password.

## Black box

One case per AC row of the module README. Steps and expected result are the Given/When and Then of that AC row; the
evidence names the test that runs it.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | New draft, AQL 4,0 | 105 cells equal ISO; 3.201–10.000 × III is 315 / 21 / 22; no "Dikoreksi" | As expected | PASS | `sampling-standard.routes.test.ts` → "T10 AC1 AQL 4,0: 3.201–10.000 × III is 315 / 21 / 22, and the 105 cells equal the template"; `sampling-standard-page.test.tsx` → "T17 AC1 shows 3.201–10.000 × III …" |
| BB2 | AC2 | main | Draft at AQL 1,0 | 501–1.200 × II is 80 / 2 / 3; 91–150 × II is 13 / 0 / 1 | As expected | PASS | `sampling-standard.routes.test.ts` → "T10 AC2 AQL 1,0: the 15 ISO ranges …"; `sampling-template.test.ts` → "BR4 AQL %p: the 15 ranges × 7 levels equal Table I and Table II-A" |
| BB3 | AC3 | main | Correct 281–500 × III to n 50, Ac 5; save; publish | Cell 50 / 5 / 6 with "Dikoreksi"; mark stays after publish | As expected | PASS | `sampling-standard.service.test.ts` → "T9 a corrected cell 281–500 × III …"; `sampling-standard.publish.test.ts` → "T12.3 a corrected cell keeps its mark after the publish (AC3, BR5)" |
| BB4 | AC4 | negative | Cell n 3, Ac 3 | "Ac harus lebih kecil dari n"; nothing saved | As expected | PASS | `sampling-standard.schema.test.ts` → "T4 AC4: a cell with n 3 and Ac 3 fails …"; `sampling-standard-edit.test.tsx` → "T22.9 marks %s=%s in its cell without sending" |
| BB5 | AC5 | main | Corrected draft at 4,0, select 1,0, confirm; and Batal | Refill to 1,0 without marks; Batal keeps 4,0 and the correction | As expected | PASS | `sampling-standard-edit.test.tsx` → "T17 AC5 the refilled draft saves AQL 1,0 …", "T17 AC5 Batal keeps AQL 4,0 and the correction" |
| BB6 | AC6 | main, negative | Publish with empty name; then "Umum AQL 4,0" with empty document code | Refused; then published | As expected | PASS | `sampling-standard.publish.test.ts` → "T12.3 Umum AQL 4,0 at AQL 4,0, Level II, with an empty document code and revision is published (AC6, BR8)"; `sampling-standard-edit.test.tsx` → "T22.15 AC6 AC8 …"; empty name: `sampling-standard.database.test.ts` → "T9.7 a name of spaces only is refused …" |
| BB7 | AC7 | negative | Save draft " umum aql 4,0 " beside a published "Umum AQL 4,0" | "Nama versi sudah dipakai"; nothing saved | As expected | PASS | `sampling-standard.service.test.ts` → "T9 a name that a published version holds, in other case and with outer spaces …"; `sampling-standard-edit.test.tsx` → "T17 AC7 a taken name shows Nama versi sudah dipakai …" |
| BB8 | AC8 | main | First publish | "Terbit" and "Default" | As expected | PASS | `sampling-standard.publish.test.ts` → "T12.2 a draft that starts today …"; `sampling-standard-page.test.tsx` → "T21.7 AC6 AC8 …" |
| BB9 | AC9 | main | "Jadikan Default" on "Kritis AQL 1,0" | Mark moves; the decision dialog preselects the new default | As expected | PASS | `sampling-standard.service.test.ts` → "T9 the mark moves from Umum AQL 4,0 to Kritis AQL 1,0 …"; `incoming-decision-dialog.test.tsx` → "T18.1 AC9 preselects the default, and after a default move the new default" |
| BB10 | AC10 | negative | Archive the default | No "Arsipkan"; direct request 409 | As expected | PASS | `sampling-standard.service.test.ts` → "T9 an archive of the default answers 409 SAMPLING_STANDARD_IS_DEFAULT …"; `sampling-standard-page.test.tsx` → "T17 header actions for the %s" (row AC10) |
| BB11 | AC11 | main | Archive "Kritis AQL 1,0" after a decision used it; restore | "Arsip"; dialog list drops it; history keeps the name; restore brings it back | As expected | PASS | `sampling-standard.service.test.ts` → "T9 Kritis AQL 1,0 is archived, then restored …"; `incoming-decision-dialog.test.tsx` → "T18.4 AC11 offers only the PUBLISHED versions …" |
| BB12 | AC12 | negative | Edit or delete a published or archived version | Refused; row unchanged | As expected | PASS | `sampling-standard.service.test.ts` → "T9 a save and a delete of a ${status} version answer 409 SAMPLING_STANDARD_PUBLISHED …" |
| BB13 | AC13 | main | Counted PCS lot of 1.000, default "Umum AQL 4,0" | 80 pcs, Ac 7 / Re 8, name shown | As expected | PASS | `incoming.sampling-plan.test.ts` → "T11 with the default 'Umum AQL 4,0' (Level II) …"; `incoming-sampling-plan.test.tsx` → "T18 AC13 AC23 …" |
| BB14 | AC14 | main | Pick "Kritis AQL 1,0" with the choose key | 80 pcs, Ac 2 / Re 3; slug, reason, plan key sent; 201 | As expected | PASS | `incoming.sampling-decision.test.ts` → "T13 a user with the choose key decides a lot of 1.000 on 'Kritis AQL 1,0' …"; `incoming-decision-dialog.test.tsx` → "T18.3 AC14 …" |
| BB15 | AC15 | permission | Decide key without the choose key | Version as text; a direct choice answers 403 | As expected | PASS | `incoming.sampling-decision.test.ts` → "T13 a user with qc:incoming:decide and without qc:incoming:sampling-choose sends %s …"; `incoming-decision-dialog.test.tsx` → "T18.2 AC15 …" |
| BB16 | AC16 | negative, boundary | Chosen version with empty reason; 500 and 501 characters | "Alasan wajib diisi", no request; 500 stored; 501 refused | As expected | PASS | `incoming.schema.test.ts` → "T4 AC16, AB3 …"; `incoming.sampling-decision.test.ts` → "T13 a reason of 500 characters is accepted and stored whole"; `incoming-decision-dialog.test.tsx` → "T18.5 AC16 …" |
| BB17 | AC17 | main | "Riwayat" after AC14 | Name without "Default", the reason, the actor | As expected | PASS | `incoming.sampling-plan.test.ts` → "T11 a decision on a chosen version shows 'Kritis AQL 1,0' …"; `incoming-detail.test.tsx` → "T18 AC11 AC17 Riwayat keeps …" |
| BB18 | AC18 | negative | Another session archives the chosen version, then submit | 409 "Rencana sampling berubah"; nothing stored; dialog falls back to the default | As expected | PASS | `incoming.sampling-decision.test.ts` → "T13 the dialog shows 'Kritis AQL 1,0', another session archives it …"; `incoming-decision-dialog.test.tsx` → "falls back to the default with Rencana berubah and without the reason" |
| BB19 | AC19 | negative | Another session moves the default, then submit | 409; nothing stored | As expected | PASS | `incoming.sampling-decision.test.ts` → "T13 the dialog shows the default 'Umum AQL 4,0', another session sets 'Kritis AQL 1,0' as the default …" |
| BB20 | AC20 | negative | Decision naming the draft, an archived version, or an unknown slug | 409; no decision, posting, or plan row | As expected | PASS | `incoming.sampling-decision.test.ts` → "T13 a direct request that names %s for a lot: 409 SAMPLING_PLAN_CHANGED …" |
| BB21 | AC21 | permission | Reader with only `read` | List and draft show; no write actions; writes 403 | As expected | PASS | `sampling-standard.routes.test.ts` → "T10 AC21 ${row.endpoint} answers 403 FORBIDDEN to a reader …"; `sampling-standard-page.test.tsx` → "T17 header actions for the %s" (reader rows) |
| BB22 | AC22 | permission | `read` + `write`, no `publish` | "Ubah", "Hapus Draft"; no "Terbitkan"; direct publish 403 | As expected | PASS | `sampling-standard.routes.test.ts` → "T10 ${row.endpoint} answers 403 FORBIDDEN without qc:sampling-standard:${row.key} …"; `sampling-standard-page.test.tsx` → "T17 AC22 …" |
| BB23 | AC23 | permission | `qc:incoming:read` without the standard read key | No menu; list 403; the Incoming detail still shows the plan name | As expected | PASS | `sampling-standard.routes.test.ts` → "T10 AC23 GET list answers 403 FORBIDDEN …"; `sidebar.permissions.test.ts` → "T17 AC23 hides Standar Sampling …"; `incoming.sampling-plan.test.ts` → "QA AC23 a reader with qc:incoming:read and without qc:sampling-standard:read sees the lot plan with the version name" (added by QA, `80d22783b`) |
| BB24 | AC24 | main | Migration on roles with `manage` and with `qc:incoming:read` | `read`, `write`, `publish`; reader gains `read`; no choose key | As expected | PASS | `qc-sampling-standard.migration.test.ts` → "N1 roles: manage becomes read, write, and publish …" |
| BB25 | AC25 | main | Migration with versions 1 and 2 | "Versi 1", "Versi 2"; default = version active on the deploy date | As expected | PASS | `qc-sampling-standard.migration.test.ts` → "N1 names …", "N1 the default is the version active on the deploy date (Versi 1) …" |
| BB26 | AC26 | main | List with draft, default, published, archived | Order and labels "Draft", "Terbit" + "Default", "Terbit", "Arsip" | As expected | PASS | `sampling-standard.routes.test.ts` → "T10 AC26 the list orders the draft, the default, the published version, and the archived version …"; `sampling-standard-list-page.test.tsx` → "T17 AC26 reads Draft, Terbit with Default, Terbit, and Arsip" |
| BB27 | AC27 | main | Reader opens a version | The maintainer note shows | As expected | PASS | `sampling-standard-page.test.tsx` → "T17 AC27 the maintainer note shows for the %s=%s" |
| BB28 | AC28 | negative | Save AQL 3,0 | 422; select offers six values | As expected | PASS | `sampling-standard.schema.test.ts` → "T4 AC28, BR3 …"; `sampling-standard-edit.test.tsx` → "T17 AC28 …" |
| BB29 | AC29 | main, negative | PCS lot A and ML lot B; choice on A; choice on B | A stores the chosen plan; B without plan; choice on B 409 | As expected | PASS | `incoming.sampling-decision.test.ts` → "T13 'Kritis AQL 1,0' with a reason for lot A and lot B without a version …", "T13 a direct request that sends a version for lot B …"; `incoming-decision-dialog.test.tsx` → "T18.7 AC29 …" |
| BB30 | AC30 | main, negative | Open a legacy version; save a legacy draft without refill | Stored ranges and note; save refused | As expected | PASS | `sampling-standard.service.test.ts` → "T9 a legacy draft saved without a refill answers 422 …"; `sampling-standard-page.test.tsx` → "T17 AC30 shows a legacy matrix as stored …" |
| BB31 | AC31 | main | Default moves after a decision | "Riwayat" keeps "Default" on the old decision | As expected | PASS | `incoming.sampling-plan.test.ts` → "T11 a decision stored on the default 'Umum AQL 4,0' keeps the mark Default …"; `incoming-detail.test.tsx` → "T18 AC31 …" |
| BB32 | AC32 | negative | Old "Terbitkan" resend after the deploy | 409 `IDEMPOTENCY_REPLAY_UNAVAILABLE`; page asks for a reload | As expected | PASS | `sampling-standard.idempotency.test.ts` → "T9 a Terbitkan resend with the hash of its first send …"; `use.sampling-standard.test.tsx` → "T16 AC32 …" |
| BB33 | AC33 | negative | Old "Buat Versi Baru" body (key only) | 409 with an event, else 422; nothing written | As expected | PASS | `sampling-standard.routes.test.ts` → "T10 AC33 an old create body (only the key) …", "T10 AC33 an old create body with a key that has no event …" |
| BB34 | merge (arrival-document BR18) | main | DIRECT PCS lot, decide 55 GOOD / 3 REJECT with "Kritis AQL 1,0" | Chosen plan stored, `was_default` false, reason; REJECT 3 and GOOD 55 on Gudang RM A | As expected | PASS | `incoming.direct-sampling.test.ts` → "T28 a DIRECT lot decided with the chosen 'Kritis AQL 1,0' …" |
| BB35 | merge (BR11) | main | DIRECT PCS lot, decide without a version | Default plan stored, `was_default` true | As expected | PASS | `incoming.direct-sampling.test.ts` → "T28 a DIRECT lot decided without a version …" |
| BB36 | BR14 (review s01-F1) | negative | Decision with a chosen version and reason, without `sampling_plan_key` | 422 on `sampling_plan_key`; nothing stored | As expected | PASS | `incoming.sampling-decision.test.ts` → "T13 a direct request with %s: 422 VALIDATION_ERROR; nothing stored" (row "a version and a reason without sampling_plan_key"); `incoming.schema.test.ts` → "CODE branch r1 s01-F1 (BR14) …" |
| BB37 | merge (arrival-document FS12-1) | state | Detail page with an uncertain receive, then "Periksa Data" | The receive attempt outlives the dialog; a landed receive closes as success | As expected | PASS | `incoming-receive-outcome.test.tsx` → "FS12-1: receive outcome on the incoming detail page", "FS12-1b: Periksa Data reloads the incoming detail once"; `use.incoming.test.tsx` → "FS12-1: a resend of a lost receive sends the same key and the same payload" (test:ui 840 pass on the merged page) |

## Live browser QA (2026-12-11)

Runs 1 and 2 used a fixture account without a profile row: `GET /api/app/me` answered 401, so the UI held no permission
keys and hid "Buat Versi Baru" and failed the direct load of the Incoming detail. That was test data, not product code
(Q4). Run 3 used the same account with a profile and explicit keys.

| ID | AC | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|
| LB1 | AC26 | Open Standar Sampling | "Umum AQL 4,0" Terbit + Default; "Kritis AQL 1,0" Terbit | As expected; after LB2 also "Uji QA AQL 2,5" Terbit | PASS | `shots/L1-list-before.png`, `shots/R3-R3-list-labels.png` |
| LB2 | AC6, AC8 | "Buat Versi Baru" with empty fields; then "Uji QA AQL 2,5", AQL 2,5, save, "Terbitkan" | Refusal; then Terbit without Default | "Nama versi wajib diisi", "Nilai AQL wajib dipilih"; then Terbit | PASS | `shots/R3-R2-empty-name-refusal.png`, `shots/R3-R2-published.png` |
| LB3 | AC9 | "Jadikan Default" on "Kritis AQL 1,0", then back to "Umum AQL 4,0" | The Default mark moves each time | As expected (two `set-default` 200 in the API log) | PASS | `shots/L3-list-after-kritis-default.png`, `shots/L3-list-after-umum-default.png` |
| LB4 | AC10, AC11 | Open the default; archive and restore "Uji QA AQL 2,5" | No "Arsipkan" on the default; Arsip, then Terbit | As expected | PASS | `shots/R3-R3-umum-default-no-arsipkan.png`, `shots/R3-R3-uji-qa-archived.png`, `shots/R3-R3-uji-qa-restored.png` |
| LB5 | AC13 | Open the DIRECT Incoming by URL (direct load) | Detail loads; the PCS lot plan shows the default name and n / Ac / Re | "Umum AQL 4,0", "13 pcs · Ac 1 / Re 2"; direct load twice OK | PASS | `shots/L5-sampling-plan-text.png`, `shots/R3-R1-direct-goto-1.png` |
| LB6 | AC14, AC16 | "Keputusan Kualitas": lot version "Kritis AQL 1,0", empty reason, GOOD 55, REJECT 3, Simpan; then reason, Simpan | "Alasan wajib diisi", nothing sent; then saved | As expected; the lot line showed "Sampel 13 pcs · Ac 0 / Re 1"; one `POST …/decisions` 201 | PASS | `shots/L6-reason-required-refusal.png`, `shots/L6-after-save-success.png` |
| LB7 | AC17, merge BR18 | "Riwayat"; database read of the stored plan and the stock | "Kritis AQL 1,0" without Default, the reason; REJECT on the destination | "Alasan standar: Supplier baru, uji QA"; plan row Kritis, n 13, Ac 0, `was_default` false; Gudang RM A GOOD 55, REJECT 3 | PASS | `shots/L7-riwayat-tab.png`; `psql` on the QA database |

Console: React "Encountered two children with the same key" with the key `Rekomendasi`. The source is
`apps/web/src/components/layout/sidebar-nav.tsx:196` (`key={item.title ?? idx}`) with more than one "Rekomendasi" menu
item (`sidebar.config.ts:786`). It was pre-existing on `main`; the user chose to fix it on this branch (Q5, `2e1c4ae1e`). Three "skipToken" errors came only in run 1,
while `/api/app/me` answered 401; run 3 had none.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts:42`; `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql:241` | name required, trimmed, ≤ 100; blank refused in the database | `sampling-standard.schema.test.ts` → "T4 BR1, BR2 …"; `sampling-standard.database.test.ts` → "T9.7 a name of spaces only is refused …" | PASS | |
| WB2 | BR2 | `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql:243`; `sampling-standard.service.ts:401`, `:453` | unique without case and outer spaces; 409 name taken | `sampling-standard.service.test.ts` → "T9 a name that a published version holds …"; `sampling-standard.database.test.ts` → "T9.7 a name that another version holds …" | PASS | Review s02-F1 (tab spaces) rejected: Zod `.trim()` removes all whitespace before every write |
| WB3 | BR3 | `sampling-standard.schema.ts:24`, `:26`; `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql` `:261` | six AQL values; database ISO check | `sampling-standard.schema.test.ts` → "T4 AC28, BR3 …"; `sampling-standard.database.test.ts` → "T9.7 a new draft with aql 1.000 is refused …" | PASS | |
| WB4 | BR4 | `qc/internal/sampling-iso.shared.ts:92`; `sampling-standard.service.ts:393` | ISO matrix per AQL, arrow cells | `sampling-template.test.ts` → "BR4 AQL %p …", "BR4 every arrow cell …"; golden `sampling-iso-matrix.golden.test.ts` | PASS | |
| WB5 | BR5 | `sampling-standard.schema.ts:123`; `qc/internal/sampling-standard.shared.ts:266`; `sampling-standard-matrix.tsx:17` | Ac < n; corrected mark | `sampling-standard.service.test.ts` → "T9 a corrected cell …"; `sampling-standard.publish.test.ts` → "T12.3 a corrected cell keeps its mark …" | PASS | |
| WB6 | BR6 | `sampling-standard-edit-form.tsx:117`; `sampling-standard.service.ts:360` | refill after confirm; save of another AQL | `sampling-standard-edit.test.tsx` → "T17 AC5 a new Nilai AQL asks before it refills the matrix"; `sampling-standard.service.test.ts` → "T9 a save of the ISO matrix of another AQL value refills the version …" | PASS | |
| WB7 | BR7 | `sampling-standard.service.ts:183`, `:400`; `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql` `:86` | only a draft changes; one draft | `sampling-standard.service.test.ts` → "T9 a save and a delete of a ${status} version …"; `sampling-standard.database.test.ts` → "T9.2 a second draft is refused …" | PASS | |
| WB8 | BR8 | `sampling-standard.service.ts:259`, `:483`; `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql` `:251` | publish completeness | `sampling-standard.publish.test.ts` → "T12.1 ${row.name}: 422 …", "T12.3 Umum AQL 4,0 …" | PASS | |
| WB9 | BR9 | `sampling-standard.service.ts:492`, `:545`; `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql` `:256`, `:316` | first publish is default; one default; parallel moves | `sampling-standard.service.test.ts` → "T9 the mark moves …", "T9 two parallel set-default calls … (AB6)" | PASS | |
| WB10 | BR10 | `sampling-standard.service.ts:572`, `:585`; `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql` `:257` | default not archivable; restore | `sampling-standard.service.test.ts` → "T9 an archive of the default answers 409 …"; `sampling-standard.database.test.ts` → "AB7 …" | PASS | |
| WB11 | BR11 | `qc/internal/sampling-standard.shared.ts:61`; `incoming.service.ts:472` | the default gives the plan, not the date | `incoming.sampling-plan.test.ts` → "T11 version 2 with a later effective date does not replace the default …"; `incoming.direct-sampling.test.ts` (DIRECT) | PASS | |
| WB12 | BR12 | `incoming.service.ts:1814` (choose key before any read), `:1866`; `incoming-decision-dialog.tsx:85` | choose key; lot without plan carries no version | `incoming.sampling-decision.test.ts` → "T13 a user with the choose key …"; `incoming.routes.test.ts` → "T12 BR12: an archived version and the draft answer 409 …" | PASS | |
| WB13 | BR13 | `packages/shared/src/qc/incoming/incoming.schema.ts:318`; `incoming.service.ts` `was_default`, `chosen_reason` | reason pairing; marks stored | `incoming.sampling-decision.test.ts` → "T13 a direct request with %s: 422 …"; `incoming.sampling-plan.test.ts` → "T11 … keeps the mark Default … (AC31)" | PASS | |
| WB14 | BR14 | `incoming.service.ts:1860`, `:1869`; `incoming.schema.ts` key rule (s01-F1) | version gone; key mismatch; key required with a choice | `incoming.sampling-decision.test.ts` → AC18, AC19 tests and the s01-F1 row; `incoming.schema.test.ts` → "CODE branch r1 s01-F1 (BR14) …" | PASS | Before a5c2dd2b4 a choice without the key skipped the check (Q1) |
| WB15 | BR15 | `sampling-standard.route.ts:69`–`:126` (`requirePerm` per route) | read, write, publish keys; 401 and 403 | `sampling-standard.routes.test.ts` → "T10 ${row.endpoint} answers 403 FORBIDDEN without …"; `sidebar.permissions.test.ts` → "T17 BR15 …" | PASS | |
| WB16 | BR16 | `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql:222`–`:232` | role key backfill, `manage` removed | `qc-sampling-standard.migration.test.ts` → "N1 roles …" | PASS | |
| WB17 | BR17 | `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql:201`, `:211` | names and default on the deploy date | `qc-sampling-standard.migration.test.ts` → "N1 the default is the version active on the deploy date …", "N1 iso_based is false on every old row …" | PASS | Migration renamed to `20261210090100` after the #879 migrations (user decision 2026-12-10) |
| WB18 | BR18 | `sampling-standard.labels.ts:7`, `:28`; `sampling-standard-page.tsx:257` | labels and the maintainer note | `sampling-standard-list-page.test.tsx` → "T17 AC26 …"; `sampling-standard-page.test.tsx` → "T17 AC27 …" | PASS | |
| WB19 | BR19 | `sampling-standard.service.ts:427`; `apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql` `:50`; `sampling-standard.labels.ts:30` | legacy draft saves only ISO cells | `sampling-standard.service.test.ts` → "T9 a legacy draft refilled with the ISO matrix of AQL 1,0 is saved …"; `sampling-standard.database.test.ts` → "AB11 …" | PASS | |
| WB20 | BR20 | `sampling-standard.service.ts:136`, `:165`; `use.sampling-standard.ts:49` | old bodies: replay unavailable or 422 | `sampling-standard.routes.test.ts` → "T10 BR20 an old save body …"; `use.sampling-standard.test.tsx` → "T16 AC32 …" | PASS | |
| WB21 | merge T27/T29 | `apps/web/src/features/qc/incoming/components/incoming-detail.tsx:347` (`useIncomingDecisionRecovery(slug, { pending, onReloaded })`); `apps/web/src/features/qc/incoming/use.incoming-decision-recovery.ts:28` (`PageRecovery`), `:68` (`onReloaded`), `:85` (`pending` keeps the detail) | receive slot of #879 inside the decision recovery hook; a landed receive ends the attempt | `incoming-receive-outcome.test.tsx` → "FS12-1b: Periksa Data reloads the incoming detail once", "FS12-1: a confirmed rejection unlocks the receive form and keeps its values"; `incoming-detail-decision.test.tsx` → "T24.18 no recovery shows only QCError after a temporary failure" | PASS | CODE r1 slice s07 APPROVED |
| WB22 | merge T27/T28 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1831` (DIRECT targets in `recordDecisions`), `:1854` (`readDecisionStandards`) | a DIRECT lot keeps the plan rules: chosen version or default | `incoming.direct-sampling.test.ts` → "T28 a DIRECT lot decided with the chosen 'Kritis AQL 1,0' stores the plan of that version, was_default false, and the reason; the reject moves GOOD to REJECT of Gudang RM A", "T28 a DIRECT lot decided without a version stores the plan of the default, was_default true, and no reason" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-09-qc-sampling-standard-simplify-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-09-qc-sampling-standard-simplify-fe-security.md` | 0 | PASS |
| merge delta (T27–T29, s01-F1) | `bun run check:security` on the final head: `security-quality: PASS` | 0 | PASS |

The merge adds no route, permission key, or query. The s01-F1 fix narrows the decision input (an extra 422).

CODE review (another model family): codex:gpt-6-luna medium, round 2, verdict APPROVED, records
[r1](../reviews/2026-12-10-qc-sampling-standard-simplify-code-branch-r1.md) and
[r2](../reviews/2026-12-10-qc-sampling-standard-simplify-code-branch-r2.md).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | CODE r1 s01-F1 | A chosen version without `sampling_plan_key` skipped the BR14 plan check | BE | fixed in `a5c2dd2b4` (L544) |
| Q2 | low | API gate T30 | The T28 test read `s.incoming.id` (undefined), so its fixture matched any Incoming (false green) | BE | fixed in `77c5efcb4` (L543) |
| Q3 | low | QA coverage | AC23 had no API proof that the Incoming detail shows the plan name without the standard read key | BE | fixed in `80d22783b` |
| Q4 | – | Live run 1, 2 | The fixture account had no profile row, so `/api/app/me` answered 401 and the UI showed no keys | QA (test data) | resolved in the QA database; not a product defect |
| Q5 | low | Live console | Duplicate React key `Rekomendasi` in the sidebar (`sidebar-nav.tsx:196`); pre-existing on `main` | FE | fixed in `2e1c4ae1e` on this branch (user decision 2026-12-11; T32, L545; CODE r3 APPROVED) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: mikaeladityan, 2026-12-11 (end stop answer). Live browser QA LB1–LB7 PASS on 2026-12-11.
