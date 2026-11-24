# QA: data retention

Date: 2026-11-24 · Branch: `bugfix/data-retention` · Plan: [2026-11-24-data-retention](../plans/2026-11-24-data-retention.md)
Modules: [activity-log](../modules/activity-log/README.md), [sso](../modules/sso/README.md) (BR31), [ADR 0012](../architecture/0012-data-retention.md)
Head commit: see the plan ledger row `self-review QA` (code reviewed at `3d7dae33a`; QA Q1–Q3 fixes T24–T26 reviewed at `b13b738f1`, retested in Findings) · Team mode: solo · QA holder: Mikael Aditya N (agent: claude-opus-5-5)
Result: PASS · Sign-off: Mikael Aditya N (black box, end stop), 2026-11-24

## Environment

- API: `http://localhost:3000` (`bun run dev`, worktree `abalone`) · Web: `http://localhost:3001` · Database:
  `flamboyan_dataret_contract` (worktree development database, seeded), Redis index 12 (empty before the run).
  Never the production database.
- Accounts per role: `developer` (system position, passes every permission check); `staff-purchasing` (no
  `activity_log:*` key). No seeded role holds `activity_log:clean` without the system position, so the allowed case
  uses the system account.
- Tools: Python harness `.design-board/qa/data-retention/bb.py` (prints status and error codes only); Orca built-in
  browser, split pane. Screenshots in `.design-board/qa/data-retention/`.
- Web workaround (BB10–BB18 run): the Vite dev proxy for `/api` answered 404/406 (TanStack Start answered instead of the API; see Q1, fixed by T24 and retested without the workaround).
  The run used `VITE_API_URL=http://localhost:3000` in the worktree `apps/web/.env` (gitignored). CORS allows
  `http://localhost:3001` (preflight 204 checked).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC8 | main | developer posts `{ mode: "olderThan", days: 365 }`, polls `GET /clean/:jobId` | 202 with `jobId`; job completed | 202, jobId; completed, deleted 0 | PASS | `bb-result.json` |
| BB2 | AC9 | negative, boundary | `days: 364` | 422 `VALIDATION_ERROR` | 422 `VALIDATION_ERROR` | PASS | `bb-result.json` |
| BB3 | AC10 | negative | `{ mode: "all" }` | 422 `VALIDATION_ERROR` | 422 `VALIDATION_ERROR` | PASS | `bb-result.json` |
| BB4 | AC9 | negative, boundary | `days: 36501` | 422 `VALIDATION_ERROR` | 422 `VALIDATION_ERROR` | PASS | `bb-result.json` |
| BB5 | AC8 | boundary | `days: 36500` | 202; job completed | 202; completed | PASS | `bb-result.json` |
| BB6 | AC8 | permission | `staff-purchasing` posts `days: 365` | 403 | 403 `FORBIDDEN` | PASS | `bb-result.json` |
| BB7 | AC8 | permission | no session | 401 | 401 `UNAUTHORIZED` | PASS | `bb-result.json` |
| BB8 | AB3 | race | two parallel cleans | one 202, one 409 | `[202, 409]` | PASS | `bb-result.json` |
| BB9 | AB1 | abuse | erase the recent trail: `days: 1` | 422 `VALIDATION_ERROR` | 422 `VALIDATION_ERROR` | PASS | `bb-result.json` |
| BB10 | AC11 | main (screen) | open `/activity-log`, click "Bersihkan" | dialog with presets 365, 730, 1095 hari, custom input, note "Log 365 hari terakhir selalu disimpan.", no "Semua log" | as expected | PASS | `bb10-dialog-open.png` |
| BB11 | AC11 | negative, boundary | custom 364, click "Bersihkan" | "Minimal 365 hari", no confirm | as expected | PASS | `bb11-min-364.png` |
| BB12 | AC11 | negative, boundary | custom 36501, click "Bersihkan" | "Maksimal 36500 hari", no confirm | as expected | PASS | `bb12-max-36501.png` |
| BB13 | AC11 | main | preset 730, "Bersihkan" | ConfirmDialog "Hapus log lebih lama dari 730 hari?"; "Batal" closes it and sends nothing | as expected; no request after "Batal" | PASS | `bb13-confirm-730.png` |
| BB14 | AC8, AC11 | main | preset 730, "Bersihkan", confirm "Bersihkan" | one `POST /clean` 202; status "Selesai — 0 log dihapus." | as expected; one 202 in the API log | PASS | `bb14-completed.png`, `dev.log` |
| BB15 | AC11 | state (processing) | pause the worktree queue (Redis index 12), confirm a 365-day clean | dialog shows "Memproses pembersihan… (waiting)"; after resume "Selesai" | as expected | PASS | `bb15-processing.png` |
| BB16 | AC11 | state (error) | hold `activity-log:clean:lock` with another token (index 12), confirm a clean | 409; toast "Pembersihan log sedang berjalan di latar belakang."; the dialog stays open | as expected; one 409 in the API log; lock removed after the case | PASS | `bb16-error-409.png`, `dev.log` |
| BB17 | AC8 | permission (screen) | `staff-purchasing` (no `activity_log:*`) opens `/activity-log` | route guard sends the user to the Dashboard; no "Log Aktivitas" menu | as expected | PASS | `bb17-permission-staff.png` |
| BB18 | AC11 | permission (screen) | `staff-purchasing` with `activity_log:read` added for this case only (worktree DB, reverted after) opens `/activity-log` | list visible, no "Bersihkan" button (`ui.md` → Permission matrix, read-only holder) | list shown, 0 "Bersihkan" buttons; role reverted | PASS | `bb18-read-only.png` |

