# Forecast Percentage FE — Security Evidence

Date: 2026-10-04
Branch: `feature/forecast-percentages`; base/PR target: `main`.
Specification commit: `11e65ac7`. Implementation reviewed in the working tree.
Owner authorized FE to use the evolving workspace shared contract at 22:45 WIB;
database/shared handoff evidence remains owned by the backend executor.

Skill: frontend-security-review
Scope: frontend (apps/web/src/features/forecast/**)
Findings: No security findings in the reviewed production diff.
Remediation: No security fix required; existing RBAC, transport and error handling
retained unchanged.
Re-review: 2026-10-04 — FE files re-inspected after the settings/guard edits;
changed-file scanner reported 0 findings.
Status: PASS

## Inspected production files

- `apps/web/src/features/forecast/components/run-dialog.tsx`
- `apps/web/src/features/forecast/rm/components/run-dialog.tsx`
- `apps/web/src/features/forecast/components/forecast-month-cell.tsx`
- `apps/web/src/features/forecast/components/columns.tsx`
- `apps/web/src/features/forecast/components/safety-ratio-state.ts`
- `apps/web/src/features/forecast/components/add-ratio-popover.tsx`
- `apps/web/src/features/forecast/settings/components/global-settings-panel.tsx`
- `apps/web/src/features/forecast/settings/components/engine-settings-section.tsx`

Review: Inspected current implementations and diffs, existing settings/run
query and mutation hooks, shared request/result types and the existing safety
dialog's dependency on `getMutableSafetyAnchor`. No security findings.

## Checklist

- Existing RBAC keys and parent action gating retained; no route/sidebar/auth
  changes. UI model guards do not replace backend mutation authorization or 409.
- No token/credential storage added. Requests still use existing typed hooks,
  services and `apiFetch`; no custom refresh/retry behavior.
- No user-controlled redirect/navigation added.
- FG identifiers, names, skip reasons and errors render as React text. No HTML
  injection, sanitizer bypass or unsafe URL construction introduced.
- Run submissions wait for available settings; Percentage omits `model_used`.
  Manual and safety guards read persisted row `model_used`, independently of
  global settings. Existing backend errors remain handled; settings validation
  errors map to fields through `handleApiFormError`.
- No env changes or client secrets; no new packages or transport.
- Changed-file security scanner: 8 production files, 0 findings, exit 0.
- `git diff --check`: exit 0.

Browser verification skipped by explicit owner choice at 22:53 WIB. Backend
guards and integrated worker behavior are outside this FE review. Full frontend
suite followed owner security checkpoint approval (`continue`, 22:55 WIB):
231 files / 1566 tests PASS, exit 0. Independent and coordinator code review
found no issues; owner approved the code-review checkpoint with `setuju` at
23:14 WIB. This evidence
is not a complete full-stack feature or merge-readiness claim.
