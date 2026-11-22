# QA: warehouse access scope

Date: 2026-11-21 · Branch: `feature/warehouse-access-scope` · Plan: [2026-11-20-warehouse-access-scope](../plans/2026-11-20-warehouse-access-scope.md)
Modules: [warehouse/access-scope](../modules/warehouse/access-scope/README.md), [rbac](../modules/rbac/README.md)
Head commit: `cd1ae2f56` (code: `c213d6723`, fixes of the QA findings; full live run of every case at `f0e59a7fb`, 2026-11-22) · Team mode: solo · QA holder: Mikael Aditya N
Result: PASS at `cd1ae2f56` (Q1, Q6–Q9, Q13 closed; Q4 closed earlier); the first live run at `e8290f2ab` was FAIL (Q4) · Sign-off: Mikael Aditya N, 2026-11-22

## Environment

- API: not started by the agent; the API cases ran through `app.request()` in `bun test`.
  Web: not started by the agent. Database: `flamboyan_whscope_be_test` on 127.0.0.1 (a test
  database; never the production database), `REDIS_DB` 11.
- Accounts per role: test tokens built in the tests (system position, `warehouse:read`, one
  scoped key, two scoped keys, no key). No real account was used.
- Tools: `bun test` 1.3.14 (API route and service tests), Vitest (web logic and UI tests). No
  browser run: it needs the user's yes (FQ06).

Live browser run, 2026-11-21 (the user asked for it, FQ06):

- API (`bun run dev`, port 3000) and web (`vite dev`, port 3001) from the PR worktree at
  `e8290f2ab`. Database: `flamboyan_qa391`, a `pg_dump` clone of the local development database
  on localhost; never the production database. Redis: a separate `redis-server` on port 6380,
  so no job reached the development queues.
- Accounts: six QA accounts `qa.*@qa.local` in the clone, one per Role, with a temporary
  password outside the repo. `qa.admin` (system position), `qa.all` (`warehouse:read` and every
  `warehouse:*` key), `qa.sby` (`warehouse:read:gfg-sby` with update, delete, restore, and stock,
  given through the editor), `qa.view` (keys of `gfg-sby` and `grm-prd`, no other key),
  `qa.none` (no Warehouse key), `qa.rbac` (`system:role:manage` and `warehouse:read:gfg-sby`).
- Tool: the Orca built-in browser in a split pane beside the session; API probes with `curl`.
  Screenshots stay out of the repo. Server logs and the browser console showed no error.

Live rerun, 2026-11-22 (revision of 2026-11-21, plan T41):

- API and web from the PR worktree at `6b5d89622`, the same clone `flamboyan_qa391` and a new
  `redis-server` on port 6380 (the machine restarted, so the old Redis and the scratch files were
  gone). The six QA accounts got a new temporary password, outside the repo.
- `qa.sby` keeps the key set saved before BR17: `warehouse:read:gfg-sby`, `warehouse:update`,
  `warehouse:delete`, `warehouse:restore`, `warehouse:stock:read`. It is the legacy case of AC7,
  AC29, and BR18.
- Tool: the Orca built-in browser in a split pane, `curl` probes, `psql` reads on the clone.
  Screenshots: `/private/tmp/warehouse-access-scope/qa/` (outside the repo).

Full live run of every case, 2026-11-22 (the user asked for all cases in the live browser):

- Same stack as the rerun above, at `f0e59a7fb` (code identical to `6b5d89622`; later commits add docs).
- Fixtures added to the clone for this run, removed after it: accounts `qa.stockonly` (only
  `warehouse:stock:read`), `qa.wild` (the literal key `warehouse:read:*`), `qa.rbacall`
  (`system:role:manage` and `warehouse:read`), and the Role "QA Target Role" (a save target). Two
  `rm_stocks` rows in the period 2099-01 for BB17, also removed.
- API cases BB1–BB30 and BB42–BB46: one script with 101 checks, each with an expected status and a
  database read where the case says "unchanged" (101 PASS, 0 FAIL). BB17 (two decimals, safe range)
  and AB7 (stale token) ran by hand with `curl` and `psql`.
- Screen cases BB31–BB41, BB43, BB45, BB47–BB52, and the screen side of BB36: Orca browser, split
  pane, one login per account.

