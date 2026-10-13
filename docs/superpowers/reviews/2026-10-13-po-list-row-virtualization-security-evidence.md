# PO list row virtualization — frontend security evidence

Scope: apps/web/src/components/ui/table/{data.tsx,data-table-grid.tsx}, apps/web/src/features/purchase/po/components/po-list-table.tsx, apps/web/package.json (new dependency `@tanstack/react-virtual`)
Skills: frontend-security-review (security checklist).
Change: opt-in `virtualize` prop on `DataTable` (default off) that renders only the rows inside the scroll viewport; enabled on the PO list only. Fast-path change, no spec/plan.

Findings:
- Security checklist (frontend-security-review): no security finding.
  - §1 Authorization: no new route, guard, `<Can>` or sidebar entry; the PO list keeps its existing guards and BE `requirePerm`.
  - §2 Token storage: no token or credential read or written; the only Web Storage call in the diff is `window.localStorage.clear()` in a test.
  - §3 Redirects: no navigation or `href` from user-controlled input.
  - §4 Rendering: rows render through the existing `flexRender` column cells; no `dangerouslySetInnerHTML`, no HTML injection. Spacer rows render an empty `<td>` with a numeric inline height.
  - §5 Client trust: no validation or permission logic changed.
  - §6 Auth error handling: no change to `apiFetch`, refresh or query retry.
  - §7 Env: no new `VITE_*` variable.
  - Dependency: `@tanstack/react-virtual@3.14.18` (MIT, TanStack — same maintainer as the `@tanstack/react-table` and `@tanstack/react-query` already in use); it and its only dependency `@tanstack/virtual-core@3.19.3` are MIT and declare no install lifecycle scripts.

Remediation:
- None required.

Re-review:
- `bun run check` (apps/web) exit 0: conventions 0 error / 0 warn, arch 4 files / 9 pass, `tsc --noEmit` clean.
- `bun run test` (apps/web) exit 0: 313 files / 2217 pass, including new virtualization tests in `src/test/components/table/data-table-grid.test.tsx`.
- Browser (Chrome, local dev, PO list response mocked to 500 rows in Playwright, no DB writes): 21 rows in DOM instead of 500; header widths stable while scrolling; pagination unchanged.
Status: PASS
