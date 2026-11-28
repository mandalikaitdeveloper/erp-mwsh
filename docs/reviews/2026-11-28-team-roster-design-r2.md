# Team roster design review, round 2

Commit: 77b3224a2 · Claude Code · Sonnet · high

Checking is done. I compared the diff with `docs/team.md`, `check-positions.ts`, `sop-gate.yml`, flow §2.0.1 and §7, `plan-mini.md`, and `.agents/prompt-review.md`. Here is the verdict.

**Verdict: APPROVED** at `77b3224a2`. No high or medium finding is open. Three low findings remain.

**Round 1 checks**
- **F1 (activation gap): fixed [Certain].** Plan lines 49–51 state both activation points. CI reads the PR base SHA (`sop-gate.yml:126`), so PRs to `staging` use the new roster after merge. `team:whoami` reads `origin/main`, so local sessions wait for the release PR. The plan also says Kujangga starts after the release.
- **F2 (plan fields): fixed [Certain].** The plan now has `Modules`, `Brief`, the reviewer line, `QA report:`, `Lessons:`, and ledger rows. `Code reviewer` uses the `agent:model effort` format. `team-queue.ts:124` reads `QA report:`, and `n/a` does not break it.
- **F3 (FE holder in plan): partly fixed [Certain].** Plan line 49 records the solo assignment. The ambiguity stays open as L3 below.
- **F4 (email evidence): partly fixed [Certain].** The ledger names the command, `git shortlog -sne --all`, but gives a summary instead of the output. I cannot run `git`, so I could not check the emails against history.

**Low findings (non-blocking)**
- **L1: ledger table is malformed.** Evidence: `docs/plans/2026-11-28-team-roster.md:41` is a blank line between the `|---|` separator and the first row. GFM ends the table there, so the rows render as raw text. The ledger also has no row for review round 1. Flow §7 asks for one row per review round.
  - Fix: remove the blank line and add rows for r1 (REVISE at `a79f53347`) and r2. A ledger-only edit keeps this approval valid (`prompt-review.md` rule 4).
- **L2: the plan and the permanent docs disagree.** Evidence: flow §2.0.1 item 6 says a `docs/team.md` change "takes effect after its release PR". `team.md:183` says "rows count only after they reach main". Plan lines 49–51 say CI uses the roster right after the merge to `staging`. The code supports the plan, but the permanent docs do not mention the split.
  - Fix: add one clause to flow §2.0.1 item 6 saying CI reads the PR base and `whoami` reads `main`. You may also accept the gap, because the plan records it.
- **L3: the FE holder rule is still unclear.**
  - `team.md:40` says "The repo owner holds every position until other members join." Kujangga has now joined as FE, so the sentence is stale.
  - Plan line 49 says "records Mikael as the executor", but line 30 says the main executor is Codex.
  - Position boundary item 1 has no rule for a plan that records `FE=Kujangga` and is run from Mikael's session. Mikael also holds FE by email.
  - Fix: reword both lines and add one sentence to item 1 saying the plan may record any listed holder of that position.

**Disposition**
- Round 1 is closed.
- An edit outside the ledger (L2, L3) invalidates this approval and needs round 3.
- You can apply L1 alone without a new round.

**Coverage:** the full diff, `docs/team.md` (full), the plan, `plan-mini.md`, the `check-positions.ts` and `sop-gate.yml` base-revision logic, `team-queue.ts` ledger and QA parsing, flow §2.0.1, §7 and §2.0, and `prompt-review.md`. The added sentences are within the STE length limits.

**Limitations**
- I used read-only tools only, with no `git` or `bun`.
- I did not verify the Kujangga emails, the `kujangga` login on GitHub, or the contents of `staging` and `origin/main`.
- I did not read `reply-r2.txt`, to keep this review independent.
- I did not check whether CI currently runs. A billing block would make the plan's CI statement true on paper only.

## Author dispositions

- L1 resolved in the ledger.
- L2 accepted as a documentation limitation. The plan records both activation points.
- L3 deferred. The verified position mapping grants FE to both holders. General task assignment policy requires separate scope.
