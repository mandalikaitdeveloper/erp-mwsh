# L658 — Codex CLI in an Orca chat uses the Orca Codex account

Date: 2026-12-23 · Area: tooling · Source: user · Status: active
Keywords: codex, codex_home, account, quota, usage-limit, orca, cli, reviewer

## Symptom

The user chose the `cli` Codex reviewer because its account differs from the Orca account. Every slice of DESIGN r2 on
`feature/recommendation-approval-v3` ended with "You've hit your usage limit". The four Orca Codex reviewers then hit
the same limit with the same reset time. The user: "catat itu ternyata dari tadi tidak menggunakan promax".

## Cause

The orchestrator ran in an Orca chat. Orca exports `CODEX_HOME` to one of its managed Codex accounts
(`~/Library/Application Support/orca/codex-accounts/<id>/home`, a plus plan). A `codex exec` started from that session
inherits it and never reads `~/.codex`, the terminal account on the promax plan. So DESIGN r1, the r2 attempt, and the
Orca reviewers all used the plus account. The probe checked the sandbox only, not the account.

## Rule

Before a cli Codex review from an Orca session, set CODEX_HOME to the account the user chose, and print it.

## Guard

None yet. Follow-up on a `docs/` branch with a cross-model review:
- Add `CODEX_HOME=<account home>` to the Codex reviewer row of `.agents/skills/orchestrator/references/transports.md` §2.
- Add a `codex login status` line to the roster check in `references/roster.md` §1.

## Evidence

`/tmp/recommendation-revision/review/design-r2-S1.log` to `design-r2-S4.log` (usage limit); escalations of
`ctx_ae1c5695250d`, `ctx_130405ec9cd9`, `ctx_7cbb663ced15`, `ctx_095c500d9724` (reset 2026-12-23T21:15Z). The probe
with `CODEX_HOME=~/.codex` passed on 2026-12-24 (`/tmp/recommendation-revision/probe-codex-home.out`).
DESIGN r1 record: `docs/reviews/2026-12-24-recommendation-approval-design-r1.md`.
