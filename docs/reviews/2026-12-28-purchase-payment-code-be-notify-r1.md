# CODE review — purchase-payment track be-notify — round 1

- Reviewed commit: `3389e0a69d` (track branch `feature/purchase-payment-be-notify`, diff `207bbd2262..3389e0a69d`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree)
- Author: claude:sonnet (Orca dispatch ctx_042119fa20d2)
- Verdict: APPROVED, 0 findings

## Reviewer reply

Verdict: APPROVED  
Summary: No high or medium findings. The notification scope, snapshot mapping, and tests match the be-notify tasks and the relevant module requirements.

Findings:
- None.

Coverage:
- Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/conventions/testing-policy.md`, the payment module docs, and the full plan. Checked T24–T26, the be-notify Ownership row, and the track ledger requirements.
- Read the full saved diff, all three changed source and test files, and the security evidence file.
- Checked the backend rule catalog and the backend code review, security review, and auth checklists. Checked AC17’s Given/Then against the API test; AB2 and AB4 against the mark-read tests; BR15 and BR21 against the scope and snapshot mapping.
- **Idempotency:** not found — this track changes notification reads and mark-read only; no payment, document, or stock POST.
- **Race conditions:** not found — mark-read retains its conditional `updateMany` guard; no new check-then-act path.
- **N+1:** not found — the reminder fields join the existing single Prisma `findMany`; no per-row query.
- **A01 Access control / API1 / API5 / API7:** not found — checked the shared scope filter for list, count, and mark-read; it preserves account and category scope and hides reminders without `purchase:payment:read`. The tests cover denied mark-read, another account’s row, and category loss. No URL fetch was added.
- **A02 Misconfiguration / API8:** n/a — no route, CORS, body limit, security header, or public surface changed.
- **A03 Supply chain:** n/a — no dependency change.
- **A04 Cryptography:** n/a — no secret, credential, or cryptographic flow changed.
- **A05 Injection:** not found — checked the diff for SQL, dynamic ordering, user text in logs, and HTML injection; none was added.
- **A06 Insecure design / API6:** not found — checked the reminder’s read-only snapshot and the payment-read/category requirements; no new sensitive business flow was introduced.
- **A07 Authentication / API2:** n/a — authentication and credential handling are unchanged; no route was added.
- **A08 Data integrity:** not found — no mutation handler or history table changed. Mark-read retains the existing atomic guard.
- **A09 Logging and alerting:** n/a — no logging or alerting behavior changed.
- **A10 Exceptional conditions:** not found — no new error path was introduced; mark-read continues to return not found for out-of-scope rows.
- **API3 Object properties:** not found — checked the selected reminder fields and DTO mapping; the response contains only the reminder snapshot fields required by the contract.
- **API4 Resource consumption:** not found — pagination and query bounds are unchanged; reminder data is joined in the existing list query.
- **API9 Inventory:** n/a — no route or integration surface changed.
- **API10 Third-party APIs:** n/a — no third-party call changed.

Limitations: I did not run tests or gates, as requested. I relied on the worker’s recorded verification evidence for those results.

## Dispositions

No findings. Candidate lessons: none.
