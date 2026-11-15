# DESIGN review: team position guard and work queue

Branch: `docs/team-position-guard`. Stage: DESIGN (workflow-docs review: agent docs, skills, scripts, CI).
Author: Claude Code (claude-opus-5-5). Reviewer: Codex CLI `gpt-6.1-sol`, effort `high`, `codex exec -s read-only`.
Reviewer choice: the user, 2026-11-15.

| Round | Reviewed commit | Scope | Verdict | Findings (high/medium/low) |
|---|---|---|---|---|
| 1 | `44bebe407` (rebased as `88ef3c3e8`) | Full diff, 3 slices | REVISE | 1 / 17 / 6 |
| 2 | `473951872` | Delta, 3 slices | REVISE | 2 / 5 / 5 |
| 3 | `f8925ce8d` | Delta, 2 slices | REVISE | 2 / 6 / 1 |
| 4 | `968113af9` | Delta | REVISE | 1 / 1 / 2 |
| 5 | `79e45b18b` | Delta | REVISE | 0 / 1 / 1 |
| 6 | `aa45f9c65` | Delta | **APPROVED** | 0 / 0 / 1 |

Rejected findings:
- R3 high (a PR can edit the `positions` job): accepted residual by user decision (trusted team,
  no server-side guards). Documented in `docs/team.md` → Residual limit.
- R4 high (activity API field names): the live API on this repo returns `activity_type` and
  `actor`; the parser was correct.

Automated security reviews (outside the codex loop) drove: policy from the base revision, PR
author and pusher logins instead of commit emails, a `positions` job that runs the checker from
the base checkout, attribution through merged track PRs into the integration branch, evil-merge
detection with `git merge-tree`, and the `docs/team.md` guard in both modes. Two findings are
accepted residuals (push to another author's track branch; signed-commit replay), documented in
`docs/team.md` → Residual limit.

Open low finding (not fixed, so the approval stays bound to `aa45f9c65`):
- R6 (low): `scripts/check-positions.ts:339` — the `githubGet` Link-header conversion has no
  direct test; the pagination tests inject `get`.

Candidate lessons: none new.
