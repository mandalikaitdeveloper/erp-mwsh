# RM Recommendation — frontend security review

Date: 2026-10-06
Skill: frontend-security-review
Owner: Codex (frontend only)
Contract: b5c751d5
Scope: frontend (apps/web/src/features/forecast/rm/**, source-cache hooks)
Findings: No frontend security defect found; matching backend route guards verified statically, live integration remains pending.
Remediation: Existing apiFetch/auth flow retained; escaped print content and permission-gated controls verified.
Re-review: 2026-10-06 — final parity/fallback/cache corrections inspected; changed-file security scanner reported 39 frontend files and 0 findings.
Status: PASS
Integration status: PENDING live API/report integration evidence

## Findings

No frontend credential-storage, redirect, or HTML-injection defect found in the
reviewed planning transport, hooks, dialogs, toolbar, and report renderer.

Current backend working tree based on `aed11a4a` registers matching
`/forecast/rm/planning/*` routes.
Static inspection confirms read permission on report, adjust permission on
horizon/override/reset/visibility and shared validation middleware. OpenCode
owns backend transaction/finalized enforcement and route tests. Live API/report
integration remains open; frontend controls are not authorization.

## Evidence

- Existing RM route `beforeLoad` and sidebar require `forecast:rm:read`.
- New write controls use `Can` with `forecast:rm:adjust`; dialog submit handlers
  independently check permission, including keyboard submission.
- All requests use the existing `apiFetch` authentication/error pathway. No
  new auth token persistence, refresh handling, redirect or environment variable.
- Planning responses parse canonical shared schemas. Override zero remains
  distinct from blank; backend rejection keeps dialogs open with errors.
- PDF report uses canonical HTML escaping for headers, data and preparer fields.
  No raw user HTML is accepted; popup opener is cleared. CSV remains a backend
  blob; backend CSV formula-injection protection belongs to integration review.
- Selected IDs and export columns are validated through shared schemas;
  selection is scoped to currently loaded rows and reset on filter/source change.
- Backend guards inspected in `rm-forecast.route.ts`: PATCH horizon/visibility,
  PUT override and DELETE override require `forecast:rm:adjust`; GET report
  requires `forecast:rm:read`, each with canonical validation middleware.
- No browser verification: user explicitly declined. No live API authorization
  test claimed by this frontend review.

User approved fixed security checkpoint at 15:59 WIB. Frontend-scoped PASS does
not claim backend authorization or end-to-end readiness. Final full FE suites,
build, code review and integration review remain outstanding.
