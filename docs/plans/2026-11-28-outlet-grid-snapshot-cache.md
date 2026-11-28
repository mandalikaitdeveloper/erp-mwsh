# Plan: outlet snapshot cache per revision (#518)

Date: 2026-11-28 · Branch: `hotfix/outlet-grid-snapshot-cache` (flow §2.0.2 urgent change, from `main`) · Tier: Fast · Job: refactor

Urgent: the user wants the outlet grid CPU fix in production before the next `staging` release (user, 2026-11-28).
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
| T3 | be | BE | self-review | `docs/reviews/2026-11-28-outlet-grid-snapshot-cache-be-security.md` | `backend-security-review` | Fast security check on the diff (memory bound, shared mutable state, stale data, error caching); `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS; `backend-verify`; flow §2.0.2 item 4 checks print 0; hand-off: PR into `main`, then the back-merge PR into `staging` the same day | T2 |

## Execution Context

- Plan approved: user, 2026-11-28 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:claude-opus-5-5 (this session; user, 2026-11-28)
- Code reviewer: none (Fast refactor, flow §2.0)
- Review cap: –
- Finish: push + PR into `main` (user: "langsung masukan main", 2026-11-28), then the back-merge PR from `main` into `staging` (flow §2.0.2 item 7); the user merges both
- Team mode: solo (`bun run team:whoami` reads `origin/main`: solo)
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| move to main | – | claude:claude-opus-5-5 | `bd1e3215d` (staging) → `origin/main` `d0e15518c` | `git rebase --onto origin/main bd1e3215d`; `git branch -m hotfix/outlet-grid-snapshot-cache` (flow §2.0.2 item 5) | 0 | The user changed the target to `main` during T2. Only the two plan commits moved. Item 4 checks: same commits 0, same patches 0. The outlet code is identical on `main` and `staging` (`git diff origin/main origin/staging -- apps/api/src/lib/outlet-json-storage.ts apps/api/src/modules/application/outlet …` empty), so the T2 before run stays valid |
| T2 before | T2 | claude:claude-opus-5-5 | `1537178a7` (staging base, outlet code = main) | `bench:large -- --size 5000000 --cases outlet-grid --levels 1,10,25 --no-explain --out /tmp/outlet-grid-cache/before` (VPS-profile instance, Redis 6380 index 7) | 0 | Grid p50/p95: c=1 56.7/62.8 ms, c=10 551.5/663.4 ms, c=25 1,333.6/1,534.6 ms; 0% errors; integrity 0 `not ok` |
| T1 | T1 | claude:claude-opus-5-5 | `998b078fb` → T1 commit | `bun run --cwd apps/api test src/test/outlet/ src/test/forecast/`; `bun run --cwd apps/api typecheck`; `check:conventions` | 0 | RED: export missing (file fails to load). GREEN: 1,920 pass; typecheck 0 errors; conventions 0 error. L009 mutation: with the cache lookup disabled, 2 of the 6 new tests fail (same-object, LRU); restored, 10 pass. A forced cast (`as OutletUploadRowDTO[]`) was replaced by an in-place `Object.freeze`. Worktree databases recreated on the `main` schema after the move |
| T2 after | T2 | claude:claude-opus-5-5 | `ce3ffdc83` | same command, `--out /tmp/outlet-grid-cache/after` | 0 | Grid p50/p95: c=1 38.3/41.0 ms, c=10 359.5/402.5 ms, c=25 863.5/1,172.3 ms; 0% errors; integrity 0 `not ok` (upload content mismatches 0). Against the before run: p95 −35% (c=1), −39% (c=10), −24% (c=25) |
| T3 security | T3 | claude:claude-opus-5-5 | `ce3ffdc83` → evidence commits | Fast security check; `check:security` | 0 | No finding; PASS (4 files, 1 security scope). Evidence `docs/reviews/2026-11-28-outlet-grid-snapshot-cache-be-security.md` |
| verify | T3 | claude:claude-opus-5-5 | `f13d7ae26` | `backend-verify.ts --skip web`; L065 arch without env; L257 web typecheck; flow §2.0.2 item 4; `check-protected-branch`, `check-commit-msg`, `check:plan-gate`, `lessons.ts check` | 0 | bun, prisma, migrate, conventions, arch, typecheck, shared 2,008, test 8,310 pass, parity, security PASS; arch without env 74 pass; web typecheck ok; same commits 0, same patches 0; branch ok; 6 subjects ok; plan-gate ok; lessons ok |
| self-review BE | T3 | claude:claude-opus-5-5 | `f13d7ae26` | plan mini checklist | 0 | T1–T3 done; tests prove the cache rules (L009 mutation); benchmark before/after recorded; urgent path checks 0 |

## Record

Verify (final code `ce3ffdc83`; later commits add only the evidence and this record):

```
Backend verification:
- bun ✅  prisma ✅  migrate ✅
- conventions ✅ (0 error, 0 warn)  arch ✅  typecheck ✅
- shared ✅ (2,008 pass)  test ✅ (8,310 pass, 0 fail)  parity ✅
- web ⏭️ in the gate (no contract change); L257 `turbo run typecheck --filter=@erp/web` ✅
- security ✅ security-quality: PASS (4 changed files, 1 security scope(s))
- L065 arch without env files ✅ 74 pass
- flow §2.0.2 item 4: same commits 0, same patches 0
```

Benchmark (VPS-profile instance, 5M fixture, `--cases outlet-grid`, same data before and after):

| Concurrency | p50 before → after (ms) | p95 before → after (ms) |
| --- | --- | --- |
| 1 | 56.7 → 38.3 | 62.8 → 41.0 |
| 10 | 551.5 → 359.5 | 663.4 → 402.5 |
| 25 | 1,333.6 → 863.5 | 1,534.6 → 1,172.3 |

The rest of the cost is `buildGrid` (11.5 ms), the response self-validation (10.2 ms), and a 2.7 MB response (all outlet × date columns); they change the contract or the UI (Non-goals).

QA report: n/a — Fast refactor, no endpoint, screen, or form change

Lessons: none — no incident; the move to `main` followed flow §2.0.2 item 5 (lessons.ts check ✅)
