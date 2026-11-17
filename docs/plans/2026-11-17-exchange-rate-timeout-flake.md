# Plan: Exchange rate timeout flake and lessons fold

Date: 2026-11-17 · Branch: `bugfix/exchange-rate-timeout-flake` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: master exchange rate (`apps/api/src/modules/application/master/exchange-rate/`), lessons (`docs/lessons/`)

## Brief

- Goal: remove the flaky failure of `worker.test.ts:81`, and fold the 19 active lessons into their owner files.
- Expected result: `fetchBiRates` rejects only after every BI request has aborted; `lessons.ts check` passes with no fold warning.
- Non-goals: other BI fetch behavior (rate parsing, response cap, retry); new lessons; skill rewrites outside the fold lines.
- Scope decision (user, 2026-11-17): the fold and the guards of L174, L175, and L177 go on this `bugfix/` branch.
  This deviates from `lessons-learned` → Close-out ("Do not fold on a feature or bugfix branch"). The Codex CODE review covers the code and the skill lines together.

## Design

- Symptom: `master/exchange-rate/worker.test.ts:81` "aborts a BI request that does not answer within the timeout" failed once: `expect(signals.every(aborted)).toBe(true)`, received false, 52 ms, load average 6–7 (`docs/plans/2026-11-17-forecast-method-scope.md` ledger, final verify).
- Expected result: when `fetchBiRates` rejects on a timeout, every BI request is aborted (the test itself; S23, C04 in the `BI_FETCH_TIMEOUT_MS` comment).
- H1 refuted: a 150 ms busy loop after the call makes all four timers due together; Bun fires all four callbacks before the microtasks (3/3 runs `true,true,true,true`).
- H2 proven: a 3 ms pause in the fake `fetch` between two signal creations gives `true,false,false,false` and the same failure (3/3 runs, about 52 ms).
- Root cause: `fetchOneRate` creates its own `AbortSignal.timeout(timeoutMs)` per currency (`exchange-rate.worker.ts:88`). When the OS pauses the process between two creations, the timers fall due in different event loop turns. `Promise.all` rejects on the first abort while the others still run.
- Fix: `fetchBiRates` creates one `AbortSignal.timeout(timeoutMs)` for the batch and passes it to each `fetchOneRate`. The deadline stays 15 s; all requests abort in one event.
- Test: the existing test adds the 3 ms pause in its fake `fetch`, so the race is deterministic (RED before the fix).

## Fold table

Step 5 of `lessons-learned` → Fold. Every lesson has the decision Fold. Each new line ends with its id.

