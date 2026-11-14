# Cross-Agent Review Prompt

Use this template to have an agent from a different model family (Codex CLI, Claude Code, or
AGY CLI; never OpenCode) review work that another agent produced. The goal is an independent
reviewer whose blind spots differ from the author's. It adds to the repository review skills and
gates; it never replaces them.

## When to use

| Stage | Author | Reviewer | Target |
|---|---|---|---|
| Design review | Agent A | Agent B, new session | Module docs at a commit, before the user approves them |
| Plan review | Agent A | Agent B, new session | Approved module docs + plan, before the execution mode is chosen |
| Code review | Builder agent | The other agent, new session | `git diff <base>..HEAD` after the security gate passes, before the branch is finished. This review is the code review gate (flow §7) |
| Workflow docs | Agent A | Agent B, new session | A `docs` job that touches skills, agent docs, the flow, `docs/team.md`, `POLICY.md`, `.claude/`, `.gemini/`, or `scripts/` (flow §2.0), or a `chore` job that touches `.claude/`, `.gemini/`, `scripts/`, or `.github/workflows/`: the diff `<base>..<head>`, scripts included; stage DESIGN, no module docs, no plan |

Rules:

0. "Different model family" is decided by the model, not the CLI. AGY and OpenCode can run
   Claude and GPT models (`orchestrator/references/roster.md` §4).
1. The builder never reviews its own code. If the coordinator later edits code, the other
   agent reviews those edits too.
2. The reviewer is read-only. Start it that way, not only by instruction. Use the reviewer rows
   of `orchestrator/references/transports.md` §2 literally; they also apply outside a pipeline:
   - Codex CLI: `codex exec -s read-only`.
   - Claude Code: only the `Read`, `Grep`, and `Glob` tools; no Bash, not even `git`
     (`git diff`, `git log`, and `git show` accept `--output=<file>` and can write files).
   - AGY CLI: `--mode plan --sandbox` (L070). Open the spec with a no-shell rule: file-view tools and absolute paths only (L068).
   - OpenCode: never a reviewer (its plan agent still wrote a file in the probe).
   At the CODE stage, and for a workflow-docs review, the author writes the diff to
   `/tmp/<topic>/review-<sha>.diff` and passes that path. The reviewer reads the file and does
   not run `git`.
3. Code review always uses a new session. Design and plan review may resume the same reviewer
   session across rounds.
4. Bind each review to a commit. A review covers only the commit it names. A later change to
   the module docs, the plan, or the code makes it invalid. A later commit that only adds
   review records, only adds rows to the plan's ledger table, or a merge from `main` that leaves
   the PR diff unchanged, keeps it valid
   (`POLICY.md` → Manual merge rule, item 3).
5. Stop after the review cap per stage: Full 5, Standard and hotfix 2 in total (flow §7). If findings remain, report them to the user instead of
   forcing agreement. One scope-limited round on the fix diff may close the loop
   (`orchestrator/references/review-loop.md` step 7).
6. Never run two agents that write in the same working tree. Run them in turns, or use
   separate `git worktree` checkouts.
7. The reviewer reports every finding it sees in one reply, not only the first or the most
   severe. Propose effort `high` for the DESIGN and PLAN reviewers (rule 9). In the 2026-10-20 flow trial, a
   PLAN reviewer at effort `medium` found one new medium finding per round for 6 rounds.
8. Build the prompt from the review lessons (`lessons-learned/references/review-lessons.md`).
   Use slices of at most 30 files. Tell the reviewer to read one file per command, 150 lines at
   a time. List deleted files apart. Name only records that exist. Fix a `BLOCKED` reply on the
   author side and run again. Bind each approval to its commit. After every round, write the
   lessons the round taught.
9. Before you launch a reviewer, ask the user for its CLI (provider), model, and effort.
   Propose a default for each one (rule 7 for effort). Use the user's choice and record it in
   the review file. Never launch on your own choice (L020).

## Prompt

Replace the bracketed values. Send it to the reviewing agent.

