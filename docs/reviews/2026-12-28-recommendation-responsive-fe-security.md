# Frontend security review — responsive RM Recommendation

Scope: apps/web/src/features/forecast, apps/web/src/components/ui/table, apps/web/src/test
Skill: frontend-security-review
Findings: None open.
Remediation: Resolve the latest note version after a 409. Retain the draft and require explicit resubmission.
Re-review: Rechecked stale-target guards, partial reports and permission checks. security-quality: PASS (40 changed files, 1 security scope(s))
Status: PASS

## Evidence

Kujangga, FE. Local Standard branch. Read-only browser fixtures. No server writes.
The change affects one existing route. No endpoint, new guard, package, upload or migration changed.
Inspect the [API map](../modules/forecast/recommendation-responsive/api.md) and the [test ledger](../plans/2026-12-28-recommendation-responsive.md#ledger).

### Coverage (owasp.md)

- Idempotency: Existing signed dialogs keep their attempt slots. Priority uses the versioned WO endpoint.
- Race conditions: Check the pending guard and request scope in `priority-controls.tsx`. A 409 blocks retries until the list and unit reload.
- N+1: No per-row priority query. One report uses all selected IDs. Unit sections read only when open.
- A01 Access control / API1 / API5 / API7: `forecast/rm.tsx:29` and `sidebar.config.ts:250` use read. `recommendation.route.ts:71` requires submit. The server checks versions and units.
- A02 Misconfiguration / API8: No environment or network settings changed.
- A03 Supply chain: No dependency delta.
- A04 Cryptography: No cryptographic changes.
- A05 Injection: React escapes labels. Existing report builders and server CSV escaping remain in use.
- A06 Insecure design / API6: The report scope, local WO scope and whole approval unit stay independent.
- A07 Authentication / API2: No token or session storage changes. The actor participates in the selection fingerprint.
- A08 Data integrity: Requests keep server IDs, versions and priority enums. Signed commands use the existing slot family.
- A09 Logging and alerting: No credentials or payload logging. Existing activity logging remains server-side.
- A10 Exceptional conditions: User-facing conflict recovery uses the existing message mapper. Errors do not trigger write replay.
- API3 Object properties: No new DTOs or ownership fields. The UI sends no approval totals.
- API4 Resource consumption: Reuse server pages and the 500 WO limit. No background traversal or automatic batching.
- API9 Inventory: No new API path. `rm-forecast.route.ts:68–69` checks read on both report methods.
- API10 Third-party APIs: No new service. Existing signed images still use the shared signature box.

### Gate coverage

`priority-controls.test.tsx` covers 0, 1, 500 and 501 targets. The RM list test covers direct phone load and selection across pages.
`recommendation-unit-tabs.test.tsx` covers disclosure requests. Existing report tests cover escaping and signatures.
The shared table stores only layout preferences. Selection labels remain in memory. No new HTML, redirects or upload handlers were introduced.
