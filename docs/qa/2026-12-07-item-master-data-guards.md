# QA: item master data guards (Foundation F3, unit name rule)

Date: 2026-12-07 · Branch: `feature/item-master-data-guards` · Plan: [2026-12-07-item-master-data-guards](../plans/2026-12-07-item-master-data-guards.md)
Modules: [master unit](../modules/master/unit/README.md)
Head commit: `a8b80dee7` (last code commit, after the merge of `origin/staging` at `4f64b3f5f`) · Team mode: team · QA holder: Mikael Aditya N
Result: PASS · Sign-off: Mikael Aditya N (QA, through this session), 2026-12-07

<!-- Head commit: the last code commit that QA tested. The report commit is always a later commit (L384). -->

## Environment

- API: `http://localhost:3140` (worktree build, no worker; the change has no job) · QA proxy `http://localhost:3141` (`.design-board/qa/item-master-data-guards/proxy.ts`: modes `lose-write` makes the answer of one unit write unreadable after the commit, `fail-list` answers 503 to unit list reads) · Web: `http://localhost:3142` (Vite dev, `VITE_API_URL` = the proxy) · Database: `flamboyan_imdg_be` (worktree development database with the repo seed; never the production database).
- Accounts per role: developer role (seed developer account) for every write and read case. The 403 cases are covered by the route tests (WB6); 401 is live (BB8).
- Tools: API black box with Python urllib scripts (`.design-board/qa/item-master-data-guards/qa-bb.py`, `qa-bb-ac8.py`); live browser with Playwright headless Chromium 1248 (Haiku subagent, screenshots checked by the QA session): rounds 1–4, final `ui-qa-r4.cjs`, `ui-qa-r4-extra.cjs` at `a8b80dee7` (results `ui-qa-results-r4.json`, `ui-qa-r4-extra-results.json`). QA fixture: one legacy row `KG` / `kg-2` inserted in the development database for AC8.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC3 | negative | `POST /master/unit` `{"name":" kg "}` with `KG` present | 409, `code` `UNIT_NAME_TAKEN`, `message` "Nama unit sudah ada", `details[0].path` `["name"]`, unit count unchanged | as expected | PASS | `qa-bb.out` |
| BB2 | AC3, AB5 | negative | `POST` `{"name":"KG "}` | 409 `UNIT_NAME_TAKEN` | as expected | PASS | `qa-bb.out` |
| BB3 | AC3 | boundary | `POST` `{"name":"K.G"}` (symbol removed by the slug) | 409 `UNIT_NAME_TAKEN` | as expected | PASS | `qa-bb.out` |
| BB4 | AC4 | main | `POST` `{"name":"Liter QA"}` | 201, slug `liter-qa` | as expected | PASS | `qa-bb.out` |
| BB5 | AC5 | negative | `PUT /master/unit/<Liter QA>` `{"name":"Kg"}` | 409 `UNIT_NAME_TAKEN`; `Liter QA` keeps name and slug | as expected | PASS | `qa-bb.out` |
| BB6 | AC7 | main | `PUT /master/unit/<KG>` `{"name":"Kg"}` | 200, name `Kg`, slug `kg` | as expected | PASS | `qa-bb.out` |
| BB7 | AC6 | race | two parallel `POST` `{"name":"Box QA"}` | one 201, one 409; one `box-qa` row | `[201, 409]`, 1 row | PASS | `qa-bb.out` |
| BB8 | AC2 | permission | `POST` without a token | 401 | 401 | PASS | `qa-bb.out` |
| BB9 | AC3 | boundary | `POST` `{"name":"²"}` | 400 "Nama unit harus menghasilkan slug yang valid" | as expected | PASS | `qa-bb.out` |
| BB10 | AC8 | main | legacy row `KG` / `kg-2`: `PUT` `{"name":"KG"}` | 200, slug stays `kg-2` | as expected | PASS | `qa-bb-ac8.out` |
| BB11 | AC8 | main | the same row: `PUT` `{"name":"Kilogram QA"}` | 200, slug `kilogram-qa` | as expected | PASS | `qa-bb-ac8.out` |
| BB12 | – (DS-F04) | UI | "Tambah Satuan" | side panel from the right edge with "Nama Unit" | as expected | PASS | `shots/r4-BB12.png` |
| BB13 | AC9 | UI negative | create `kg` | "Nama unit sudah ada" under "Nama Unit", the typed `kg` stays, panel open | as expected (round 3 FAIL → Q4) | PASS | `shots/r4-BB13.png`; round 3 `shots/r3-BB13.png` |
| BB14 | AC9 | UI negative | edit `Liter QA` to `Kg` | same message under the field, the typed `Kg` stays, panel open | as expected (round 3 FAIL → Q4) | PASS | `shots/r4-BB14.png`; round 3 `shots/r3-BB14.png` |
| BB15 | AC10 | UI state | proxy `lose-write`, create `QA Lost <ts>` | title "Status penyimpanan belum pasti", DS-M07 body, "Periksa Data", "Kirim Ulang", read-only field, no error toast | as expected | PASS | `shots/r4-BB15.png` |
| BB16 | AC11 (a) | UI state | "Kirim Ulang" after BB15 (the unit was saved) | "Nama unit sudah ada. Unit ini mungkin sudah tersimpan. Pilih Periksa Data untuk memastikan.", still uncertain | as expected | PASS | `shots/r4-BB16.png` |
| BB17 | AC11 (b) | UI | "Periksa Data" | panel closes, list search holds the name, list reloads, the row shows, no "Buang perubahan?" | as expected (round 1 FAIL → Q1) | PASS | `shots/r4-BB17.png`; round 1 `shots/BB17.png`, `shots/diag17.png` |
| BB18 | AC10 | UI | proxy `lose-write`, edit `Box QA`, then "Kirim Ulang" | panel closes, toast "Unit berhasil diperbarui" | as expected | PASS | `shots/r4-BB18.png` |
| BB19 | – (DS-M07 close) | UI | close (X) while uncertain | "Tutup tanpa memastikan status?" with "Tutup" and "Batal"; "Batal" keeps the panel | as expected | PASS | `shots/r4-BB19.png` |
| BB20 | AC12 | UI state | create, proxy `fail-list` before submit | success toast, panel closed, list `Alert` "Unit tersimpan. Data terbaru gagal dimuat." with "Muat Ulang", no error toast, the rows stay, no "Gagal memuat data satuan" | as expected | PASS | `shots/r4-BB20.png` |
| BB21 | – (Q2 a) | UI | uncertain create, close with "Tutup", then type `KG` in the list search | list filters to `KG`, no "Buang perubahan?" | 15 rows → 1, no dialog | PASS | `shots/r4-BB21.png` |
| BB22 | – (Q2 b) | UI | "Batal" → "Buang", reopen, type a name, click a sidebar link | leave confirmation shows; URL stays on the unit page | as expected | PASS | `shots/r4-BB22.png` |
| BB23 | AC12 | UI | "Muat Ulang" after BB20 with proxy `normal` | the `Alert` goes away | as expected | PASS | `shots/r4-BB20b.png` |
| BB25 | – (staging list load error) | UI state | proxy `fail-list`, fresh load of the unit list | "Gagal memuat data satuan" with "Coba Lagi", no AC12 notice; after `normal` and "Coba Lagi", rows show | as expected | PASS | `shots/r4-BB23.png` |
| BB26 | AC12 | UI state | after BB20 keep `fail-list`, click "Muat Ulang" | the notice stays, no load error text; the rows come back after the failed reload | the table shows the busy skeleton for about 3 s (query retries, `isTableLoading = isLoading \|\| isFetching`, staging `index.tsx:60`, DS-M04), then 20 rows and the notice | PASS | `shots/r4-BB24.png`; `diag-r4-bb24.cjs` (row count every 250 ms). The live script asserted rows 1.5 s after the click; that expectation was wrong for a busy state |
| BB24 | AC10, AC11 (c, d), AC12 | automated | the lost-answer paths that the proxy cannot drive in one run: rename resend 409, resend 403, resend after `Kirim Ulang` with a failed refresh | as the AC rows say | as expected | PASS | WB4, WB5 test titles; `test:ui` 75 pass, `test:logic` master-unit pass |

