# Exchange Rate Timeout Flake Backend Security Review

Scope: apps/api BI exchange rate fetch in `exchange-rate.worker.ts` and its worker test
Skill: backend-security-review
Findings: No open findings. The change adds no route, input, permission, query, or stored data.
Remediation: None needed.
Re-review: API typecheck passed and the worker test file passed 3 of 3 runs after RED. Checked the signal scope, the unchanged URL source, and the size cap. Final scan: security-quality: PASS (4 changed files, 1 security scope(s)). Branch-finish scan at 2fb87b2d0 (after the fold and review records, no source change): security-quality: PASS (19 changed files, 1 security scope(s)).
Status: PASS

`fetchBiRates` creates one `AbortSignal.timeout(timeoutMs)` for the batch and passes it to each `fetchOneRate`.
The deadline stays 15 s (S23, C04). All four requests abort in one event, so no request outlives a rejected batch.
The signal also covers the body read, as before. The request URLs still come from the fixed currency list (no SSRF change).
The response size cap (`BI_MAX_RESPONSE_BYTES`), the parser, and the logging are unchanged.
