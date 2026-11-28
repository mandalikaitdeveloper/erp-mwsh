# Plan: outlet snapshot cache per revision (#518)

Date: 2026-11-28 · Branch: `refactor/outlet-grid-snapshot-cache` (flow §2.0, from `staging`) · Tier: Fast · Job: refactor
Modules: `-` (shared helper `apps/api/src/lib/outlet-json-storage.ts`; callers: outlet grid, outlet safety stock, forecast outlet safety stock)

## Brief

- Goal: every outlet grid request parses, validates, and checks the whole period file again; on a 50,000-row file that is about 22 ms of API CPU per request (#518).
- Expected result: a repeated read of the same file content reuses the validated snapshot; same responses, same errors, less CPU.
- Non-goals: the 2.7 MB grid response (all outlet × date columns), `buildGrid` (11.5 ms), and the response self-validation (10.2 ms). They change the contract or the UI: a separate Standard change if the user wants it.

## Design

Probe on a 50,000-row SALES file (`/tmp/outlet-grid-probe/probe.ts`, 2026-11-28): `parseSnapshot` 22.3 ms (`JSON.parse` 3.1 ms; the rest is Zod validation, the duplicate check, and the SHA-256), `buildGrid` 11.5 ms, `ResponseOutletViewSchema.parse` 10.2 ms; SHA-256 of the bytes 1.6 ms; 4.2 MB heap per parsed snapshot.

`parseSnapshot` (`apps/api/src/lib/outlet-json-storage.ts:39-52`) first hashes the bytes. The key is `<YYYY-MM>:<sha256>`: the period, because the period check is part of the validation, and the content hash, so a changed file never hits an old entry. A hit returns the cached snapshot; a miss runs the current parse and stores the result. Invalid content is never cached, so it throws on every read as today. The cache is a module-level map with LRU order and at most 8 entries (about 34 MB at the 50,000-row cap; 8 = SALES and BARDAT × the safety-stock window of up to 3 months, plus spare). The cached rows array and each row are frozen, so no caller can change a shared snapshot. The file is still read on every request (`readBoundedFile`), so the 64 MiB bound and the not-found path stay as they are. All three callers get the cache, because they share this function.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | lib | `apps/api/src/lib/outlet-json-storage.ts`, `apps/api/src/test/outlet/view/view.snapshot.test.ts` | `backend-testing` | `bun run --cwd apps/api test src/test/outlet/` fails first: the same bytes return the same snapshot object; other bytes, or the same bytes for another period, parse again; invalid bytes throw on every call and are not cached; the ninth distinct entry evicts the least recently used one; the cached rows and each row are frozen. Then the outlet view, safety stock, and forecast outlet tests stay green, and `bun run --cwd apps/api typecheck` | – |
| T2 | be | BE | benchmark | – (numbers in `## Record`; raw output in `/tmp/outlet-grid-cache/`) | `backend-database` | `bun run --cwd apps/api bench:large -- --size 5000000 --cases outlet-grid --levels 1,10,25 --no-explain --out /tmp/outlet-grid-cache/<before or after>` on the VPS-profile instance, before T1 and after T1, same fixture; grid p95 at c=10 and c=25 recorded; integrity checks `ok` | T1 |
| T3 | be | BE | self-review | `docs/reviews/2026-11-28-outlet-grid-snapshot-cache-be-security.md` | `backend-security-review` | Fast security check on the diff (memory bound, shared mutable state, stale data, error caching); `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` PASS; `backend-verify`; hand-off: PR into `staging` | T2 |

## Execution Context

- Plan approved: user, 2026-11-28 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:claude-opus-5-5 (this session; user, 2026-11-28)
- Code reviewer: none (Fast refactor, flow §2.0)
- Review cap: –
- Finish: push + PR into `staging` (user, 2026-11-28); the user merges
- Team mode: solo (`bun run team:whoami` reads `origin/main`: solo)
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug only: the `bug-fix` report goes here at the end. Fast: the verify output goes here.

QA report: n/a — Fast refactor, no endpoint, screen, or form change

Lessons: PENDING
