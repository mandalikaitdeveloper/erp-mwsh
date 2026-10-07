# RM layout consistency security review

Scope: apps/web

Review: frontend-security-review

Findings: none

Remediation: none required.

Re-review: final diff preserves permission and locked-period guards.

Status: PASS

Reviewed page action placement, filter framing and recommendation cell styling.
Permission wrappers, event handlers, report filters, selection scoping and locked
period guards remain intact. No new HTML injection, URL interpolation, API calls,
credentials, persistence writes or authorization behavior was introduced.
Existing escaped JSX and semantic color tokens are retained.

Recommendation rounding follow-up affects only displayed quantities. Backend
values, WO defaults, purchase status decisions and mutation payloads are retained.
No new security surface or authorization change.

Action placement follow-up: bulk controls moved inside the filter panel without
changing action handlers, permission gates, picker eligibility or confirmation
flows. Visibility navigation remains separate from material mutation controls.
Icons are decorative and hidden from assistive technology; labels stay visible.

Bulk follow-up: explicit current-page material picker keeps table selection
separate from bulk targets. Visibility filters only existing Work Orders for
the selected period, matching Legacy; guards enforce adjust permission, pending
state and the 500-material limit. Scope changes close dialogs and clear targets.
Existing backend validation and mutation feedback remain unchanged. New material
names/codes render as escaped JSX. Engine reset retains its confirmation dialog.
