# Frontend security evidence — warehouse-transfer-layout

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse/transfer
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base 93903b7bbef237fadd170377a8c28f41cf6ca4a7 --head HEAD` → `security-quality: PASS (38 changed files, 1 security scope(s))`. Later commits changed only this file and the plan record; no new request, permission, or URL value
Status: PASS

## Review basis

- Diff reviewed: `git diff 93903b7bb..HEAD -- apps/web` (plan `docs/plans/2026-11-27-warehouse-transfer-layout.md`, Fast refactor).
- Changed production code: the transfer list (tabs, filter row, toolbar, empty states), the transfer detail
  (object page header, key facts, section anchors), the form, prepare, and receive pages (layout, line tables),
  and one new layout helper `transfer-form-layout.tsx`.
- Entry points and routes: unchanged. No route file, guard, service, query factory, or hook is in the diff.
- Authorization (FS01): every action keeps its status condition, its source or destination scope check, and its
  `<Can>` key. Only the button emphasis and size changed (Draf "Ajukan" is now the primary action). The backend
  `requirePerm` stays the authority; no backend file is in this diff.
- Tokens (FS02): no new Web Storage. `DataTable` keeps column visibility in `localStorage` (UI state only).
- Transport (FA02): no new `apiFetch`, `fetch`, or service function.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder change, no external link. The new Catatan fact
  renders the note as React text.
- Redirects (FS04): new back links go only to fixed routes (`/warehouse/transfer`, `/warehouse/transfer/$slug`).
- URL data (FS11): no new search param. The filters keep their existing params and values.
- Integrity (FF08, FS10): every request body, `expected_version`, and idempotency key handling is unchanged.
  The line button "Keluarkan" only removes an unsaved form row; it sends no request.

## Coverage

- Idempotency and race conditions: no new mutation; the submit handlers are unchanged.
- N+1: no API call per row or in a loop; the list keeps one list request and one filter request.
