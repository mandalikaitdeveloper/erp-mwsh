# Workflow DESIGN review r2 — committed security scan

Reviewed commit: 3a8d5add
Reviewer: Claude Code 2.1.311, Claude Opus, high; read-only tool allowlist.
Verdict: REVISE

## Dispositions

The full reviewer reply follows. Findings F1–F5 were addressed by edde6810 and 4ccb5a14. F6 was addressed by updating backend security review, backend verify, branch finish, AGENTS.md, testing README, and backend code review guidance. F7 was addressed by regenerating the later review diff from the stated base and aligning the L157 keyword.

Verdict: REVISE

Summary: All five r1 findings are fixed in the three skills and in L157. The new `frontend-security-review` step adds `git fetch` and `git merge-base`. A headless Claude FE worker cannot run them, and `worker-spec.md` says workers never run `check:security`. Six smaller gaps remain: an ambiguous rerun step, an out-of-date note, a shell variable that does not carry between tool calls, a missing bug report outside bug-fix jobs, backend skills that do not follow the new rule, and a stale target diff.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/frontend-security-review/SKILL.md:199-203
  evidence: `worker-spec.md:59-63` makes the FE worker run `frontend-security-review` and commit the evidence. That skill now says to fetch `origin/main` and calculate the merge base before `check:security`. `transports.md:117-126` (`CLAUDE_WORKER_TOOLS`) allows `git status/ls-files/diff/log/show/add/commit/rev-parse/symbolic-ref/worktree list`, but not `git fetch` or `git merge-base`. A headless Claude worker is therefore denied the new commands. `worker-spec.md:102` also says "Workers never run … `bun run check:security`", and the orchestrator runs it at O7. The skill text now conflicts with the worker contract and with the worker allowlist.
  fix: Scope the scan paragraph. Add "Under the `orchestrator`, a worker writes and commits the evidence only; the orchestrator runs the scan at O7 and records its line." Another option is to add `"Bash(git fetch origin main)"` and `"Bash(git merge-base *)"` to `CLAUDE_WORKER_TOOLS` and to change `worker-spec.md:102`. Choose one option and state it in both files.

- id: F2
  severity: low
  rule: -
  path: .agents/skills/frontend-security-review/SKILL.md:202
  evidence: "Put the last output line in `Re-review:` and the bug report." This skill also runs in feature jobs (Standard and Full) and in the Fast security check (flow §2.1), and none of them has a bug report. In `bug-fix` §7 the bug report is "written now" only at step 2 (`bug-fix/SKILL.md:113`), after the security step that writes to it (`:108`). So the destination does not exist yet when the skill needs it.
  fix: Change it to "… in `Re-review:` and, in a `bug-fix` job, in the bug report `Security:` line". In `bug-fix` §7 step 1, write "Keep the output for the `Security:` line of the bug report (§8)".

- id: F3
  severity: low
  rule: -
  path: .agents/skills/bug-fix/SKILL.md:108-109; .agents/skills/frontend-verify/SKILL.md:64; .agents/skills/frontend-security-review/SKILL.md:202-203
  evidence: "Record the final output … Commit the evidence update and rerun the scan." The rerun output is never recorded, so the word "final" points to itself. The text also does not say what to do when the rerun fails or prints a different line. That gives the loop no defined exit.
  fix: Add "The rerun only confirms the result. If it prints the same PASS line, stop. If it fails, fix the cause, commit, and repeat from the scan. Do not edit `Re-review:` again for an identical line."

