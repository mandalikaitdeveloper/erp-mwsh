# Gate protocol (security review and code review, backend and frontend)

`backend-security-review`, `frontend-security-review`, `backend-code-review`, and
`frontend-code-review` share this protocol. Each skill keeps its own checklist and report format.

## Gate position

- Standard and Full (and Bug for the code review): the gate is **fixed**. Run it, record the
  findings, give each finding its disposition, and fix the accepted ones.
- The gate does not wait for the user. It stops only for a blocker of
  `docs/ai-development-flow.md` §5. Examples: a high finding the fix cannot close, a review cap
  reached with high or medium findings open, `BLOCKED`, or a reviewer failure twice.
- Team mode: the builder of each position reviews its own work first. A peer position runs the
  CODE review. The QA position runs the final review of the whole branch (`docs/team.md`).
- Fast tier, security review: the same checklist runs as the Fast security check (flow §2.1).
  It stops only for a high or medium finding.
- Fast tier, code review: there is no code review gate (flow §2.1). Use the skill only when the
  user asks.

## Code review: reviewer and modes

- The reviewer is the plan's `Code reviewer`, of another model family than the builder
  (`.agents/prompt-review.md`, flow §7). The loop runs until the first `APPROVED` verdict.
- A self-review never closes the gate. When you review code you wrote, say so, and be stricter.
- Modes:
  - **Pending change**: `git diff` and `git diff --staged`, or `git diff <base>...HEAD` for a branch.
  - **Files**: the files the user names, plus the module, route, and feature files they depend on.
  - **Snippet**: only the pasted code. Say which rules you could not check without context.
- A read-only cross-family reviewer runs no tool check and no security scan
  (`.agents/prompt-review.md` → reviewer prompt, item 6). The author runs them and puts the
  output in the review spec. The reviewer reads that evidence.

## Severity

- 🔴 **Critical**: a MUST or MUST NOT rule is violated, or a gate was skipped.
- 🟡 **Should fix**: a SHOULD rule without a reason comment, or a real maintenance risk.
- 🟢 **Nit**: style or naming that no rule covers.

## Report rules

- Cite the rule ID in every finding. Add the checker code when one fired (`D03 (conv:R003)`).
- Each finding has a location, a rule, a consequence, and a fix.
- Omit empty sections. With more than 10 findings in one section, list the first 10 and say "10+".
- No findings: say so in one line, and list what you checked and the gate status line.
- A verify report's `Lessons:` line names only lessons written during this gate run.
  `lessons-learned` → Close-out runs once per job.
- As a gate reviewer, give the verdict; the author applies the fixes. Outside a gate (the user
  asked for a review), end with "Saya terapkan perbaikannya?" and wait.

## Security evidence file and scan loop

Write the review record named in `feature-execute` §4 in every run shape. A change to production
source also needs the evidence file that `bun run check:security` reads
(`scripts/check-security-quality.ts`, `EVIDENCE_ROOT`):

| Side | Source path | Evidence file |
|---|---|---|
| Backend | `apps/api/src/` | `docs/reviews/<date>-<topic>-security.md` |
| Frontend | `apps/web/src/` | `docs/reviews/<date>-<topic>-fe-security.md` (one record per gate, flow §7) |

The file holds these labels:

```
Scope: <apps/api or apps/web paths>
Skill: <backend-security-review or frontend-security-review>
Findings: <none, or a list with file:line and rule IDs>
Remediation: <the fix per finding, or "none needed">
Re-review: <what was checked again after the fixes, with the scan output>
Status: PASS
```

1. Write `Status: PASS` only when no open finding remains. Each finding has a flow §7
   disposition: accepted and fixed, or rejected with evidence.
2. Commit the source and the evidence before the scan. The scan reads committed refs only (L158).
3. Inline work: fetch `origin/main` and calculate its merge base with `HEAD`.
4. Run `bun run check:security -- --base <merge-base> --head HEAD`.
5. Put the output in `Re-review:`. In a `bug-fix` job (bugfix or hotfix), also put it in the bug
   report's `Security:` line.
6. Commit the evidence update and run the scan again.
7. If the scan prints the same PASS line, stop. Do not edit the evidence for an identical PASS
   line. If it fails or differs, fix the cause, commit, and repeat from step 4.

Fast security check (flow §2.1): with no high or medium finding, continue without a stop.
Standard and Full: continue to the code review gate without a user stop.

Under the `orchestrator`:

- The worker commits the source and the evidence. O7 runs the scan and records its output in the
  ledger. If the output differs from `Re-review:`, the orchestrator sends a fix dispatch to the
  evidence owner. The owner updates and commits the file before the scan runs again.
- The security launch of a worker ends with `Outcome: checkpoint` and fixes nothing
  (`orchestrator` O6, `orchestrator/references/worker-spec.md`). This checkpoint is a hand-back to
  the orchestrator, not a user stop.
- The continuation launch applies the accepted fixes, runs the final track checks, and ends
  with `Outcome: succeeded`.
