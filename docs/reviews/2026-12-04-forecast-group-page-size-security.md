# Security evidence — forecast group page size hotfix

Skill: backend-security-review, frontend-security-review
Scope: apps/api, apps/web, packages/shared
Findings: none. Diff: `QueryForecastGroupSchema.take` → `zListTake` (1–500, default 25); Groups page-size options 10–500; tests.
Remediation: none needed.
Re-review: shared gate 2266 pass; `apps/api` forecast settings tests 181 pass; web forecast settings UI 238 and logic 124 pass; typecheck exit 0.
Status: PASS

## Security review

- The group list route keeps its `requirePerm` and `validate("query", QueryForecastGroupSchema)`; only the `take` cap widens to 500 (ADR 0026 hard cap, D10, S22). `withListWindow` keeps `page × take ≤ 10,000`.
- The group list reads one `findMany` plus a count on a small master table; no per-row query (D09).
- The web change is a fixed option list; no new rendering, storage, redirect, or dependency.

### Coverage

- Idempotency, races: n/a — read only.
- N+1: not found — fixed query count.
- A01 / API1 / API5: not found — guard and permission unchanged.
- A02–A04: n/a.
- A05: not found — Zod-validated query.
- A06–A10: not found.
- API4: not found — hard cap 500 and the list window bound the request.
- API3, API9, API10: n/a.
