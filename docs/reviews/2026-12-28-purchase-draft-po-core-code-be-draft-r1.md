# CODE review r1 — purchase-draft-po-core, track be-draft

- Reviewed commit: `2778162d56` (diff `1cec274f52..2778162d56 -- apps packages`, tasks T19-T22)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; slices: pu1-bedraft-c1-s1 pu1-bedraft-c1-s2; each in a detached review worktree; `git status --short` empty after each run
- Author: claude:sonnet (Orca worker)
- Verdict: APPROVED (0 findings)

## Reply — pu1-bedraft-c1-s1

Verdict: APPROVED  
Summary: No high or medium findings remain in the draft create, replace, generate, Priority, or history-write logic reviewed for this slice. The create and replace paths keep writes and history in their transactions, and the inspected queries avoid per-row database access.

Findings:
- None.

Coverage: Read `AGENTS.md`, `docs/product-context.md`, the draft PO README, `api.md`, `ui.md`, `data.md`, and `flow.md`; checked plan tasks T19–T22 and the be-draft ownership/ledger context; read the security evidence and backend rule index, auth checklist, and testing policy. Reviewed the draft create, idempotent create, replace, and financials history-write code in `po.service.ts`, plus the visible diff for related Priority and generated-history writes. Considered replay, stale concurrent replace, and one-versus-many line query scenarios.

Limitations: I did not run tests or gates, as instructed. This review covers slice 1; routes, controller, schemas, and the remaining changed files are outside this slice.

## Reply — pu1-bedraft-c1-s2

Verdict: APPROVED  
Summary: No high or medium findings are open. The strict create and replace routes retain permission checks, and the reviewed tests cover the required save, history, and Priority behaviors.

Findings:
- None.

Coverage: Read AGENTS.md, product context, the draft PO module README, api.md, ui.md, T19–T22 plan rows and track ledger, security evidence, backend rule and auth review guidance, and testing policy. Reviewed the complete saved diff in 300-line chunks. Checked the controller, route, schema re-export, service changes, Recommendation and candidate integrations, and the changed test cases against the applicable AC and AB rows. Considered idempotency replay, the held-lock replace race, and batched snapshot reads for N+1 risk.

Limitations: Did not run tests or gates, as instructed.
