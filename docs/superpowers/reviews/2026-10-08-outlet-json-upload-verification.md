# Outlet Sales/BARDAT JSON upload — backend verification report

## Follow-up review fixes (2026-10-08)

User authorized both BE review fixes. Codex owns the exclusive test slot for
PostgreSQL `localhost:5432/flamboyan_test` and Redis DB `2`; no other runner is
launched by this session against that pair. Runner: `bun test --serial
src/test/lib/atomic-json-file.test.ts src/test/outlet/upload/` from `apps/api`.
The preload validates test isolation and resets/reseeds test data after exit.

RED: sandbox localhost connections were refused; the same command for the two
affected test files rerun outside the sandbox produced 23 passes and the two
expected failures (identical-upload master bypass and dead recovery owner).
Initial GREEN: 25 tests passed in those two files.

Fixes: identical output already present at preview time still revalidates master;
receipt-loss recovery remains available when the revision changed to output hash.
Recovery guards use the same PID/token mutex and dead-owner recovery as the main
lock. Lock metadata is fully flushed before exclusive atomic hard-link publication,
avoiding empty lock files if a process crashes during initialization. Live owners
and unreadable/legacy metadata still fail closed. Recovery regression tests cover
dead/live owners and competing recoveries. No FE or shared-contract changes.

Final evidence on the corrected source:
- `bun test --serial src/test/lib/atomic-json-file.test.ts src/test/outlet/upload/`:
  53 pass, 0 fail across 5 files, exit 0; cleanup completed and test slot released.
- API `bun run gate`: conventions 0 error/warn, 21 architecture tests passed,
  `tsc --noEmit` passed, exit 0.
- Root `bun run check:security`: PASS, 50 changed files / 2 security scopes.
- Manual source review: exclusive publication cannot overwrite a live owner;
  recovery checks ownership again after acquiring its guard; token-scoped release
  and fail-closed handling remain intact. No new authorization or exposure finding.

Previous FE/full-branch evidence above is retained for unchanged scopes; no FE
runner was repeated. K6: skipped — not requested.

Scope: apps/api + packages/shared (backend/shared track). Frontend (apps/web)
is owned by the frontend track and is not verified here.
Base: `main` @ `af793349`. Branch: `feature/outlet-json-upload`.
Status: backend tasks 0–4 implemented and verified; Task 7 BE docs/security and
Task 8 BE gates complete. FE (Tasks 5–6) and the whole-branch/FE review remain
with the frontend track.

## Commits

| Commit | Scope |
| ------ | ----- |
| `611724ab` | `feat(outlet): define JSON upload contracts` (shared schema, enum, permissions) |
| `a8bec1f2` | `feat(outlet): validate JSON rows and preview sessions` |
| `2486f619` | `feat(outlet): persist validated monthly JSON uploads` (atomic file, lease, execute) |
| `6aed08ed` | `feat(outlet): expose JSON upload endpoints` (routes, boundary, parity allowlist) |

## Environment

- Isolated test target: PostgreSQL `localhost:5432/flamboyan_test`, Redis DB `2`.
- Filesystem: per-run `mkdtemp` under `os.tmpdir()`; no user/VPS data touched.
- Bun 1.3.14 (matches `packageManager`).

## Evidence

| Command | Result |
| ------- | ------ |
| `bun run check:bun` | exit 0 |
| Root `bun run check:parity --strict` | 0 error, 0 warn |
| Root `bun run check:workflow` | 0 error |
| Root `bun run check:security` | 0 finding; BE evidence present (this branch) |
| Shared `bun run gate` | 533 pass, 0 fail; conventions + tsc clean |
| API `bun run gate` | conventions 0 error/warn; arch 21 pass; `tsc --noEmit` exit 0 |
| API focused `NODE_ENV=test bun test --serial src/test/lib/atomic-json-file.test.ts src/test/outlet/upload/ src/test/outlet/outlet.routes.test.ts` | 54 pass, 0 fail (6 files) |
| API `bun run postman:validate` | JSON valid |
| `git diff --check` | clean |

Task 0 affected baseline before changes: `outlet.{schema,service,routes}.test.ts`
28 pass / 0 fail (no regression after wiring).

## Coverage highlights

- Structural validation: malformed/non-array/empty root, 10 MiB file and 50.000 row
  limits, string/null/boolean/negative quantity with 1-based source `row_number`,
  impossible dates, year bounds, legacy-field stripping, duplicate merge, aggregate
  `Infinity` rejection, missing/soft-deleted master codes, period detection from
  valid dates independent of other fields, mixed-period rejection.
- Preview sessions: owner/kind bound, TTL <= 1800s, missing/foreign owner/wrong kind
  → 404, paginated invalid via `GetPagination`, no valid rows returned.
- Storage: absent/existing hash, first write/replacement, failure-before-rename
  preserves old bytes, path-escape rejection, reader consistency, mutex live-owner
  block, token-mismatch release, dead-PID-only orphan reclaim, stale-temp cleanup.
- Execute: active file write + receipt, replay without rewrite, whole-month
  replacement, stale-preview 409, cross-kind independence, ownership/kind 404,
  receipt-loss recovery via committed-hash comparison, held lease/session 409.
- Routes: 401 all six endpoints, 403 non-system, system bypass, kind-scoped key,
  400 boundary cases, 413 file/body/row, 422 body/param/query, 404 ownership/kind,
  409 stale, filename traversal display-only, existing master `/outlet` routes green.

## Known limits / open items

- Durability beyond ordinary write failure (power loss) is not claimed.
- Single-VPS shared-disk deployment only; multi-host local filesystem unsupported.
- Task 7 FE UIT/Postman/FE security evidence, Task 5–6 FE implementation, and the
  whole-branch review for the frontend diff remain with the frontend track.
- `scripts/parity/allowlist.ts` gained two reviewed entries for the FE upload routes
  (`(application)/outlet/sales`, `(application)/outlet/bardat`) that reuse the shared
  BE `outlet/upload` module.
