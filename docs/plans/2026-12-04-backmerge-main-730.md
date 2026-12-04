# Plan: back-merge PR #730 (main) into staging

Date: 2026-12-04 · Branch: `chore/backmerge-main-730` (flow §2.0.1 item 3) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: bring PR #730 (skill guidance fixes and skills compaction, merged into `main` at
  `b8ad4bde6`) into `staging`, so the next release PR does not undo staging rules or #730.
- Expected result: one merge commit of `origin/main` on `staging`. Every rule ID of
  `origin/staging` and `origin/main` stays. Each rule has one owner file.
- Non-goals: new rules and a new fold of lessons. Changes stay in `.agents/`, `AGENTS.md`, the
  flow, `docs/lessons/`, `docs/testing/agent-transport-probes.md`, and the scripts that T2 names.
- Scope change (user, 2026-12-04, after the review cap): T2 fixes the findings that the review
  rejected as out of scope. Each script change maps to one review finding.

## Design

`git merge origin/main` on `origin/staging` gives 21 conflicts (19 skill files, the flow,
`docs/lessons/README.md`), 88 clean edits, and 5 new owner files (`gate-protocol.md`,
`worktree-env.md`, `plan-checks.md`, `table-report-core.md`, `cross-track-common.md`).
Resolution rule per hunk (user, 2026-12-04: "Main + port staging"):
0. The `main` (#730) structure and text win in every hunk.
1. Staging-only rules are kept: branch model §2.0.1/§2.0.2, `base-branch.ts` bases, `git fetch origin main staging`, staging lessons (L357, L378, L392, DS-O05 side panel, L148, export caps).
2. The #730 fixes win where staging still has the stale text (audit §A IDs).
3. The #730 compaction applies: the inline text becomes a pointer to the owner file. Port every staging-only rule into that owner file first (example: the PR base scan into `gate-protocol.md`).
4. Check the 88 clean edits and the 5 new owner files for stale `origin/main` bases and lost staging text.
5. Lessons: `lessons-learned` → Merge two branches; L387–L390 from `main` keep their numbers unless staging uses them.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | skills, flow | the 21 conflict files, the 5 owner files, the 88 clean edits | `lessons-learned` (Merge two branches) | Before the merge commit: `bun .agents/skills/lessons-learned/scripts/lessons.ts merge-check`. After it: `python3 -I /tmp/skills-compaction/ids.py e3df6878699190aa8fad6c32f5f2d1eaa71d2e24` and `python3 -I /tmp/skills-compaction/ids.py b8ad4bde6892a4cf70d2b6fff4c892eb5bf6938b`, the two parents of the merge commit 79792d83d (exit 0, lost=0, before>0); `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; `bun run check:workflow`; `bun test ./.agents/skills/github-tracking/scripts/gh.test.ts`; `bun scripts/check-protected-branch.ts --branch chore/backmerge-main-730 --base staging`; `git grep -n 'merge-base origin/main' -- .agents AGENTS.md docs/ai-development-flow.md` exits 1 with no match (pass); any other exit code fails | – |
| T2 | docs | ARC | skills, scripts | the files of the out-of-scope findings of r1–r3, and the fixes of r7 and later rounds: `.agents/skills/`, `AGENTS.md`, `docs/ai-development-flow.md`, `docs/lessons/`, `docs/plans/2026-12-04-backmerge-main-730.md` (task rows only), and the scripts below; `scripts/base-branch.ts`, `scripts/__tests__/base-branch.test.ts`, `.agents/skills/backend-verify/scripts/backend-verify.ts`, `.agents/skills/backend-verify/scripts/backend-verify.test.ts`, `.agents/skills/frontend-verify/scripts/verify-greps.ts`, `.agents/skills/frontend-verify/scripts/verify-greps.test.ts`, `.agents/skills/github-tracking/scripts/gh.ts`, `.agents/skills/github-tracking/scripts/gh.test.ts` | `lessons-learned` | both `ids.py` commands of T1 (exit 0, lost=0, before>0); `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; `bun run check:workflow`; `bun run test:scripts`; `bun test ./.agents/skills/backend-verify/scripts/ ./.agents/skills/frontend-verify/scripts/ ./.agents/skills/github-tracking/scripts/`; the T1 `check-protected-branch` and `git grep` checks | T1 |
| T3 | docs | QA | review | `docs/reviews/2026-12-04-backmerge-main-730-design-<slice>-r<n>.md` | `.agents/prompt-review.md` (DESIGN) | reviewer verdict APPROVED on the final commit; hand-off: PR into `staging` | T2 |

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5); resolution "Main + port staging"
- Scope change: user, 2026-12-04, after the review cap. T2 fixes the out-of-scope findings on this branch.
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6.2-sol high (DESIGN review)
- Review cap: 5 for the first loop. The user lifted the cap on 2026-12-04: the loop runs until APPROVED
- Finish: push + PR into `staging` (user, 2026-12-04)
- Team mode: team
- Positions: SA=n/a; ARC=mikaeladityan.99@gmail.com; BE=n/a; FE=n/a; QA=mikaeladityan.99@gmail.com

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| merge | T1 | claude:opus-5.5 | e3df68786 → 79792d83d | `git merge origin/main`; 21 conflicts resolved per Design 0–5; ports: gate-protocol PR base, worktree-env L344, plan-checks L148, actions-and-messages L375, worker-spec L323/L341, probes doc rows; main L390 → L433 | 0 | `ids.py origin/staging` lost=0; `ids.py origin/main` lost=0; lesson-id meaning check: no main-side mismatch |
| check | T1 | claude:opus-5.5 | 79792d83d | `lessons.ts merge-check`; `lessons.ts check`; `check:workflow`; `gh.test.ts`; `check-protected-branch --base staging` | 0 | merge-check: L115/L135 known false positive (reworded rows in plan-checks.md); check ok (44 active, fold warning pre-existing); workflow 0 error; gh 16 pass; protected exit 0 |
| self-review ARC | T1 | claude:opus-5.5 | 79792d83d | grep of removed staging lines (staging, base-branch, urgent, §2.0.1/2) and added main lines (origin/main, trunk) | 0 | every removed staging rule has an owner; no added main-only branch text |
| review-DESIGN | r1 | codex:gpt-6.2-sol high | 30dcc634b → 419e664da | 5 slices a–e, read-only | REVISE 30dcc634b: 0 high, 27 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-a-r1.md`, `docs/reviews/2026-12-04-backmerge-main-730-design-b-r1.md`, `docs/reviews/2026-12-04-backmerge-main-730-design-c-r1.md`, `docs/reviews/2026-12-04-backmerge-main-730-design-d-r1.md`, `docs/reviews/2026-12-04-backmerge-main-730-design-e-r1.md`: 12 fixed, 43 out of scope; 0 open after the dispositions |
| review-DESIGN | r2 | codex:gpt-6.2-sol high | 419e664da → 295352082 | slices x, y on the delta | REVISE 419e664da: 0 high, 5 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-x-r2.md`, `docs/reviews/2026-12-04-backmerge-main-730-design-y-r2.md`: 7 fixed, 1 out of scope; 0 open after the dispositions |
| review-DESIGN | r3 | codex:gpt-6.2-sol high | 295352082 → b1ce389eb | slice z on the delta | REVISE 295352082: 0 high, 2 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-z-r3.md`: 1 fixed, 2 out of scope; 0 open after the dispositions |
| review-DESIGN | r4 | codex:gpt-6.2-sol high | b1ce389eb | slice z on the delta | APPROVED b1ce389eb, 0 open | `docs/reviews/2026-12-04-backmerge-main-730-design-z-r4.md` |
| verify | T1 | claude:opus-5.5 | b1ce389eb | `lessons.ts check`; `check:workflow`; `gh.test.ts`; `check-protected-branch --base staging`; `ids.py origin/staging`, `ids.py origin/main` | 0 | lessons ok (44 active; fold warning pre-existing); workflow 0 error (AGENTS.md 32764 bytes); gh 16 pass; protected 0; lost=0 for both refs |
| self-review QA | T3 | claude:opus-5.5 | b1ce389eb | review records r1–r4; dispositions checked against origin/staging and origin/main | 0 | APPROVED r4. 46 findings out of scope, with the reason per finding in the r1–r3 records: text unchanged from a parent, the L392 batch conflict that exists on staging, and the AGENTS.md budget |
| task | T2 | claude:opus-5.5 + forks | 05f0a9ce9 → 5b947d506 | fix the out-of-scope findings of r1–r3 (46) | 0 | commit 5b947d506; script tests written red first |
| review-DESIGN | r7 | codex:gpt-6.2-sol high | 5b947d506 → e633a725a | 5 slices p1–p5 on the delta 474a4470e..5b947d506 | REVISE 5b947d506: 0 high, 29 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-p1-r7.md` … `-p5-r7.md` ; dispositions in each record |
| verify | T2 | claude:opus-5.5 | e633a725a | `ids.py origin/staging`, `ids.py origin/main`; `lessons.ts check`; `check:workflow`; `bun run test:scripts`; `bun test ./.agents/skills/backend-verify/scripts/ ./.agents/skills/frontend-verify/scripts/ ./.agents/skills/github-tracking/scripts/`; `check-protected-branch --base staging`; `base-branch.ts --require` | 0 | lost=0, before 642 and 576; lessons ok; workflow 0 error (AGENTS.md 32765 bytes); test:scripts 335 pass; skill scripts 53 pass; protected 0; prints origin/staging |
| review-DESIGN | r8 | codex:gpt-6.2-sol high | 9c2969348 → b2db98a90 | 4 slices q1–q4 on the delta 5b947d506..9c2969348 | REVISE 9c2969348: 0 high, 16 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-q1-r8.md` … `docs/reviews/2026-12-04-backmerge-main-730-design-q4-r8.md`; dispositions in each record |
| verify | T2 | claude:opus-5.5 | b2db98a90 | the T2 Verification commands | 0 | ids.py exit 0, lost=0 (before 642 and 576); lessons ok; workflow 0 error; test:scripts 341 pass; skill scripts 54 pass; protected 0; `git grep` 0 hits; `base-branch.ts --fetch --require` prints `refs/remotes/origin/staging` |
| review-DESIGN | r9 | codex:gpt-6.2-sol high | f085ac01e → a54dba91e | 3 slices s1–s3 on the delta 9c2969348..f085ac01e | REVISE f085ac01e: 0 high, 7 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-s1-r9.md` … `docs/reviews/2026-12-04-backmerge-main-730-design-s3-r9.md`; dispositions in each record |
| verify | T2 | claude:opus-5.5 | a54dba91e | the T2 Verification commands | 0 | ids.py e3df68786 and b8ad4bde6: exit 0, lost=0 (before 642 and 576); lessons ok; workflow 0 error; test:scripts 345 pass; skill scripts 55 pass; protected 0; `git grep` exit 1 (no match, pass); `base-branch.ts --fetch --require` prints `refs/remotes/origin/staging` |
| review-DESIGN | r10 | codex:gpt-6.2-sol high | 0fa60ce7c → 3d1d7adbe | 3 slices t1–t3 on the delta f085ac01e..0fa60ce7c | REVISE 0fa60ce7c: 0 high, 4 medium open (t3 APPROVED) | `docs/reviews/2026-12-04-backmerge-main-730-design-t1-r10.md` … `docs/reviews/2026-12-04-backmerge-main-730-design-t3-r10.md`; dispositions in each record |
| verify | T2 | claude:opus-5.5 | 3d1d7adbe | the T2 Verification commands | 0 | ids.py e3df68786 and b8ad4bde6 (full SHAs in T1): exit 0, lost=0 (before 642 and 576); lessons ok; workflow 0 error; test:scripts 346 pass; skill scripts 55 pass; protected 0; `git grep` exit 1 (pass); `base-branch.ts --fetch --require` prints `refs/remotes/origin/staging` |
| review-DESIGN | r11 | codex:gpt-6.2-sol high | 52220aea5 → 92a3dcca6 | one slice u1 on the delta 0fa60ce7c..52220aea5 | REVISE 52220aea5: 0 high, 3 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-u1-r11.md` |
| verify | T2 | claude:opus-5.5 | 92a3dcca6 | the T2 Verification commands | 0 | ids.py both parents: exit 0, lost=0, before 642 (e3df68786) and 576 (b8ad4bde6); lessons ok; workflow 0 error; test:scripts 346 pass; skill scripts 55 pass; `check-protected-branch --base staging` exit 0; `git grep` exit 1 (pass) |
| review-DESIGN | r12 | codex:gpt-6.2-sol high | ac583f5f7 → 532aca6b3 | one slice v1 on the delta 52220aea5..ac583f5f7 | REVISE ac583f5f7: 0 high, 2 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-v1-r12.md` |
| review-DESIGN | r13 | codex:gpt-6.2-sol high | 31569bef8 → 2ace4b9c2 | one slice w1 on the delta ac583f5f7..31569bef8 | REVISE 31569bef8: 0 high, 2 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-w1-r13.md` |
| review-DESIGN | r14 | codex:gpt-6.2-sol high | 6e9247f25 → 2cebcefca | one slice x1 on the delta 31569bef8..6e9247f25 | REVISE 6e9247f25: 0 high, 2 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-x1-r14.md` |
| review-DESIGN | r15 | codex:gpt-6.2-sol high | c2b54ffe5 → 7cda4e506 | one slice y1 on the delta 6e9247f25..c2b54ffe5 | REVISE c2b54ffe5: 0 high, 1 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-y1-r15.md` |
| review-DESIGN | r16 | codex:gpt-6.2-sol high | cc2e64cac → d9351ef87 | one slice z1 on the delta c2b54ffe5..cc2e64cac | REVISE cc2e64cac: 0 high, 1 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-z1-r16.md` |
| review-DESIGN | r17 | codex:gpt-6.2-sol high | 1110c9050 → db51713e6 | one slice a1 on the delta cc2e64cac..1110c9050 | APPROVED 1110c9050: 0 high, 0 medium open; 2 low fixed | `docs/reviews/2026-12-04-backmerge-main-730-design-a1-r17.md` |
| review-DESIGN | r18 | codex:gpt-6.2-sol high | e89d1e79a | one slice b1 on the delta 1110c9050..e89d1e79a | APPROVED e89d1e79a: 0 high, 0 medium open | `docs/reviews/2026-12-04-backmerge-main-730-design-b1-r18.md` |
| verify | T2 | claude:opus-5.5 | 6db4e4b15 | the T2 Verification commands; `check:positions`; `check-commit-msg`; `check:plan-gate`; `check:golden`; `check-parity --strict`; `check:bun`; `check:security` | 0 | ids.py both parents exit 0, lost=0 (before 642, 576); lessons ok (Fold due: 45 active lessons); workflow 0 error (AGENTS.md 32765 bytes); test:scripts 346 pass; skill script tests 96 pass; protected 0; `git grep` exit 1 (pass); positions 0 error; commit-msg 72 ok; plan-gate ok; golden ok; parity 0 error; Bun 1.4.5 pin ok; security-quality PASS (0 security scopes) |

## Record

Verify: the last `verify | T2` ledger row holds the commands and the results.

QA report: n/a — docs-only back-merge; the DESIGN review record replaces it.

Lessons: L434 (below). r1 fixed 12 accepted findings: staging rules that the merge did not port, and document structure.
The r3 fix removed a `text[]` sentence that the r2 fix added past the lesson text.
L421 already sets `bun run check:workflow` before the push when AGENTS.md changed on both branches; it caught the budget overflow.
main L390 is staging L433.
L434: rounds 7 and 8 found that the base scripts used a short ref after a plain fetch (guard: `base-branch.ts --fetch --require` and its tests).
