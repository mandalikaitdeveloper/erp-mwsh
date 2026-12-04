# L391 — A passing smoke probe does not prove a code executor

Date: 2026-12-01 · Area: process · Source: execution · Status: active
Keywords: probe, executor, worker, codex, terra, orca, failed, smoke

## Symptom

`codex:gpt-6.1-terra` passed the O3 smoke probe on Orca. Its first real task, T13 of `feature/live-stock`, failed twice with no change and no test run. The first launch stopped after a cut-off combined skill read; the guided retry stopped the same way.

## Cause

The probe checks only file writes, commits, and service access. It does not check that a model reads long specs and then works through a multi-file task.

The root cause came from the Codex session log of `feature/item-stock-opening-import` on 2026-12-02. The task was T18. The dispatch was `ctx_be957adac578`. The transcript is `/tmp/item-stock-s7d/terra-t18-transcript.json`. Terra ended its turn after the read phase. It read the primer and the skills (19 tool outputs). Then it used the exit that the Orca worker preamble offers: `worker_done --outcome failed` ("cannot finish in this session"). The turn took 50 s and 14 tool calls. It used 1,098 output tokens and 187 reasoning tokens. The context was 53k of 475k and the quota was 76%. So neither limit stopped it. The model did not run out of room. It took the `failed` exit, which the preamble describes as "could not finish". The same cut-off happened on T13 of `feature/live-stock`. A launch that already carried a commit and partial changes (T16) did not end this way.

## Rule

After a new executor model passes the probe, check its first real task; replace it after two empty failures.

## Guard

`.agents/skills/orchestrator/references/transports.md` §4: the row of codex gpt-6.1-terra says "probe pass, task fail" (L391).

Follow-up, none yet: the spec shape below is not in `.agents/skills/orchestrator/references/transports.md`. A skill edit needs its own `docs` branch and a reviewer of another model family (flow §2.0).

The spec that worked with terra (user decision, 2026-12-02) has four parts.

1. Name each skill with a `$skill` mention, so Codex loads it.
2. Tell the worker to call no `worker_done` before its commit exists.
3. Tell it to use `ask`, and not `--outcome failed`, when it is blocked.
4. Keep the spec short, with file paths only and no quoted checklist.

The orchestrator sends one "lanjutkan" after a `failed` with no blocker. A second failure returns the track to claude:sonnet.

## Evidence

Plan ledger of `docs/plans/2026-12-01-item-stock-live.md`: T13 launches `ctx_824c0a85521b` and `ctx_0339e43612e0`, both `failed` with a clean worktree.

Plan ledger of `docs/plans/2026-12-02-item-stock-opening-import.md`: T18 on terra (`ctx_be957adac578`) `failed` with no change, root cause above; the same task passed on claude:sonnet (`ctx_3be107b50332`). With the short spec above, terra finished T19, T20, T21, T22, and T32. T19 is `ctx_0e44c450f9b8` and T20 is `ctx_2c45cf14bcfc`. T20 needed one continuation (`ctx_be8b7a6706ef`) for missing Verification cases. The Codex session log (`~/.codex/sessions/2026/12/02/`) holds the token counts.

2026-12-04 S7c1 fe track: terra stopped after the read phase on T16, T18, and the T21 fix. It also stopped on batch A, batch C1, and the r2 low batch. One "lanjutkan" with numbered small steps finished each. The r2 low batch hit the Codex weekly limit at the end. (Plan ledger of `docs/plans/2026-12-04-item-stock-s7c1.md`: rows T16, T18, T21 fix, fix CODE fe r1, fix CODE fe r2 lows.)

S7c2 fe track. On 2026-12-04, terra used the short `$skill` spec. It stopped empty at the start of T17, T18, T19, T20, and the T22 fix. One "lanjutkan" finished each. In the first fix batch after CODE review r1, it stopped twice with partial work. The fe fix work then moved to claude:sonnet. The fe CODE reviewer moved to codex, a family other than the new author. Source: the ledger rows build T17–T22 and fix fe r1 of `docs/plans/2026-12-04-item-stock-s7c2.md`.

Effort test. On 2026-12-04, the same short spec ran on terra with effort high. The task fixed two review findings in three files on a throwaway branch. Terra asked nothing, made 20 tool calls, and committed with a failing test first. Its reasoning output stayed near 170 tokens, as at effort medium. One run of a smaller task is not proof. Try effort high first before a switch to claude:sonnet.