The list screen keeps its legacy loading, empty, and error states; this change did not touch them (`ui.md` → States). The dialog states (processing, completed, error) are BB14–BB16. QA final review r1 (F1) asked for BB15–BB18.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, BR2 (AC1) | `apps/api/src/modules/application/activity-log/activity-log.service.ts:80` | cutoff once per run; `created_at < cutoff` both in select and delete | `src/test/activity-log/service.test.ts` → "AC1: a row of 364 days stays and a row of 366 days is gone" | PASS | |
| WB2 | BR2 (AC2) | same | batch loop, 1000 per batch, ends on a short batch | `service.test.ts` → "AC2: 2 500 old rows are deleted in three batches of 1000 + 1000 + 500" | PASS | |
| WB3 | BR2 (AC3, AC3b, AC3c) | `apps/api/src/queues/activity-log.processor.ts:44,68`; `activity-log.queue.ts:73` | lock held by another → skipped; empty lock → taken; lock lost before a batch → stop, `interrupted` | `processor.test.ts` → "AC3: …", "AC3b: skips when another token holds the lock …", "AC3b: takes an empty lock and runs", "AC3c: a lock lost before the next batch …"; `service.test.ts` → "stops before its next batch …", "a gate that throws …" | PASS | |
| WB4 | BR3 (AC4, AC5) | `activity-log.processor.ts:68` | `deleted > 0` both sides | `processor.test.ts` → "AC4: a run that finds no old row writes no CLEAN row", "AC5: a run that deletes 3 rows writes one CLEAN row by system@system.local" | PASS | A failed CLEAN write is logged, not retried (rejected review finding; `logActivityFor` is fail-safe) |
| WB5 | BR4 (AC6, AC7) | `activity-log.processor.ts:97` (bootstrap); unknown-name branch | legacy `wipe` removed by key with its delayed job; second bootstrap idempotent; `wipe` job refused | `bootstrap.test.ts` → "AC6: removes the legacy wipe entry and its delayed job …", "a second bootstrap keeps one retention entry (J09)"; `processor.test.ts` → "AC7: a stale wipe job fails as an unknown job and deletes nothing" | PASS | The legacy entry exists in the local dev Redis (index 1, next run 2027-01-01 03:00 WIB): the first worker start after deploy must run this bootstrap |
| WB6 | BR5 (AC8–AC10, AB1, AB2) | `packages/shared/src/activity-log/activity-log.schema.ts:25`; job schema in `activity-log.processor.ts` | `days` 365..36500, `mode` literal | `packages/shared/src/activity-log/activity-log.schema.test.ts`; `route.test.ts` → "AC8: 202 …", "AC9: 422 …", "422 … above the 36500 ceiling …", "AC10: 422 …"; `processor.test.ts` → "rejects a clean payload below …", "… above the 36500-day ceiling …" | PASS | |
| WB7 | BR6 (AC11) | `apps/web/src/features/activity-log/components/clean-dialog.tsx:24-40,86-87` | presets; min and max messages; ConfirmDialog; cancel; one call per confirm | `apps/web/src/test/activity-log/clean-dialog.test.tsx` (6 tests); `clean-dialog.confirm-guard.test.tsx` (2 tests) | PASS | The `confirmOpen` guard is proven with a stub ConfirmDialog that stays mounted: without the guard, the second confirm sends a second clean (mutation probe red, 2026-11-24) |
| WB8 | BR7, BR8 (sso BR31, AC57–AC60) | `apps/api/src/modules/oidc/queue/sso-session.service.ts:266` | `NOT EXISTS` live row (`revoked_at` null and `expires_at` > now UTC); other causes isolated by a live family row | `src/test/oidc/queue/sso-reconcile.test.ts` → "AC25 → AC57 …", "AC58 …", "AC59 …", "AC60 …"; AC11, AC13, AC22, finally test re-proven by break-and-restore | PASS | `EXPLAIN (ANALYZE, BUFFERS)` with 10,000 open sessions: 6.9 ms, one hashed SubPlan |
| WB9 | BR9 (AC16) | `inventory/fg/sheet/sheet.service.ts:224-230`, `inventory/rm/sheet/sheet.service.ts:230-236`, `suppliers/sheet/sheet.service.ts:261-267`; `apps/api/src/queues/sheet-failure-cleanup.processor.ts` | `resolved_at < cutoff` (open rows never match); per-table lock with renewal; job name → owner function; unknown name throws | `sheet.service.prune.test.ts` (fg, rm, suppliers) → "AC16: …"; `sheet-failure-cleanup/processor.test.ts` (9 tests) | PASS | Supplier prune covers both `is_fragrance` values |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-24-data-retention-be-security.md` | 0 (finding 2 fixed `c6a979c7e`; finding 1 rejected with evidence) | PASS |
| fe | `docs/reviews/2026-11-24-data-retention-fe-security.md` | 0 (findings 1 and 2 fixed `930a88625`, `9099d2e84`) | PASS |

`check:security` on the merge-base range: PASS (61 changed files, 2 security scopes), O7 baseline.

CODE review (another model family): `codex:gpt-6-luna` (high). Tracks: fe r1 APPROVED, be r3 APPROVED. Branch: r3
APPROVED at `3d7dae33a` (`docs/reviews/2026-11-24-data-retention-code-branch-r3.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | Environment | The Vite dev proxy for `/api` does not forward requests: `POST :3001/api/auth/login` returns 404 from TanStack Start (406 in the browser). No file of this branch touches `vite.config.ts` or web dependencies [Likely pre-existing] | FE | fixed — T24 `357e3577c`: nitro `devProxy` for `/api/**`. Retest on the restarted dev server with an empty `VITE_API_URL`: `POST :3001/api/auth/login` 422 JSON (was 404 HTML), login 200 + `REFRESH-TOKEN` cookie (path `/api/auth`, HttpOnly), refresh 200 through :3001, `/api/app/activity-logs` 401 JSON without a token and 200 with one; browser login and BB13 flow through the proxy |
| Q2 | low | `bun audit` | 11 advisories (6 high, 5 moderate) in `brace-expansion`, `minimatch`, `csv-parse`; `bun.lock` equals `origin/main` | ARC | fixed — T25 `3ae81324c`: `csv-parse` 7.0.3 (813 CSV caller tests pass), `brace-expansion` overrides; `bun run check:audit` 0 (1 ignored: GHSA-g3hv-75wg-m249, dev-only via `archunit`, recorded in `backend-dev-flow/references/dependencies.md`, user decision Q-T25-1, upstream ArchUnitTS #122); `bun audit --production` 0 |
| Q3 | low | BB13 | The shared `ConfirmDialog` shows "Batal" and "Bersihkan" with no gap between them (`components/ui/dialog/dialog.confirm.tsx`, not changed here) | FE | fixed — T26 `03770510d`, `9fba381aa`: `sm:gap-0` removed from every `DialogFooter` (23 files). Retest: ConfirmDialog "Batal" ↔ "Bersihkan" gap 8 px at viewport 1111 px (`t26-confirm-gap.png`) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (agent claude-opus-5-5), 2026-11-24. Black box sign-off (solo mode): Mikael Aditya N, 2026-11-24 (end stop).
