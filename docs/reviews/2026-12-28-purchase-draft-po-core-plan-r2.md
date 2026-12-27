# PLAN review r2 — purchase-draft-po-core

- Reviewed commit: 0ec1fd112f (delta d43aa15aa1..0ec1fd112f)
- Reviewer: Codex CLI 0.179.0, gpt-6-luna, effort high, cli read-only, CODEX_HOME=~/.codex
- Date: 2026-12-28

```text
Verdict: REVISE  
Summary: The two accepted findings from round 1 are fixed. The updated sequence diagram still sends conflict and completed-replay paths into the bulk loop, contradicting the documented behavior.

Fix check:
- S2-F1: fixed — `docs/modules/purchase/draft-po-management/flow.md:92-120` claims the key before draft effects and checks the hash on P2002; T28 specifies the concurrent different-body race.
- S3-F1: fixed — `docs/plans/2026-12-28-purchase-draft-po-core.md:147` adds the approve-only permission case.

Findings:
- id: R2-F1
  severity: medium
  rule: S11
  path: docs/modules/purchase/draft-po-management/flow.md:103
  evidence: The loop at lines 104–107 is outside the P2002 alternatives. The diagram therefore continues into the loop after either `IDEMPOTENCY_CONFLICT` or returning a stored response, despite those paths being described as terminal.
  fix: Show the loop only for a new claim or a same-hash null response. Mark conflict and stored-response branches as terminal before the loop.

Coverage: Read the prior review and full delta. Inspected changed-file context for the bulk claim lifecycle, T28, and T48.  
Limitations: No commands that write to the repository were run. No tests or gates were run.
```

Disposition R2-F1: Accepted. flow.md:94-107: the `loop` block follows the outer `alt` with no terminal marker, so the diagram reads as if the 409 and the stored-result branches also run the loop. The prose below the diagram is correct; only the diagram changes.

## Result

REVISE: one accepted medium finding (R2-F1, diagram only). Round 3 reviews the delta.