| Cases | Method | Result | What the run showed |
|---|---|---|---|
| BB1–BB5, BB11 | live API | PASS | `qa.all` total = active rows in the database; `qa.sby` 1 row, `qa.view` 2 rows; out of scope 404; no key 403; search, sort, and trash filters keep the scope |
| BB6 | live API | PASS | All 8 warehouse routes: 401 without a token, 403 for `qa.none` |
| BB7–BB10, BB42–BB44 | live API | PASS | Master actions: 403 for a scoped token (in scope and out), 200 for `warehouse:read` plus the key; create 403; clean 403 for `qa.sby` and the trashed row stays, 200 for `qa.all` |
| BB12–BB18 | live API | PASS | Stock body valid against the shared schema; 403 without the stock key, 401 without a token; 404 across scope; FG without HOLD, RM with HOLD; zero rows only with the flag; `12.34` and `0.07` stay exact (total `12.41`); a balance of `9999999999999999.99` fails loudly (500, `toSafeNumber` in the log, no number returned) |
| BB19–BB21, BB25, BB27–BB30, BB46 | live API | PASS | Missing key 422; wildcard, empty, and malformed slug 422; delegation by `warehouse:read` 200, by one key 403 for another Warehouse and 200 for its own, by a system position 200; scoped + update 422 with the message of BR17 and the Role unchanged; delete while a Role holds the key 409 and names the Role |
| BB22, BB23 | live API | PASS | Delete without a Role key 200; two parallel deletes: one 200, one 400 "Gudang sudah berada di trash" |
| BB24, BB26 | live API | PASS | A system position sees every Warehouse and its stock; the literal `warehouse:read:*` token gets an empty list and 404 |
| BB31–BB33, BB45 | browser | PASS | `qa.sby`: Gudang menu, one card; `grm-prd` by URL redirects to the dashboard without data; Stok section with 161 items; no Tambah, Edit, Hapus, Pulihkan, or Kosongkan Sampah; `qa.view`: two cards, detail without Stok |
| BB34, BB35 | browser | PASS | FG columns without HOLD; RM columns with HOLD; search, zero toggle, sort, page, and period change update the URL and survive a reload; empty period and no-match texts; tabs FG and RM only for a two-type Warehouse |
| BB36 | API and browser | PASS | Requests 1–30 answer 200, request 31 answers 429 `RATE_LIMIT_EXCEEDED`; the section showed an Alert with "Too many requests" and a retry button; the detail stays usable (Q6, closed in the findings rerun below; note Q13) |
| BB37, BB47–BB52 | browser | PASS | One checkbox per active Warehouse (10 of 10); level and scope controls; the marks and hints of BR17 and BR18; the BR4 confirm; the saved keys of AC32 |
| BB38 | browser | PASS | The key of Bali shows "Tidak bisa didelegasikan"; the save answers 403 and the Role stays empty |
| BB39, BB40 | browser | PASS | Delete of `grm-prd` shows the toast that names "QA Gudang · QA Staff 2 Gudang"; create, edit, delete, and restore each show their toast and match the database |
| BB41 | browser | PASS | `qa.none`: no Gudang menu; both URLs redirect and show no Warehouse name |
| AB7 | live API | PASS | After the Role loses its keys, the old token still lists until it expires (at most 900 s); the refreshed token gets 403 on list and detail |

Findings rerun, 2026-11-22 (the user asked to fix every open finding: plan → "Revision 2026-11-22"):

- Same stack (API :3000, web :3001, Redis :6380, `flamboyan_qa391`) at `c213d6723`. Orca
  browser in a split pane of 494 px. Widths from 700 px to 1440 px were measured in one
  same-origin iframe that the agent resized (L210).
- No fixture was added. Two editor sessions ended with Batal; both Roles stayed unchanged in the
  database.

| Finding | Method | Result | What the run showed |
|---|---|---|---|
| Q6, Q7 (BB35, BB36) | API and browser | PASS | `qa.admin` used the 30 stock reads (29 × 200, then 429); the detail without `period_month` shows the Alert "Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi." with "Coba lagi", no English text, and the picker "Bulan ini" |
| Q8 (BB38) | browser | PASS | `qa.rbac` on "QA Tanpa Gudang", Gudang tertentu: 8 of 9 Warehouses carry "Tidak bisa didelegasikan" before the tick and are disabled; Pusat SBY is enabled. Semua gudang: "Tidak bisa disimpan. Hapus hak akses yang tidak bisa didelegasikan: Lihat data gudang" and Simpan disabled. Pusat SBY only: Simpan enabled. On "QA Staff 2 Gudang" the saved key of Produksi stays ticked and enabled; Lihat data + stok blocks Simpan (the actor does not hold `warehouse:stock:read`) |
| Q9 | browser | PASS | List: `main` `scrollWidth` equals `clientWidth` at 700, 780, 800, 850, 900, 1000, 1100, 1200, 1279, 1300, and 1440 px (before the fix: 929 against 789 at 800 px). Detail breadcrumb "Detail Gudang — Pusat SBY". Pager buttons "Halaman pertama", "Halaman sebelumnya", "Halaman berikutnya", "Halaman terakhir" |
| Q1 | component test | PASS | Two RM rows with one code render as two rows without a duplicate key (`stock-section.test.tsx`); no live data has two RM rows with one code |

## Black box