| Lesson | Decision | Owner file → section | New or changed line |
|---|---|---|---|
| L159 | Fold | `.agents/skills/feature-plan/SKILL.md` → Task rules | Never put a pipe character in a task cell; write rg alternatives with -e flags (L159). |
| L160 | Fold | `.agents/skills/frontend-testing/references/patterns.md` → Shared setup | Write Vitest hook bodies in braces; a function that beforeEach returns runs as its teardown (L160). |
| L161 | Fold | `.agents/skills/frontend-design/references/ux-writing.md` → Principles | When you port UI text from an old commit, check every string against DS-W first (L161). |
| L162 | Fold | `.agents/skills/frontend-route/SKILL.md` → List state lives in the URL | Before you claim a derived key covers a new field, read the key function and extend its test (L162). |
| L163 | Fold | `.agents/skills/frontend-route/SKILL.md` → List state lives in the URL | Toggle a URL list inside the navigate search updater (`prev`), never from the rendered search value (L163). |
| L164 | Fold | `docs/ai-development-flow.md` → §7 Reviews and evidence | A diff-only gate never fails old code; run a full-repo scan before an audit relies on it (L164). |
| L165 | Fold | `.agents/skills/frontend-api-client/SKILL.md` → 4. Query factory | Never set retry in a shared queryOptions factory; the screen that needs a rule passes it (L165). |
| L166 | Fold | `.agents/skills/orchestrator/references/worker-spec.md` → Template constraints; `.agents/skills/orchestrator/SKILL.md` → Rules | Spec: Do not launch any reviewer; the orchestrator runs every review (L166). Rules: Before you accept a report, grep its `worker-read` transcript for `codex exec`, `git checkout`, and piped gates (L166). |
| L167 | Fold | `.agents/skills/feature-plan/SKILL.md` → Ownership rules | Before a plan hooks a side effect onto a write, grep that write repo-wide; list every call site (L167). |
| L168 | Fold | `.agents/skills/backend-security-review/SKILL.md` → 8. Fraud and integrity | When a rule relies on a revocation, serialise every path that creates those rows under one lock (L168). |
| L169 | Fold | `.agents/skills/backend-security-review/SKILL.md` → 9. Identity, outbound calls | Pin the connection to the address the SSRF check resolved; never let fetch resolve the host again (L169). |
| L170 | Fold | `.agents/skills/feature-discovery/SKILL.md` → step 6 | Line exists and cites L170; only the index row and the file change. |
| L171 | Fold | `.agents/skills/backend-testing/SKILL.md` → Environment and isolation | Line exists and cites L171; only the index row and the file change. |
| L172 | Fold | `.agents/skills/orchestrator/references/transports.md` → `cli` transport | Line exists and cites L172; only the index row and the file change. |
| L173 | Fold | `.agents/skills/branch-finish/SKILL.md` → 5. Push and PR | Run git push as its own command, after this branch's go-ahead; an earlier approval does not carry over (L173). |
| L174 | Fold | `.agents/skills/feature-plan/SKILL.md` → Ownership rules (after the L055 line) | Before a plan changes a read value, grep tests outside the module that assert it; give each an owner row (L174). |
| L175 | Fold | `.agents/skills/orchestrator/references/transports.md` → 3. `orca` transport | Pass the real path to `--worktree`, such as `/private/tmp/...`; a `/tmp` path gives `selector_not_found` (L175). |
| L176 | Fold | `.agents/skills/backend-endpoint/SKILL.md` → 3. Change from the inside out | When a rule zeroes a stored value for a row type, zero every response field read from that row (L176). |
| L177 | Fold | `.agents/skills/orchestrator/references/transports.md` → 3. `orca` transport | Pass the Claude CLI alias, such as `sonnet`, to `--model`; a roster label such as `sonnet-5.5` fails (L177). |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | jobs | `apps/api/src/modules/application/master/exchange-rate/exchange-rate.worker.ts`, `apps/api/src/test/master/exchange-rate/worker.test.ts` | `backend-testing`, `backend-jobs` | `bun run --cwd apps/api test src/test/master/exchange-rate` (fails first: `true,false,false,false`) | – |
| T2 | docs | ARC | docs | the owner files in the fold table, `docs/lessons/README.md`, `docs/lessons/L159`–`L177` entry files | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exits 0 with no fold warning; `bun test ./.agents/skills/lessons-learned/scripts/lessons.test.ts` | – |
| T3 | be | BE | hand-off | `docs/reviews/2026-11-17-exchange-rate-timeout-flake-be-security.md` | none (hand-off) | security review, Codex CODE review, `branch-finish` | T1, T2 |

## Execution Context

