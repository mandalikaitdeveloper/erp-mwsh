# Recommendation material BOM link

Scope: apps/web/src/features/forecast/rm/components/recommendation-columns.tsx
Skills: frontend-ui-design, frontend-type-safety, frontend-security-review, frontend-code-review, rbac-permissions.
Path: small reversible presentation/navigation change; existing route and DTO reused.

Findings: No blocking findings in frontend-security-review or frontend-code-review.
Remediation: None required. TanStack Link uses a fixed internal route and typed rm_slug params; React escapes material names. Existing forecastRecipe.read permission controls link visibility with plain-text fallback. Destination route and backend endpoint enforce the same permission. No token storage, HTML injection, new permission or contract changes.
Re-review: Inspected final link, destination route, period search adapter and existing recipe material navigation. Start month/year are carried from the Recommendation window; horizon uses at least four months to match the existing BOM detail minimum. Semantic link colors, underline and keyboard focus indicator retained.
Status: PASS

Verification: apps/web `bun run check` passed conventions (0 errors/warnings) and architecture (9 tests), then identified the required destination tab search field. Added tab: recipes and reran `bun run typecheck` successfully (exit 0). Working-tree security scan and evidence validation passed with no findings/errors. `git diff --check` passed. Browser interaction/visual verification was not performed; no claim of browser-verified behavior. No new component test required for standard Link wiring under testing-policy.md.
