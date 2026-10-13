# Table row virtualization by default — frontend security evidence

Scope: apps/web/src/components/ui/table/{data.tsx,data-table-grid.tsx}, apps/web/src/features/forecast/components/period-label.ts, apps/web/src/features/purchase/po/components/po-list-table.tsx
Skills: frontend-security-review (security checklist).
Change: `DataTable` virtualizes rows by default (opt out with `virtualize={false}`); body rows are a memoized `BodyRow`; forecast quantity formatting reuses one `Intl.NumberFormat`. Follows PR #99, which introduced the opt-in prop.

Findings:
- Security checklist (frontend-security-review): no security finding.
  - §1 Authorization: no new route, guard, `<Can>` or sidebar entry; every table keeps its existing guards and BE `requirePerm`.
  - §2 Token storage: no token or credential read or written.
  - §3 Redirects: no navigation or `href` from user-controlled input.
  - §4 Rendering: cells still render through `flexRender` of the existing column definitions; no `dangerouslySetInnerHTML`. Row memoization changes when rows re-render, not what they render.
  - §5 Client trust: no validation or permission logic changed; selection state still flows from TanStack Table (verified in browser: row select, select-all, clear).
  - §6 Auth error handling: no change to `apiFetch`, refresh or query retry.
  - §7 Env: no new `VITE_*` variable. No new dependency (`@tanstack/react-virtual` landed in PR #99).

Remediation:
- None required.

Re-review:
- `bun run check` (apps/web) exit 0: conventions 0 error / 0 warn, arch 4 files / 9 pass, `tsc --noEmit` clean.
- `bun run test` (apps/web) exit 0: 313 files / 2218 pass, including the new default-on virtualization test.
- Browser (Chrome, production build, local dev API, Forecast FG/RM responses mocked to 500 rows in Playwright, no DB writes): selection, sorting, column pinning on newly rendered rows and column hiding verified; smoke run of 59 application routes showed no page errors.
Status: PASS