- id: F4
  severity: low
  rule: -
  path: .agents/skills/frontend-verify/SKILL.md:62-63
  evidence: Line 62 sets `SECURITY_BASE=$(git merge-base origin/main HEAD)` and line 63 uses it later. Lines 27-28 of the same file say "Shell state does not persist between tool calls". If an agent runs each line as its own call, it passes `--base ""`. `check-security-quality.ts:306` keeps `""` because `??` does not replace it, and `git diff "" HEAD` then fails with "Unable to resolve Git diff". The failure is safe, but the step is broken. A command that starts with a variable assignment also does not match `Bash(git:*)` or `Bash(bun:*)` (L090 pattern).
  fix: Use the one-line form from `bug-fix`: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`. Then delete the `SECURITY_BASE` line.

- id: F5
  severity: low
  rule: -
  path: .agents/skills/frontend-verify/SKILL.md:101
  evidence: The note "**Step 7.** `check:security` diffs against `main` (or `GITHUB_BASE_SHA`)" conflicts with step 7, which now passes the merge base of `origin/main` and `HEAD`.
  fix: Change it to "Step 7 diffs the merge base of `origin/main` and `HEAD` against `HEAD`. Without `--base`, the script uses `GITHUB_BASE_SHA`, then local `main`."

- id: F6
  severity: low
  rule: -
  path: .agents/skills/backend-security-review/SKILL.md:29-33; .agents/skills/backend-verify/scripts/backend-verify.ts:207; .agents/skills/branch-finish/SKILL.md:45
  evidence: L157 states a general rule: "scan the branch range". `bug-fix` §7 applies it to both tracks. The backend skills still run plain `bun run check:security`, which diffs against local `main` (`check-security-quality.ts:306`). So r1 F3, the stale local `main`, is still open for backend and branch-finish scans. The text now differs between the two tracks.
  fix: Use the merge-base form in `backend-security-review` §0 and `branch-finish` §1, or say why they keep `main`. Add both to the L157 Guard list. A follow-up issue is acceptable if the scope stays frontend-only.

- id: F7
  severity: low
  rule: -
  path: /tmp/rm-supplier-row-error/design-b43d3686.diff:9-61
  evidence: The target diff cites L154 and edits the README row of L154. At the reviewed commit, the README has L154 = "Validate rewritten transaction boundaries…" (`docs/lessons/README.md:183`) and the security rule = L157 (`:186`), and the three skills cite L157. The diff file does not match commit 3a8d5add. Also, `L157-scan-committed-security-diff.md:4` has the keyword `main`, but the README row has `origin/main`.
  fix: Regenerate the diff from base to 3a8d5add for the record. In the L157 file, change the keyword `main` to `origin/main` so it matches the index.

r1 check: F1 is fixed (L157 Cause, line 13). F2 is fixed (three skills). F3 is fixed for the frontend and `bug-fix` paths only (see F6). F4 is fixed, except for the gaps in F2 and F3. F5 is fixed (L157 Rule, line 17).

Coverage: The target diff (all four hunks). r1 record. `AGENTS.md` (in context). `docs/ai-development-flow.md` §2 table, §2.1, §2.3 start, §7. `docs/conventions/discovery.md` lines 1-60. `bug-fix/SKILL.md` lines 1-150. `frontend-verify/SKILL.md` lines 1-150. `frontend-security-review/SKILL.md` lines 150-206. `docs/lessons/L157-*.md` (all of it) and README rows L154-L157. `scripts/check-security-quality.ts` lines 200-331. `.claude/settings.json`. `orchestrator/references/transports.md` lines 100-160. `orchestrator/references/worker-spec.md` lines 40-105. `backend-security-review/SKILL.md` lines 24-38. Grep of all `check:security`, `git fetch`, and `merge-base` uses in `.agents/skills`. Presence of the review files named as L157 Evidence.

Limitations: I used no shell or git, as instructed. So I could not confirm the diff base `b43d3686` or that the worktree equals 3a8d5add; I treated the clean worktree as 3a8d5add. I did not check that `bun run X -- --flag` forwards the flags. The parser uses `indexOf`, so it works whether or not `--` is passed through. I did not read the Codex worker permissions beyond the probe rows in `transports.md`. I read only part of `discovery.md` (lines 1-60) and part of the flow file.