- Plan approved: user, 2026-11-17 (Plan stop, flow §5; fold table approved in the same answer)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5.5 through Orca (`--agent claude --model sonnet`, L177), in the main checkout; the orchestrator session does not edit while it runs
- Code reviewer: codex:gpt-6-luna effort high
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=michael@mandalikaperfume.co.id; BE=michael@mandalikaperfume.co.id; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro H1 | – | claude:opus-5.5 | 15f8f5ef3 (scratch worktree) | probe: 150 ms busy loop after `fetchBiRates(50)` | 0 | 3/3 `true,true,true,true`; H1 refuted |
| repro H2 | – | claude:opus-5.5 | 15f8f5ef3 (scratch worktree) | probe: 3 ms pause in the fake `fetch` | 1 | 3/3 `true,false,false,false`, about 52 ms; same assertion fails |
| T1, T2 | T1, T2 | claude:sonnet-5.5 (ctx_1d7ff1bb1d78) | 406c639b1 → 4b4bfb4bc | `test src/test/master/exchange-rate` (RED, then 3/3); `typecheck:heap`; check:security; `lessons.ts check`; `lessons.test.ts` | 1 → 0 | RED: `signals.every(aborted)` false at line 86; fix `3dd47b3af`; evidence `8c78b9ebb`, `738545206` (PASS, 4 files, 1 scope); fold `4b4bfb4bc` (19 lessons, 12 owner files). Transcript checked (L166): no reviewer, no checkout, no piped test |
| orchestrator check (fold) | T2 | claude:opus-5.5 | 4b4bfb4bc | diff read | – | 2 placement defects: L166 bullet split a bullet from its continuation (`worker-spec.md`); L176 was a numbered step after Route (`backend-endpoint`). Fix dispatch. No lesson: one-step placement slips |
| fold fix | T2 | claude:sonnet-5.5 (ctx_2da8c4582cfc) | 4b4bfb4bc → 0ccc02a8d | `lessons.ts check` | 0 | both lines moved; check ok, 0 active |
| orchestrator rerun | T1, T2 | claude:opus-5.5 | 0ccc02a8d | `bun run --cwd apps/api test src/test/master/exchange-rate` ×3; `typecheck:heap`; `lessons.ts check`; `lessons.test.ts` | 0 | 27 pass ×3; typecheck 0; lessons ok (0 active, 175 folded, 2 retired); 29 pass. Scratch worktree removed |
| review CODE r1 | – | codex:gpt-6-luna high | 4a470c2b3 | `codex exec -s read-only` | 0 | REVISE: F1 medium (L166 owner line dropped "any reviewer launch") accepted; `docs/reviews/2026-11-17-exchange-rate-timeout-flake-code-branch-r1.md`. No lesson: Fold step 4 already holds the rule |
| fix r1 | T2 | claude:sonnet-5.5 (ctx_313af9ca37fd) | ab50cc865 → 9fd8ceb43 | `lessons.ts check` | 0 | one line in `orchestrator/SKILL.md`; check ok |
| review CODE r2 | – | codex:gpt-6-luna high | 9fd8ceb43 | delta round | 0 | APPROVED; `docs/reviews/2026-11-17-exchange-rate-timeout-flake-code-branch-r2.md` |

## Record

Bug: `master/exchange-rate/worker.test.ts` "aborts a BI request that does not answer within the timeout" failed under load: `signals.every(aborted)` was false (52 ms).
Root cause: `fetchOneRate` created one `AbortSignal.timeout` per currency (`exchange-rate.worker.ts:88` before the fix). A pause of 1 ms or more between two creations puts the timers in different event loop turns, so `Promise.all` rejected while three requests still ran — evidence: probe H2 3/3 `true,false,false,false`; H1 refuted.
Fix: `fetchBiRates` creates one deadline signal for the batch and passes it to every request (`3dd47b3af`).
Test: the existing test now pauses 3 ms in its fake `fetch` — failed before (line 86, received false), passes after (3/3 by the worker, 3/3 by the orchestrator).
Verification: affected tests `src/test/master/exchange-rate` 27 pass ×3; API typecheck 0; `lessons.ts check` ok; `lessons.test.ts` 29 pass; check:security `security-quality: PASS (4 changed files, 1 security scope(s))` at `738545206`. The full gate follows in `branch-finish` §2.
Security: none — checked: signal scope, the fixed URL source (no SSRF change), the response size cap, parser, and logging (`docs/reviews/2026-11-17-exchange-rate-timeout-flake-be-security.md`).
Review: `docs/reviews/2026-11-17-exchange-rate-timeout-flake-code-branch-r1.md` (REVISE, F1 fixed in `9fd8ceb43`) and `-r2.md` (APPROVED at `9fd8ceb43`).
Related risks: when one request fails fast (HTTP error), the others still run until the shared deadline; the batch has already rejected, and the deadline bounds them.
Fold: 19 lessons folded (L159–L177) into 12 owner files by the approved fold table; user decision to fold on this `bugfix/` branch.

QA report: n/a — no endpoint, screen, or form change; a backend timing fix and skill lines

Lessons: none — the incidents were one-step slips (two fold placements, one wrong script name); the fold closes L174, L175, L177
| final verify (branch-finish §2) | – | claude:opus-5.5 | 2fb87b2d0 | `backend-verify --skip web` | 0 | bun, prisma, migrate, conventions, arch, typecheck, shared, test 5732 pass 0 fail, parity 0 error, security PASS (19 files, 1 scope). web skipped: no contract or apps/web change. The flaky test passed in the full suite under load average 4 |