Screenshot paths are under `.design-board/qa/item-master-data-guards/`. No password, token, or cookie is in any evidence file.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR5 | `apps/api/src/modules/application/master/unit/unit.service.ts:45` (`nameTaken`), `:50` (`toSlug`), `:56-65` (`assertSlugFree`), `:112-119` (create, P2002 after the transaction) | slug taken → 409; free → create; P2002 from a parallel write → same 409; empty slug → 400 | `apps/api/src/test/master/unit/unit.service.test.ts:41` → "AC3: refuses a create whose slug another unit has"; `:50` → "AC4: creates a different name with its plain slug"; `:69` → "AC6: one of two parallel creates wins, the other gets 409"; `:105` → "refuses a name without a valid slug"; `apps/api/src/test/master/unit/unit.routes.test.ts:179` → "AC3: answers 409 UNIT_NAME_TAKEN with a name detail for a look-alike unit" | PASS | |
| WB2 | BR5, BR6 | `unit.service.ts:137-140` (update: same slug as the current name keeps the stored slug; else check), `:149` (P2002 → 409) | rename to a taken slug; case-only rename; legacy `kg-2` saved and renamed | `unit.service.test.ts:58` → "AC5: refuses a rename to a slug another unit has"; `:83` → "AC7: a case-only rename succeeds and keeps the slug"; `:92` → "AC8: a unit with a legacy suffix slug stays editable" | PASS | |
| WB3 | BR7 | README → Rollout (read-only query, no migration) | no schema or data change on the branch | `git diff 452a5f658..HEAD -- apps/api/prisma` is empty | PASS | the user runs the query before release |
| WB4 | BR8 | `apps/web/src/features/master/unit/components/unit-form-dialog.tsx:107` (409 with `details` → field), else `errorAtom` | 409 with a name detail; 409 without details | `apps/web/src/test/master-unit/components/unit-form-dialog.test.tsx:138` → "shows a 409 UNIT_NAME_TAKEN under Nama Unit and stays open on create (AC9)"; `:154` → "... on edit (AC9)"; the "409 without details" case of the same file | PASS | |
| WB5 | BR9 | `apps/web/src/features/master/unit/unit.service.ts` (`throwOnUnknownOutcome: true` on POST and PUT), `use.unit.ts:71` (`useCommandOutcome`, no `postReplayCodes`), `:115` (`nameTaken` flag), `unit-form-dialog.tsx:47` (attempt slot outlives the panel), `:58` (`UnitFormPanel` with the guard), `:136-140` (`onCheck` → `allowLeave`), `components/index.tsx:96` (saved-but-stale notice) | lost answer; resend 201, 200, 409, 403, 429, 422; identity change; offline; paused refresh; outside close; Periksa Data; refresh failure | `apps/web/src/test/master-unit/unit.service.test.ts:34-35` (exact call list); `use.unit.test.tsx:129` → "Kirim Ulang sends the same payload; a 201 resolves success (AC10)"; `:171` → "a create resend that answers 409 UNIT_NAME_TAKEN stays uncertain with the name-taken flag (AC11 a)"; `:189` → "(AC11 c)"; `:205` → "a resend that answers 403 stays uncertain and cannot resend again (AC11 d)"; `:261` → "(AC12)"; `:333`, `:352`, `:377` (FQ08); `:402` (AC12 resend); `unit-form-dialog.test.tsx:181`, `:195`, `:210`, `:224`, `:235` (QA Q1), `:248`, `:267`, `:280` (QA Q2 a), `:290` (QA F1), `:303` (QA Q2 b), `:327`; `unit-refresh-notice.test.tsx:35`, `:61`; `unit-check-data.test.tsx:25` | PASS | |
| WB6 | BR2 (unchanged) | `unit.route.ts` `requirePerm` per write | 403 without the key, 401 without a token | `unit.routes.test.ts` → "keeps the unit permissions on detail, create, update, and delete"; "requires a token on every unit endpoint" | PASS | API suite 12360 pass |
| WB7 | DS-F04 | `unit-form-dialog.tsx` (`Sheet`, no `Dialog` for the form) | the form renders in a side panel | `unit-form-dialog.test.tsx:107` → "renders in a side panel, not a Dialog (DS-F04)" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-07-item-master-data-guards-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-07-item-master-data-guards-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna` medium. Track be r2 APPROVED (`-code-be-r2.md`); track fe r3 APPROVED (`-code-fe-r3.md`); whole branch r1 APPROVED (`-code-branch-r1.md`); QA fixes r2 APPROVED (`-code-qa-fix-r2.md`); merge delta r3 APPROVED (`-code-merge-r3.md`). `check:security`: see the gate section.

## Gate run on the final code

- `apps/api` (unchanged after `0ee98ff20`; `git diff 0ee98ff20..HEAD -- apps/api packages` is empty): `check:bun` 0, API gate 0, API suite 0, `check-parity --strict` 0 at `0ee98ff20` (`/tmp/item-master-data-guards/verify4/`).
- `apps/web` and repo checks at `d44814afb`: `check:bun` 0; web gate 0 (6168 logic tests); web `test:ui` 0 (4998 tests); web build 0; `check-parity --strict` 0; `check:security` PASS (44 changed files, 2 scopes); `postman:validate` 0; `check:plan-gate` 0; `check-commit-msg` 0; `lessons check` ok after the L507 sentence fix (`/tmp/item-master-data-guards/verify5/`).
- Earlier runs at `66570c401` had load timeouts in untouched modules while another session ran its suite; the reruns were green (`verify2`, `verify3`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB17 | "Periksa Data" closed the panel without `guard.allowLeave()`; the panel guard blocked the list search navigation and showed "Buang perubahan?" | FE | fixed in `134e92160` |
| Q2 | medium | fe worker note, BB21, BB22 | The panel guard stayed mounted while the panel was closed: it blocked list navigation after an uncertain "Tutup", and stayed off after one "Buang" or save | FE | fixed in `0e3b04d1f` |
| Q3 | medium | CODE review of the Q2 fix (F1) | A panel closed from outside while uncertain reopened with an empty field | FE | fixed in `f6dcc8c4a` |
| Q4 | medium | live BB13, BB14 (round 3) | The Q3 fix made the reset effect depend on the attempt: a first-send 409 cleared the typed name and the field message (lesson L507) | FE | fixed in `a8b80dee7` |
| Q5 | medium | merge of `origin/staging` | Staging (#798) shows `TableLoadError` on a list error; with AC12 the list showed two messages and lost its rows; later, an error with no earlier rows was hidden | FE | fixed in `00d251469`, `735daa0c2` |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (QA position, this session), 2026-12-07.
