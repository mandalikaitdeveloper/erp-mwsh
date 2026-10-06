# Legacy table frontend security review

Scope: apps/web
Skills: frontend-security-review, frontend-code-review
Findings: No security defect in scoped table changes. Backend-calculated needs and stock are displayed without changing demand formulas. Per-row horizon sends exactly one material slug through the existing validated mutation. Override and horizon require forecast:rm:adjust; locked monthly cells do not permit edits. Read-only fallback retains quantities. PO detail uses the existing read transport and period. No raw HTML, credentials, new routes or permission expansion. Report IDs remain in the existing shared allowlist.
Remediation: Separate supported recommendation presentation from engine diagnostics and isolate row horizon selection from bulk selection.
Re-review: Final component/helper/page diff reviewed with regressions for scoped mutations, zero override, missing months, existing engine columns and filtered export ordering.
Status: PASS