```text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any
command that writes to the repository.

Review stage: [DESIGN | PLAN | CODE]
Reviewed commit: [commit SHA]
Author or builder: [Claude Code | Codex CLI | OpenCode | AGY CLI]

Target:
- Module docs: [docs/modules/<module>/, or "-" for a Standard-tier change or a Bug]
- Plan: [path; "-" at the DESIGN stage, or for a Bug-tier fix with no plan]
- Bug report (Bug tier only): [the `bug-fix` §8 report: symptom, repro, root cause, the failing
  test, and the `Security:` section; "-" otherwise]
- Diff (CODE, or DESIGN for a workflow-docs review): [path of the saved
  `git diff [base SHA]..[commit SHA]` output, for example /tmp/<topic>/review-<sha>.diff]
- Round: [1–5]; earlier findings and their dispositions: [path or "-"]

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the module docs. At the PLAN and CODE stages, read the full plan too (the DESIGN stage
   has no plan; do not answer BLOCKED for that reason). A Bug-tier CODE review has no plan:
   read the bug report instead, and check that the failing test reproduces the symptom, the
   fix is at the root cause, and the `Security:` section covers the diff. Then read the relevant code. At the CODE
   stage, open every changed or new file, including tests.
3. Apply the rule catalogs for the layers that the change touches:
   - Backend (`apps/api`, `packages/shared`): `.agents/skills/backend-dev-flow/references/rules.md`
     and the files it points to.
   - Frontend (`apps/web`): `.agents/skills/frontend-dev-flow/references/rules.md` and the
     files it points to.
   - UI (`apps/web/src/**/*.tsx`, `styles.css`): `docs/DESIGN.md` (`DS-xxx`).
   - Tests: `docs/conventions/testing-policy.md`.
   Use the checklists of `backend-code-review`, `backend-security-review`, `backend-auth`,
   `frontend-code-review`, `frontend-security-review`, and `frontend-auth` for the layers
   touched. Check the `SOP decisions` table in the module README against the catalogs.
4. DESIGN and PLAN: check `## Codebase findings` (Full: the module README; Standard: the design
   note in the plan; format in `docs/conventions/discovery.md` §5). Each claim has `path:line` or
   a source. Flag a design that rebuilds a primitive the findings list as reusable, or that
   misses a caller the findings list as affected.
   DESIGN: look for unclear goals, requirements that can be read two ways, unclear scope
   limits, decisions that conflict between module doc files, missing statuses, acceptance
   criteria that cannot be tested, invented domain terms, and SOP decisions that are missing
   or wrong.
   DESIGN for a workflow-docs review (no module docs): look for contradictions between files,
   references to a section, skill, file, or field that does not exist, steps that need an input
   nothing produces, loops with no exit, and commands the agent permissions would block.
   PLAN: look for gaps against the module docs, missing ownership or two tracks owning one
   file, an unclear API contract between backend and
   frontend, steps that cannot be verified, wrong dependency order (the frontend before the
   backend contract), tasks without `REQUIRED SKILL` or `Verification`, edge cases and
   security risks that are not handled, and SOP violations.
   CODE: look for bugs, regressions, violations of the module docs, the plan, or the rules, security
   and authorization gaps (a route without `requirePerm`, a missing activity log on a mutation, IDOR),
   contract drift (a local frontend copy of an `@erp/shared` schema, a backend wire schema that
   is not re-exported from `@erp/shared`, broken enum parity), tests that
   only confirm the implementation, missing 401/403 tests, and changed files without tests.
   Always check the three integrity classes, with a scenario for each finding:
   - Idempotency (S11, T08, FS10): a stock, money, or document POST without `idempotency_key`,
     a replay that repeats the effect, a form without one key per dialog open.
   - Race conditions (D12–D14, T07): a check-then-act outside one transaction or one
     conditional write, a state change without a database constraint, no parallel test.
   - N+1 (D09, T09, FD06, FQ07): a query or an API call inside a loop or per row; a frontend
     service without the exact call assertion; a backend list without a recorded N+1 review.
   Then check every row of `.agents/skills/backend-dev-flow/references/rules/owasp.md`
   (OWASP Top 10:2025 and API Top 10:2023). In Coverage, copy its report block and fill every
   line: found (as findings), not found (what you checked), or n/a (why).
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario
   (input → result). Do not invent findings. Zero findings is a valid result.
   Report ALL findings in this reply. Do not stop at the first finding, and do not keep a
   finding for a later round. Each extra round costs a full review cycle.
6. Do not run tests or gates. The author runs the verification and supplies the evidence.

Reply in exactly this format:

Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: F1
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [files, requirements, and sections that you actually checked]
Limitations: [what you could not check, and why]

Answer APPROVED only when no high or medium finding is open.
Answer BLOCKED when evidence you need is not available.
```

## Author response contract

- Save the reviewer's full reply to
  `docs/reviews/YYYY-MM-DD-<topic>-<design|plan|code-<track>|code-branch>-r<round>.md`.
  Put the reviewed commit, the reviewer CLI, and the model at the top.
- Decide on each finding after you check it against the code: accept it (fix it) or
  reject it (give the evidence-based reason). Write each disposition under its finding in the
  same file.
- Fix behavior test-first (failing test, then the fix). Fix presentation with visual evidence
  (`frontend-testing`). Rerun the affected gates, then ask for the next round with the new
  commit.
- `REVISE`, `BLOCKED`, a failed run, or an empty reply never counts as approval.
- The CODE review is the code review gate; the reviewer applies the `backend-code-review` and
  `frontend-code-review` checklists (flow §7). It does not replace the security gates,
  `backend-verify`, `frontend-verify`, or CI.
