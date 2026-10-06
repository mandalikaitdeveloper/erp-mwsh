# RM UI and calculation correction review

Scope: apps/api, apps/web
Skills: backend-security-review, frontend-security-review, backend-code-review, frontend-code-review
Findings: No new security finding in this correction. Existing RM route permissions and canonical request validation remain the backend boundary. Snapshot readers receive the injected transaction client, use bounded RepeatableRead transactions, preserve the 50,000-line export limit, and perform no new writes. React renders material identity as escaped text. No token storage, environment variable, redirect, raw HTML, raw SQL or new endpoint is introduced. Need/horizon/WO write actions retain existing permission checks and mutation error handling.
Remediation: Recalculate FG-active buy flags from effective needs; isolate consistent read snapshots; preserve two decimal places; compare fractional coverage exactly; make horizon scope and period explicit.
Re-review: Reviewed final service/helper/renderer/dialog changes, including untracked source files. PostgreSQL concurrency regression confirms snapshot behavior. FE regressions confirm zero overrides, fraction rendering, locked/read-only needs, preset horizon submission, year rollover, and single-material mutation scope. Independent RM engine regression remains passing.
Status: PASS
## RM PDF follow-up

All four RM PDFs reuse the existing Forecast FG document renderer. Material
names, codes and preparer identity pass through its HTML escaping. CSS classes
come from internal mappings, not user input. Existing synchronous popup creation,
opener isolation and report permission checks remain unchanged. Numeric rounding
affects display only. No API, authorization or persistence contract changed.
