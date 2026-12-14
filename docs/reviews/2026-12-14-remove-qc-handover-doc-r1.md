# DESIGN+PLAN review round 1: remove the QC handover (Codex gpt-6-luna medium)

Verdict: REVISE (3 findings, no high). Raw output: `/tmp/remove-handover/out-doc-r1.md`. Confirmed: the enum parity claim (D1), `resolvePairedFgs` as the only live helper, and the need for the role migration (D2).

- **F1 (medium) and F3 (low): the frozen PO compat schemas are in no task.** Accepted as a plan gap, resolved by decision: the three files hold one comment line each inside frozen snapshots of old contracts. They stay untouched and join the AC7 allowlist (N2).
- **F2 (medium): BR8 has no acceptance criterion.** Accepted: BR8 is a deploy prerequisite of the owner, outside the ACs. The plan says so; the QA report records a `Rollout note` row and the PR text repeats it.

## Round 2 (fix check)

Verdict: APPROVED, no findings. Raw output: `/tmp/remove-handover/out-doc-r2.md`. The compat test compares two frozen copies with each other after it removes comment lines; it never reads the live schema.