The agent ran the API cases as route tests. The agent ran the screen cases BB31–BB43 in the live
browser run of 2026-11-21 (Environment), with one login per QA account; the user signs them at
the end stop. Steps for a screen case use the Role permission editor to give the keys, then a
login with an account of that Role. The revision of 2026-11-21 (BR16–BR18, AC29–AC36) changes
AC6, AC7, AC9, AC23, and AC24: rows BB7, BB8, BB10, BB42, and BB43 ran again on 2026-11-22, and BB44–BB52 cover the new rows.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | `GET /api/app/warehouse` with `warehouse:read` | 200, every Warehouse | 200, both fixtures and others listed | PASS | `warehouse.routes.test.ts` → "AC1: warehouse:read lists every Warehouse" |
| BB2 | AC2 | main | Same request with only `warehouse:read:<slug A>` | 200, Warehouse A alone, `total` 1 | as expected | PASS | → "AC2: one scoped key lists that Warehouse alone, total 1" |
| BB3 | AC3 | main | Same request with two scoped keys | 200, those two | as expected | PASS | → "AC3: two scoped keys list those two" |
| BB4 | AC4 | negative | `GET /api/app/warehouse/<slug B>` with only the key of A | 404 `NOT_FOUND` | 404, same as a missing slug | PASS | → "AC4/AB1: a Warehouse outside the scope answers 404, like a missing one" |
| BB5 | AC5 | permission | List and detail with no warehouse read key | 403 | 403 on both | PASS | → "AC5: no Warehouse read key answers 403 on list and detail" |
| BB6 | AC5 | permission | Each of the 7 warehouse routes without a token, then without its key | 401, then 403 | as expected for all 7 | PASS | → "<route>: 401 without a token", "<route>: 403 for a token without <key>" |
| BB7 | AC6 | main | `PUT /api/app/warehouse/gfg-sby` with `warehouse:read` and `warehouse:update` (`qa.all`) | 200 | 200, address saved, `updated_by` `qa.all@qa.local` | PASS | Rerun 2026-11-22; `warehouse.routes.test.ts` → "AC6: warehouse:read plus warehouse:update updates the Warehouse" |
| BB8 | AC7 | negative | `qa.sby` (scoped key with update, delete, restore): update `gfg-sby`, delete `gfg-sby`, restore a trashed Warehouse, update `grm-prd` | 403 each, nothing changes | 403 four times ("Permission required: warehouse:read"); `gfg-sby` address and `updated_by` unchanged | PASS | Rerun 2026-11-22; → "AC7/AB2: a scoped key with write keys gets 403 …" |
| BB9 | AC8 | permission | Update of A with the key of A and no `warehouse:update` | 403 | 403 | PASS | → "AC8: a scoped key without warehouse:update answers 403 on update" |
| BB10 | AC9 | negative | `POST /api/app/warehouse` as `qa.sby` (`warehouse:create` not held; route test uses `warehouse:create` with one scoped key) | 403, no Warehouse added | 403; 0 rows named "QA SBY Create" | PASS | Rerun 2026-11-22; → "AC9/BR7: create with only a scoped read key answers 403 …" |
| BB11 | AC2 | boundary | List with search, sort, and trash filters that match B, key of A only | Only rows in scope; total counts them | as expected | PASS | → "AB3: search, sort, and trash filters never widen the scope" |
| BB12 | AC10 | main | `GET /api/app/warehouse/<slug A>/stock` with the key of A and `warehouse:stock:read` | 200, body valid against the shared schema | as expected | PASS | `stock.routes.test.ts` → "AC10: a scoped key plus warehouse:stock:read returns a contract-valid body" |
| BB13 | AC11 | permission | Stock request without `warehouse:stock:read`; and without a token | 403; 401 | as expected | PASS | → "AC11: 403 for a token without warehouse:stock:read, whatever its read keys", "401 without a token" |
| BB14 | AC12 | negative | Stock of B with the key of A and the stock key | 404 | 404 | PASS | → "AC12/AB1: a Warehouse outside the scope answers 404, like a missing one" |
| BB15 | AC12 | boundary | Stock request with `warehouse:stock:read` and no read key | 404 for every Warehouse | 404 | PASS | → "warehouse:stock:read alone, with no read key, reaches no Warehouse" |
| BB16 | AC13 | main | Stock of an FG Warehouse for one period month | FG rows with GOOD and REJECT of that month | as expected | PASS | `stock.service.test.ts` → "AC13: an FG Warehouse returns FG rows with GOOD and REJECT of the exact period month" |
| BB17 | AC13 | boundary | Zero rows with `include_zero`; an RM balance with two decimals; a balance above the safe range | Zero rows show only with the flag; exact decimals; a loud failure above the range | as expected | PASS | → "include_zero shows zero rows; a trashed FG never shows", "S12: an RM balance with two decimals keeps its exact value, in rows and totals", "S12: a balance above the safe range fails loudly instead of losing cents" |
| BB18 | AC14 | main | Stock of an RM Warehouse | RM rows with HOLD, no FG row | as expected | PASS | → "AC14: an RM Warehouse returns RM rows with HOLD, code falls back to the slug without a barcode" |
| BB19 | AC15 | negative | Save a Role with the key of a missing or trashed Warehouse | 422, nothing saved | as expected | PASS | `role.route.test.ts` → "AC15/AB4: a key of a missing or trashed Warehouse answers 422 and nothing is saved" |
| BB20 | AC16 | main | Open the permission catalog; save a Role with the key of an active Warehouse | One item per active Warehouse; save 200 | as expected | PASS | `permission.route.test.ts` → "adds one warehouse:read:<slug> item per active Warehouse, none for a trashed one (AC16)"; `role.route.test.ts` → "AC16/AC28: a system position saves the key of an active Warehouse" |
| BB21 | AC17 | negative | Soft-delete a Warehouse whose key a Role holds | 409, the message names the Role | as expected | PASS | `warehouse.routes.test.ts` → "AC17/AB6: soft delete is refused with 409 while a Role holds the key, and the message names the Role" |
| BB22 | AC18 | main | Soft-delete a Warehouse whose key no Role holds | 200, moved to the trash | as expected | PASS | → "AC18: soft delete works when no Role holds the key" |
| BB23 | AC18 | boundary | Two parallel deletes of one Warehouse | Exactly one succeeds | as expected | PASS | `warehouse.service.test.ts` → "two deletes that wait on the row lock: exactly one succeeds, the other answers already in trash" |
| BB24 | AC20 | permission | List, detail, and stock as a system position with no keys | 200 on all | as expected | PASS | `warehouse.routes.test.ts` → "AC20: a system position with no keys lists and opens every Warehouse"; `stock.routes.test.ts` → "AC20: a system position with no keys reads the stock" |
| BB25 | AC21 | negative | Save a Role with `warehouse:read:*`, `warehouse:read:`, or a malformed slug | 422 | 422 | PASS | `role.route.test.ts` → "AC21/AB4: a wildcard, an empty slug, or a malformed slug answers 422" |
| BB26 | AC22 | negative | List and detail with a token that holds the literal `warehouse:read:*` | Empty list; 404 on detail | as expected | PASS | `warehouse.routes.test.ts` → "AC22: a literal warehouse:read:* key grants nothing" |
| BB27 | AC25 | main | An actor with `warehouse:read` adds the key of any Warehouse to a Role | 200 | 200 | PASS | `role.route.test.ts` → "AC25: an actor with warehouse:read adds the key of any Warehouse" |
| BB28 | AC26 | negative | An actor with only the key of A adds the key of B to a Role | 403, the Role unchanged | as expected | PASS | → "AC26/AB5: an actor with only another Warehouse key is refused 403 and the Role is unchanged" |
| BB29 | AC27 | main | The same actor adds the key of A | 200 | 200 | PASS | → "AC27: the same actor adds the key it holds" |
| BB30 | AC28 | main | A system position with no keys adds a Warehouse key | 200 | 200 | PASS | → "AC16/AC28: a system position saves the key of an active Warehouse" |
| BB31 | AC19 | main | Web: login `qa.sby`; open the sidebar and `/warehouse` | The Gudang menu shows; the list shows that Warehouse alone | Menu Gudang shows; the list shows Pusat SBY alone, "1-1 dari 1"; no "Tambah Gudang" button | PASS | Live run 2026-11-21 |
| BB32 | AC4 | negative | Web: the same login opens `/warehouse/grm-prd` by URL | Redirect away or the not-found state; no data of that Warehouse | Redirect to `/`; the network log has no `grm-prd` request | PASS | Live run 2026-11-21 |
| BB33 | AC10, AC11 | permission | Web: open a Warehouse detail as `qa.sby` (stock key) and as `qa.view` (no stock key) | The Stok section shows only with the key | `qa.sby`: section shows; `qa.view`: detail of Produksi without the section, no Edit or Hapus; API stock 403 | PASS | Live run 2026-11-21 |
| BB34 | AC13, AC14 | main | Web as `qa.all`: Stok of `gfg-sby` (FG) and `grm-kdn` (RM); change Periode, search, the zero toggle, the page, and a sort column; reload | FG rows without HOLD; RM rows with HOLD; the URL keeps the state; numbers align right | FG: GOOD and REJECT, Good 314.180 and 161 items (2026-11), equal to the database; zero toggle 189 rows; search "HOLY" 11 rows; sort GOOD asc and desc; page 2 of 4 for 2026-10 (76 rows, Good 77.768); the reload keeps every parameter. RM: HOLD column, Good 2.858.092 and 212 items, equal to the database. Tabs FG and RM on `gudang-qc` (`item_type=RM`) | PASS | Live run 2026-11-21; SQL sums on the clone |
| BB35 | AC13 | state | Web: Stok section empty period, search without a match, a failed request | "Belum ada stok pada periode ini."; "Tidak ada item yang cocok dengan pencarian."; the error `Alert` with retry | Maret 2026: "Belum ada stok pada periode ini."; search "ZZZTIDAKADA": "Tidak ada item yang cocok dengan pencarian."; 429: Alert "Terjadi kesalahan" with "Coba lagi", which reloads the rows after the window. Loading skeleton not captured (fast local server) | PASS | Live run 2026-11-21; notes Q6, Q7 |
| BB36 | AC13 | boundary | API: more than 30 stock reads in 60 s with one account | 429 `RATE_LIMIT_EXCEEDED` (the code of the rate limiter middleware); the section shows "Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi." | Requests 1–30 answered 200, request 31 answered 429 `RATE_LIMIT_EXCEEDED`; at `c213d6723` the section shows the Indonesian text with a retry button | PASS | Live run 2026-11-21 and 2026-11-22; Q6 closed, note Q13 |
| BB37 | AC16, AC23, AC24 | main | Web as `qa.admin`: the panel "Gudang" of a Role; choose "Gudang tertentu" | One checkbox per active Warehouse; "Kelola master" disabled; a Role with the legacy set of two scoped keys opens with both checked | 10 checkboxes for 10 active Warehouses in the database; "Kelola master" disabled; QA Staff 2 Gudang opened with Produksi and Pusat SBY checked | PASS | Live run 2026-11-22; the panel "Warehouse — Akses per Gudang" of the first run was replaced by the panel "Gudang" |
| BB38 | AC26 | permission | Web: `qa.rbac` (only the key of `gfg-sby`) adds the key of Bali to a Role | The key shows "Tidak bisa didelegasikan" before the tick and cannot be ticked; Simpan is disabled while an added key cannot be delegated; the server refuses it (403) | First run: the label showed after the tick and the save answered 403. At `c213d6723`: the key is marked and disabled before the tick; Semua gudang shows "Tidak bisa disimpan…" with Simpan disabled; the Role is unchanged | PASS | Live run 2026-11-21 and 2026-11-22; Q8 closed |
| BB39 | AC17 | negative | Web as `qa.all`: "Hapus" on `grm-prd`, whose key the Role "QA Staff 2 Gudang" holds | Error toast with the server message that names the Role; the Warehouse stays | Toast "Gudang masih menjadi akses Jabatan: QA Gudang · QA Staff 2 Gudang. Pindahkan hak akses gudang itu dulu."; `grm-prd` stays active | PASS | Live run 2026-11-21 |
| BB40 | AC9, AC18 | main | Web as `qa.all`: create "QA Gudang Uji", edit its address, delete it, restore it from Trash | Each action succeeds and shows its toast | Create 201 (`qa-gudang-uji`), update saved, "Gudang dipindah ke trash", "Gudang dipulihkan"; database rows match | PASS | Live run 2026-11-21 |
| BB41 | AC5 | permission | Web: login `qa.none`; sidebar; open `/warehouse` and `/warehouse/gfg-sby` | No Gudang menu; both URLs redirect | No Gudang menu; both redirect to `/`; API list and detail 403 | PASS | Live run 2026-11-21 |
| BB42 | AC7, AB2, AB3 | negative | API as `qa.sby`: update and delete of `gfg-sby` and `grm-prd`; create; list | 403 on every master action, in scope and out; the list keeps the scope | 403 on each master action; list 200 with `gfg-sby` only | PASS | Rerun 2026-11-22 (the 2026-11-21 run expected 404 outside the scope, before BR6 was revised) |
| BB43 | AB8, AC29 | negative | Web as `qa.sby`: open Trash; API `DELETE /api/app/warehouse/clean` as `qa.sby` while `qa-gudang-trash-rev` is in the trash | No "Kosongkan Sampah" button; the clean is refused; the trashed row stays | Trash shows no "Kosongkan Sampah" and no "Tambah Gudang"; API 403; `qa-gudang-trash-rev` still trashed | PASS | Rerun 2026-11-22 (`bb43r-sby-trash.png`); the 2026-11-21 run was FAIL (Q4) |
| BB44 | AC30 | main | API as `qa.all`: `DELETE /api/app/warehouse/clean` | 200, the trashed row is removed | 200 `{"deleted":1}`; 0 rows `qa-gudang-trash-rev` | PASS | Rerun 2026-11-22; → "AC30: warehouse:read plus warehouse:delete cleans the trash" |
| BB45 | AC6–AC9, AC29 | permission | Web: list, Trash, and detail `gfg-sby` as `qa.sby`, then as `qa.all` | `qa.sby`: no Tambah Gudang, card Edit or Hapus, Kosongkan Sampah, detail Edit or Hapus; Stok shows. `qa.all`: all show | As expected for both accounts | PASS | `bb7r-sby-list.png`, `bb7r-sby-detail.png`, `bb40r-all-detail.png` |
| BB46 | AC31 | negative | `PUT /api/app/rbac/roles/<qa-staff-2-gudang>/permissions` as `qa.admin` with `warehouse:read:gfg-sby` and `warehouse:update` | 422, the Role unchanged | 422 "Kelola master gudang butuh cakupan Semua gudang."; keys unchanged; control save with the scoped keys and `warehouse:stock:read` → 200, then restored | PASS | Rerun 2026-11-22; `role.route.test.ts` → AC31 |
| BB47 | AC32 | main | Editor as `qa.admin`, Jabatan QA Staff 2 Gudang: Gudang tertentu, only Pusat SBY, Lihat data + stok, Simpan | The Role holds exactly `warehouse:read:gfg-sby` and `warehouse:stock:read` | Exactly those two keys in the clone; then restored to the original keys | PASS | `bb-ac32-before-save.png` |
| BB48 | AC33 | main | Editor for the Role of `qa.all` (`warehouse:read` and every `warehouse:*` key) | Semua gudang, Kelola master, no mark | Covered by the logic test; live: `qa.all` uses every master action (BB45) | PASS | `warehouse-access.test.ts` → AC33 |
| BB49 | AC34 | negative | Editor, Jabatan Staff IC: select Gudang tertentu | Kelola master disabled with "Kelola master hanya untuk cakupan Semua gudang."; Simpan disabled with "Pilih minimal satu gudang." while no Warehouse is checked | As expected; Batal, nothing saved | PASS | `bb-ac34-specific.png` |
| BB50 | AC35 | main | Editor, Jabatan Staff IC (`warehouse:read` and the four master keys, no stock key) | Semua gudang, Lihat data, mark "Disesuaikan saat disimpan" with the four master keys; the Role keys unchanged | As expected ("−4 dicabut" before save); keys unchanged in the clone after Batal | PASS | `bb-ac35-staffic-panel.png` |
| BB51 | AC36 | main | Editor, Jabatan Purchase FFO (only `warehouse:read` of the `warehouse:*` keys) | Semua gudang, Lihat data, no mark | As expected | PASS | `bb-ac36-ffo.png` |
| BB52 | AC24, BR14 | negative | Editor, Purchase FFO (holds `purchase:po:fragrance:write`): select Cakupan Tidak ada akses | The BR4 dialog lists the dependent key; Batal keeps Semua gudang | Dialog "Hapus izin yang dibutuhkan" lists "Buat dan edit draft Purchase Order fragrance"; Batal keeps Semua gudang; nothing saved | PASS | `bb-br4-confirm.png`; fe security Finding 1 fix `52e89506b` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/warehouse/warehouse.shared.ts:10` | `warehouse:read` → scope all | `warehouse.service.test.ts` → "resolveWarehouseScope: system and warehouse:read grant all; scoped keys give their slugs; a wildcard gives none" | PASS | |
| WB2 | BR2 | `packages/shared/src/rbac/scoped-keys.ts` (`buildScopedKey`, `parseScopedKey`) | valid slug, wildcard, empty, colon, uppercase, 255 and 256 characters | `scoped-keys.test.ts` → "builds the Warehouse read key from a slug (AC16)", "refuses a wildcard, an empty slug, a colon, uppercase, and a slug over 255 characters (AC21)" | PASS | |
| WB3 | BR3 | `warehouse.service.ts:128` (`list` with `warehouseScopeWhere`) | scope all, scope with slugs, empty scope | `warehouse.service.test.ts` → "list returns only the Warehouses in scope; an empty scope returns none" | PASS | |
| WB4 | BR4 | `warehouse.service.ts:159` (`detail` with `scopedSlugWhere`) | in scope, out of scope → `NotFoundError` | `warehouse.service.test.ts` → "detail, update, softDelete, and restore answer NotFound outside the scope and change nothing" | PASS | |
| WB5 | BR5 | `apps/api/src/middleware/permission.ts` (`requirePerm` with `scoped`), `warehouse.route.ts:31`, `:51` | static key, scoped key, neither, other prefix, no option | `permission.test.ts` → "200 when user holds one scoped key of the static key prefix", "403 when user holds neither the static key nor a scoped key", "scoped key is not accepted without the option" | PASS | |
| WB6 | BR6 | `apps/api/src/modules/application/warehouse/warehouse.route.ts` (`PUT /:slug`, `DELETE /:slug`, `PATCH /restore/:slug`: static `requirePerm("warehouse:read")` before the action key); service scope kept | scoped token with write keys → 403; `warehouse:read` + key → 200; `warehouse:read` only → 403 | `warehouse.routes.test.ts` → "AC6 …", "AC7/AB2 …", "AC8 …" | PASS | Revision 2026-11-21 (`c6970f118`) |
| WB7 | BR7 | `warehouse.route.ts` (`POST /`, `DELETE /clean`: static `requirePerm("warehouse:read")` before the action key) | scoped token → 403; `warehouse:read` + key → clean works | `warehouse.routes.test.ts` → "AC9/BR7 …", "AC29/AB8 …", "AC30 …" | PASS | Closes Q4 |
| WB8 | BR8 | `stock/stock.route.ts:16`, `stock/stock.service.ts:63` | no stock key → 403; stock key without scope → 404 | `stock.routes.test.ts` → "AC11: …", "AC12/AB1: …", "warehouse:stock:read alone, with no read key, reaches no Warehouse" | PASS | |
| WB9 | BR9 | `stock/stock.service.ts:63-130` | FG branch, RM branch, `item_type` not a type → 422, exact period, zero rows, safe-number check, tie-break | `stock.service.test.ts` → "AC13: …", "AC14: …", "include_zero shows zero rows; a trashed FG never shows", "S12: …" (two), "D10: rows with the same code and the same sort value keep a stable order by item id, across pages" | PASS | |
| WB10 | BR10 | `apps/api/src/modules/application/rbac/role/role.service.ts:158-173`, `:193` | form check (wildcard, empty), missing or trashed Warehouse, active Warehouse, one query for many keys | `role.route.test.ts` → "AC15/AB4: …", "AC21/AB4: …", "AC16/AC28: …"; `role.service.test.ts` → "a Warehouse key is checked in one query for any number of keys" | PASS | |
| WB11 | BR11 | `warehouse.service.ts:238` (`assertNoRoleHoldsWarehouseKey`), `:271-274` (lock, trash re-check) | a Role holds the key → 409; no Role → delete; lock order with the Role save | `warehouse.service.test.ts` → "softDelete is refused with 409 naming every Role that holds the key; other keys do not block", "two deletes that wait on the row lock: …"; `role.service.test.ts` → "a save waits behind a delete …", "a delete waits behind a save …", "parallel save and delete never leave a trashed Warehouse with a key in a Role" | PASS | |
| WB12 | BR12 | `apps/web/src/features/auth/use.permissions.ts` (`holdsScopedKey`), `require-permission.ts` (`orScoped`, `orScopedKey`), `components/layout/sidebar.config.ts` | static key, one scoped key, wildcard literal, exact key of this Warehouse, key of another Warehouse | `sidebar.permissions.test.ts`, `require-permission.test.ts` | PASS | UX only; the backend is the authority |
| WB13 | BR13 | `permission.ts` (`is_system` bypass), `warehouse.shared.ts:11` | system position → scope all | `warehouse.routes.test.ts` → "AC20: …"; `stock.routes.test.ts` → "AC20: …" | PASS | |
| WB14 | BR14 | `packages/shared/src/rbac/permission-dependencies.ts` (`missingPrerequisites`: exact `warehouse:read` for the four master keys), `apps/web/src/features/rbac/role/permission-selection.ts`, `use.permission-editor.ts` (`setWarehouseAccess` with the BR4 confirm) | scoped key meets the prerequisite of `warehouse:stock:read` and other modules' keys; not of master keys; a Cakupan change that removes a needed `warehouse:read` asks the confirm | `permission-dependencies.test.ts`; `permission-selection.test.ts`; `use.permission-editor.test.tsx` | PASS | Revised 2026-11-21 (`88ee3f92a`, `52e89506b`) |
| WB17 | BR16 | `packages/shared/src/rbac/warehouse-access.ts` (`warehouseAccessKeys`), `apps/web/src/features/rbac/role/components/warehouse-access-panel.tsx`, `permission-scopes.ts` (one scope `kind: "warehouse"`) | each Cakupan and Level pair; several slugs; Tidak ada akses | `warehouse-access.test.ts`; `warehouse-access-panel.test.tsx`; `permission-scopes.test.ts` | PASS | |
| WB18 | BR17 | `warehouse-access.ts` (`holdsMasterKeyWithoutWarehouseRead`), `apps/api/src/modules/application/rbac/role/role.service.ts` (`updateRolePermissions`, before the transaction) | master key without `warehouse:read` → 422; with it → 200; panel disables Kelola master for Gudang tertentu | `warehouse-access.test.ts`; `role.route.test.ts` → AC31; `warehouse-access-panel.test.tsx` → AC34 | PASS | `aed55d383` |
| WB19 | BR18 | `warehouse-access.ts` (`warehouseAccessChoiceOf`), `permission-selection.ts` (`normalizeWarehouseAccess`), editor save | nearest level; removed keys; save writes the normalized set | `warehouse-access.test.ts` → AC35, AC36; `permissions-dialog.test.tsx` | PASS | |
| WB15 | BR15 | `apps/api/src/lib/rbac/role-assignment.ts:35` (`missingPermissions`), `permission-selection.ts:113` (`canDelegatePermission`) | system position, same key, `warehouse:read`, another Warehouse key, no key | `role.service.test.ts` → "missingPermissions: warehouse:read covers every Warehouse key and nothing else (BR15)"; `role.route.test.ts` → "AC25: …", "AC26/AB5: …", "AC27: …", "an actor with no Warehouse key cannot add one, and keeps removing free"; `permissions-dialog.test.tsx` (AC25–AC28) | PASS | |
| WB16 | AB7 | `apps/api/src/modules/auth/auth.service.ts` (refresh reads the Role keys) | key added, key removed | `auth.service.test.ts` → the AB7 removal case added in `87cab1d1b` | PASS | The old token works until it expires, at most 900 s |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-20-warehouse-access-scope-be-security.md` (with section Revision 2026-11-21) | 0 | PASS |
| fe | `docs/reviews/2026-11-20-warehouse-access-scope-fe-security.md` (with section Revision 2026-11-21; Finding 1 low fixed in `52e89506b`) | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna`, effort `medium`. Track be: round 2
`APPROVED` (`docs/reviews/2026-11-20-warehouse-access-scope-code-be-r2.md`). Track fe: round 2
`APPROVED` (`…-code-fe-r2.md`). Whole branch: round 2 `APPROVED` at `96e2977f0`
(`…-code-branch-r2.md`).

Revision 2026-11-21: CODE be r1 `APPROVED` (`docs/reviews/2026-11-21-warehouse-access-scope-revision-code-be-r1.md`), CODE fe r1 `APPROVED` (`…-revision-code-fe-r1.md`), whole branch r1 `APPROVED` at `6e5ea5974`, r2 on the fe test fix `REVISE` with one high finding outside the delta, rejected with evidence (`…-revision-code-branch-r2.md`), r3 `APPROVED` (rejection of r2 F1 holds; `…-revision-code-branch-r3.md`). Baseline at `9680ccab8`: API suite 6511 pass, 0 fail; `security-quality: PASS`; `test:ui` 1 fail fixed in `148bf6e4e` (2135 pass).

QA findings fixes 2026-11-22: CODE r1 `REVISE` (one low doc finding, fixed in `cd1ae2f56`), r2 `APPROVED` (`docs/reviews/2026-11-22-warehouse-access-scope-qa-fixes-code-r1.md`, `…-r2.md`). The fixes change only `apps/web` and docs, so the security evidence files keep their result; `check:security` PASS on `c213d6723`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | CODE branch r1, slice 2 F1 | Two RM rows share a table row id when the barcode of one RM equals the slug of another | FE | closed 2026-11-22: the row id is the row index plus the code (`c213d6723`) |
| Q2 | low | be security F3 | A Role with a warehouse write key and no read key now gets 404 on that action | BE | accepted as a release note (module README → Release notes) |
| Q3 | low | be security F4 | The permission catalog shows active Warehouse names to every RBAC reader | BE | accepted by design |
| Q4 | medium | Live run BB43 | `DELETE /api/app/warehouse/clean` hard-deleted every trashed Warehouse with no scope check. A Role with only `warehouse:read:gfg-sby` and `warehouse:delete` removed `manukan`, which it cannot see | BE, FE | closed 2026-11-22: master routes need `warehouse:read` (`c6970f118`); the button hides (`c3ee52c42`); rerun BB43 PASS |
| Q5 | low | Live run | A scoped Role cannot use delete or restore: BR11 refuses the delete of its own Warehouse, and a trashed Warehouse is not in its scope | SA | closed: the revision limits master actions to the scope Semua gudang (BR6, BR7, BR17) |
| Q6 | low | Live run BB36 | The 429 message shows in English ("Too many requests") in the Stok `Alert`; UI text is Indonesian | BE | closed 2026-11-22: the section shows an Indonesian text for 429 (`c213d6723`); live rerun PASS |
| Q7 | low | Live run BB35 | After a failed stock request the period picker shows "Pilih Periode" instead of the period of the URL | FE | closed 2026-11-22: without a URL period the picker shows "Bulan ini", the API default (`c213d6723`); live rerun PASS |
| Q8 | low | Live run BB38 | The editor marks a Warehouse key "Tidak bisa didelegasikan" only after the tick, and "Simpan Hak Akses" stays enabled until the server refuses | FE | closed 2026-11-22: mark before the tick, disabled unticked checkbox, Simpan blocked for an added key only (`c213d6723`); live rerun PASS |
| Q9 | info | Live run | Not from this PR: the Warehouse list scrolls sideways at about 800 px (`main` `scrollWidth` 929 > `clientWidth` 797, `scrollLeft` 132); the detail breadcrumb shows "ERP > ERP"; the pager icon buttons have no `aria-label` | FE | closed 2026-11-22 for the Warehouse screens (`c213d6723`); the same toolbar row without wrap stays in seven other list screens (follow-up) |
| Q10 | info | Live run | Not from this PR: `gfg-sby` (type FG only) holds 39 RM stock rows (2026-08, 2026-09) that no tab shows | SA | follow-up (data): a correction changes stock data and needs the data owner |
| Q11 | info | Rerun 2026-11-22 | The 403 of a master action reads "Permission required: warehouse:read" in English. Every `requirePerm` refusal uses this text; the UI hides the buttons, so a user sees it only through the API | BE | follow-up (not from this revision): a change touches every module and its tests; the warehouse screens hide the buttons |
| Q12 | info | Baseline 2026-11-22 | The fe track ran `test:ui` only for its module folders and missed `src/test/reports/master-trash-tools.test.tsx`, which mocks `usePermissions` without `hasAll` | FE | fixed in `148bf6e4e`; lesson candidate |
| Q13 | info | Full live run 2026-11-22 | The rate limiter middleware answers 429 with the code `RATE_LIMIT_EXCEEDED` (`apps/api/src/middleware/rate.limit.ts:163`); `TooManyRequestsError` and `apps/api/docs/ERROR_HANDLING.md` use `TOO_MANY_REQUESTS`. Not from this PR. `api.md` of this module now names the code the route returns | BE | closed 2026-11-22: `ERROR_HANDLING.md` names `RATE_LIMIT_EXCEEDED` and `RATE_LIMIT_BLOCKED` (`c213d6723`, `cd1ae2f56`); the code stays, the integration OpenAPI publishes it |

## Sign-off

- [x] Every BB and WB row is PASS. (Rerun 2026-11-22: BB7, BB8, BB10, BB42, BB43 PASS; BB44–BB52 PASS; WB6, WB7, WB14 revised, WB17–WB19 added.)
- [x] No high or medium finding is open. (Q4 closed; Q1, Q6–Q9, Q13 closed 2026-11-22; Q2, Q3 accepted; Q10, Q11 follow-up; Q12 fixed.)
- [x] No password, token, cookie, or reset link appears in the evidence.

- [x] The user watched a live walk-through before the sign-off (2026-11-22, `2e8d19415`, Orca browser in a split pane, `flamboyan_qa391`). Eight steps PASS: `qa.sby` list, detail, out-of-scope URL, and 429 text; `qa.all` list with 9 Warehouses; `qa.none` without the menu; `qa.rbac` delegation marks; `qa.admin` "Kelola master" rule. Both Roles opened in the editor stayed unchanged.

QA sign-off: Mikael Aditya N, 2026-11-22. Black box sign-off (solo mode): Mikael Aditya N (user), 2026-11-22.

After the sign-off, `origin/main` (PR #390, SSO multi-app) was merged at `0566fed4d`. The merge changed the Role editor and the permission list (plan ledger, row `merge`). CODE review merge r1 `APPROVED`; the gates and the API suite pass.

Merge rerun, 2026-11-22, at `292974f17` (code of `0566fed4d`), user request "jalankan ulang QA editor Role live di Orca":

- Same stack (API :3000, web :3001, private Redis :6380, `flamboyan_qa391`). The two SSO migrations of `main` were applied to the clone with `migrate deploy` (a development clone, not production).
- Fixture for AC52, removed after the run: client `test` got `sso:test:access`, catalog keys `test:order:read` (view) and `test:order:refund` (full, needs read), and `qa-admin-rbac` got `test:order:read`.
- Every editor session ended with Batal. After the run, `qa-tanpa-gudang`, `qa-staff-2-gudang`, `qa-kepala-sby`, and `qa-admin-rbac` hold their keys from before the run.

| Case | Method | Result | What the run showed |
|---|---|---|---|
| Permission list | API | PASS | A Warehouse item carries `level` `view` and `depends_on` `[]`; the Warehouse items come before the app items; the catalog item carries `app` and `retired` |
| AC31 (BR17) | API | PASS | `qa.admin` saves a Warehouse key with `warehouse:update`: 422 "Kelola master gudang butuh cakupan Semua gudang."; the Role is unchanged |
| AC21, AC16 | API | PASS | `warehouse:read:*` answers 422; a valid Warehouse key saves (200), then the Role was saved back to `user:read` |
| AC52, BR29 | API | PASS | `qa.rbac` adds `test:order:refund`: 403 that names the key; an unknown catalog key answers 422 |
| BB38 (Q8) | browser | PASS | `qa.rbac` on "QA Tanpa Gudang", Gudang tertentu: 8 of 9 Warehouses marked and disabled, Pusat SBY enabled; Semua gudang: "Tidak bisa disimpan… Lihat data gudang" and Simpan disabled |
| AC52 | browser | PASS | `qa.rbac` ticks "Refund order": the mark, "Ditambahkan otomatis: Lihat order", "Tidak bisa disimpan… Refund order", Simpan disabled. Without Refund order, "Lihat order" alone enables Simpan |
| AC36, AC34 | browser | PASS | `qa.admin` on "QA Staff 2 Gudang": no mark, "Kelola master" disabled with its hint; back from Semua gudang + Kelola master to Gudang tertentu sets "Lihat data + stok" |
| AC32 | browser | PASS | Semua gudang + Kelola master: +6 added (read, stock, four master keys), −2 removed (the two Warehouse keys) |
| AC35 (BR18) | browser | PASS | "QA Kepala Gudang SBY": Gudang tertentu, Lihat data + stok, mark "Disesuaikan saat disimpan: dicabut warehouse:update, warehouse:delete, warehouse:restore" |
| AC24 | browser | PASS | A PO write key with Tidak ada akses selects Semua gudang and lists "Lihat data gudang" in "Ditambahkan otomatis" |
