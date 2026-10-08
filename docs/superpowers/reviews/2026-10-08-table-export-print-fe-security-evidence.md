# Table export and print — frontend security review

Scope: apps/web
Skills: frontend-security-review, rbac-permissions, frontend-code-review
Status: PASS
Findings: No blocking frontend security finding in the narrowed report scope.
Remediation: No security remediation required. The earlier FG/Others print precision and surplus-label regressions were corrected and re-reviewed against actual source.
Re-review: Final source reviewed on 2026-10-08. Independent review covers sidebar, generic table/report helpers, master FG/RM, Suppliers/Fragrance and Forecast FG/Others/RM. Recipe and issuance FG/RM are explicitly self-reviewed because this reviewer authored their report wiring.

## Reviewed boundary

The twelve retained datasets are master FG/RM, Suppliers/Fragrance, issuance FG/RM normal and rekap, Forecast FG/Others/RM and Recipe. Stock, Channel, admin, purchase, Groups/History and Materials report additions were removed from this task. Unrelated pre-existing RM supplier-form and issuance-import changes visible against the baseline are outside this review.

- Existing route guards and sidebar permission entries remain. Sidebar separation changes labels/group placement only; branch permission unions remain intact. Existing write controls retain `Can` gates. Issuance CSV retains export permission; print uses existing read permission. The corresponding report routes explicitly gate requests. No new permission or auth persistence is introduced.
- New services use the existing authenticated `apiFetch`/`apiFetchBlob`, validate canonical shared request/response schemas, and do not log tokens or report payloads. Authentication, refresh/retry and environment configuration are unchanged.
- No added access/refresh-token Web Storage, user-controlled redirect, `dangerouslySetInnerHTML`, client secret or public report download URL was found. Table preferences remain non-sensitive UI state.
- Generic print opens its popup synchronously, clears `opener`, loads the validated report, closes failed popups and handles a popup closed during loading. Canonical HTML escapes titles, labels, cells and signature identity. Specialized Forecast rendering escapes values/parts and uses fixed template classes; RM presentation flags cannot inject HTML. CSV downloads use short-lived object URLs with cleanup.
- ALL snapshots omit selected IDs and pagination. SELECTED snapshots carry validated stable product slugs, retaining effective query filters/order and report column selection. Selection uses actor/dataset/filter fingerprints, preserves pagination/sort changes, counts only true entries, and clears all IDs. Page header checkbox uses page-row selection APIs.
- Reports use returned full server rows, without client page slicing. Forecast PURE/DISPLAY modes remain. Specialized RM printing consumes canonical server presentation metadata without recalculating planning. FG/Others print preserves decimal stock/history values and returned surplus/coverage text. Recipe retains the flattened report and existing individual-recipe document.

## Evidence and limits

Source review includes `components/layout/sidebar.config.ts`, `components/ui/table/data.tsx`, `hooks/use-table-report-{selection,actions}.ts`, `lib/table-report-selection.ts`, `lib/utils/{table-report,print-report}.ts`, retained feature services/hooks/components and print renderers. Scoped report transport, snapshots, selection and affected UI tests exist; their runner results are recorded by the coordinating agent in the verification artifact. This manual review did not launch a browser or a database runner. Visual verification and final consolidated gates remain the coordinator's responsibility.
