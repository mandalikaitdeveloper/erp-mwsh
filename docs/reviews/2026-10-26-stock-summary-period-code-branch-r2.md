# CODE review r2 — stock summary period, whole branch (bugfix/stock-summary-period)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session. Scope: fix-only. Reviewed commits: fe fix `11b12184` (F1), docs fix `7a889bf7` (F2).

Verdict: REVISE
Summary: [Certain] The F1 fix renders retryable error states in both pages, with tests. F2 incomplete: the Postman summary request descriptions still omit the 400 errors.

Findings:
- id: F2 (low): `Summary RM Stock` and `Summary FG Stock` request descriptions omit 400 for a reversed or over-12-month range. The query parameter descriptions mention 400; the request descriptions were unchanged.

Dispositions check: F1 closed, F2 not closed.
Coverage: round 1 record and dispositions; the F1 diff in two parts; RM and FG README routing rows; the Postman RM and FG summary entries.
Limitations: no tests or rendered UI; no high or medium issue in the F1 fix diff.

## Dispositions

- F2 (remaining): accepted. The round 1 fix edited only the `period_month_to` query description. The orchestrator rewrote both request descriptions (months range, defaults, 12-month cap, 400 and 422 cases, permission key `inventory:{rm,fg}-stock:read`; the old text named `inventory:rm:read`, a wrong key).
