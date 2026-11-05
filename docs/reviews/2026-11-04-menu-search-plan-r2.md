# Menu search PLAN review — round 1, launch 2

Date: 2026-11-04
Reviewed commit: `cdf781a3a5de5a7d96c37450a16c699638b8615e`
Reviewer: Claude Code 2.1.310, `opus`, effort `high`
Author: Codex, OpenAI family
Transport: CLI with only Read, Grep, and Glob; no MCP tools.

## Full reviewer response

Verdict: REVISE
Summary: The plan is well grounded. Every Codebase findings citation I checked against the source is accurate, and the dependency order, ownership, reuse, and acceptance mapping are sound. One medium gap remains: with the router's `defaultPreload: 'intent'`, results rendered as router links would request data for every result the mouse passes over. That contradicts the plan's "no per-result requests" rule, and the planned tests mock the router, so they cannot catch it. The six low findings are tightening items.

Findings:
- id: F1
  severity: medium
  rule: FD06, FQ02
  path: apps/web/src/router.tsx:36
  evidence: The router sets `defaultPreload: 'intent'` (line 36) and `defaultPreloadStaleTime: 0` (line 37). 45 route files under `src/app/(application)/` have a `loader:`, for example `suppliers/index.tsx` and `purchase/po/approvals/index.tsx`. The plan says only "Navigate through TanStack Router" (plan line 52), so the result element type is undecided. Scenario: results are rendered as `CommandItem asChild` + `<Link>`. The user moves the mouse over 8 unvisited results. Each hover preloads its route loader, so up to 8 list API requests fire before any selection. That breaks plan line 33 ("never … triggers per-result requests") and AC7. T3 cannot detect it: existing layout tests mock `@tanstack/react-router` (`sidebar-nav.test.tsx:14-20`), and FQ03 makes component tests mock the feature hooks, so the "no per-result requests" check passes even when the bug is present.
  fix: In the design note, state that results are `CommandItem`s with an `onSelect` handler that calls `router.navigate` and are not `<Link>` elements. Alternatively, require `preload={false}` on any result link. In T3, add a test that hovers and arrows across several results and asserts that no preload or navigation runs before selection: spy on a `navigate`/`preloadRoute` mock, or assert that result items are not anchors.
- id: F2
  severity: low
  rule: FU05, DS-A02
  path: docs/plans/2026-11-04-menu-search.md:70
  evidence: A1 (line 70) says to ignore the shortcut during text editing or while another modal is open. Line 72 says "An open search dialog keeps focus when its shortcut is pressed again". While the dialog is open, focus sits in the cmdk input, which is an editable target (`route.tsx:15-23`). A guard that returns early without `preventDefault` lets the browser handle Ctrl+K: Chrome/Edge on Windows and Linux move focus to the address bar, and Firefox moves it to its search bar. Focus then leaves the dialog, which contradicts line 72. T4 lists "blocked contexts" and "one dialog" but has no check for this case.
  fix: State the rule order: if the event target is inside the menu search dialog, call `preventDefault` and keep focus; only then apply the editable-target and other-modal checks. In T4, add a test that presses Ctrl+K in the open search input and asserts `defaultPrevented`, unchanged focus, and one dialog.
- id: F3
  severity: low
  rule: -
  path: apps/web/src/components/layout/sidebar.config.ts:208
  evidence: Plan line 55 matches each query word as a substring anywhere in title + parents + aliases, with no relevance ranking (line 56). Scenario: query "po", the D2 example. It matches "Import" in "FP Import" (`sidebar.config.ts:206-208`, PPIC), "Import Stok FG" (:379), and "Import Stok RM" (:407). Navigation order puts "FP Import" (PPIC) before every Purchasing result. The test list in T2 has no expected result set for short alias queries.
  fix: Match each query word against the start of a normalized word (word-prefix match) instead of an arbitrary substring. Alternatively, keep substring matching but add a T2 case that pins the expected "po" result set, so the noise is an accepted, recorded behavior.
- id: F4
  severity: low
  rule: FA06, FQ07
  path: docs/plans/2026-11-04-menu-search.md:64
  evidence: The plan does not say where the shared visibility hook mounts. `usePendingApprovalCount` uses `staleTime: 60_000` (`apps/web/src/features/purchase/po/use.po.ts:88`). If the hook is called inside the dialog content, Radix mounts that content only while the dialog is open. Scenario: open the dialog more than 60 s after the last count fetch. The new observer triggers a refetch on mount (`GET` approvals `page=1&take=1`), so opening the dialog can send a request. T3's "no search-specific requests" check uses mocked hooks and cannot see this.
  fix: State that the catalog hook runs in the always-mounted search component in the topbar, not in the dialog content, or explicitly accept a refetch on open. Word the T3 check as "the hook is called with stable arguments; typing changes no hook inputs".
- id: F5
  severity: low
  rule: FT05
  path: docs/plans/2026-11-04-menu-search.md:142
  evidence: Line 64 asks to "clear the query on each new opening" and keep the query state in the mounted component. A `useEffect` keyed on `open` that resets the query copies state, which FT05 forbids; that reset is not in FT05's list of accepted effects. T3 owns this behavior, but its Rules column omits FT05; only T4 lists it.
  fix: Add FT05 to T3. State that the reset happens in the `onOpenChange`/open handler, or by keeping the query state inside the dialog content, which unmounts on close.
- id: F6
  severity: low
  rule: FU08
  path: apps/web/src/components/ui/dialog.tsx:120
  evidence: The default `DialogContent` close button has the English screen-reader label `<span className="sr-only">Close</span>`. The wireframe (plan line 92) shows "Tutup", and line 63 forbids changing shared primitives. The plan does not say how "Tutup" will be produced.
  fix: State `showCloseButton={false}` plus a local `Button` labelled "Tutup", or record that the default English label is accepted as existing primitive behavior.
- id: F7
  severity: low
  rule: -
  path: apps/web/src/components/layout/sidebar.config.ts:719
  evidence: When `fg_forecast_active` is on, and also while settings load or fail (`sidebar-nav.tsx:237`, `?? true`), `filterSidebarItems` renames the "Forecast RM" branch to "Rekomendasi" (lines 719-724) and drops "Master RM". The plan flattens after filtering, so the RM-group breadcrumbs will read "Rekomendasi". A query "forecast rm" then finds nothing unless the parent gets an alias. T1 tests "settings loading/error defaults" and T2 tests "distinct RM groups", but neither pins the renamed parent label or this query.
  fix: In T2, add a case with forecast active (and with settings loading) that asserts the breadcrumb label and whether "forecast rm" still finds FFO, FP Import, FP Local, and Kertas Tester. If it should, add the alias to the RM parent metadata.

Coverage: I read the full plan (lines 1–211), `.agents/prompt-review.md`, `.agents/skills/feature-plan/SKILL.md`, `docs/conventions/testing-policy.md`, `docs/product-context.md`, `.agents/skills/frontend-dev-flow/references/rules.md` (FA/FT/FD/FF/FU/FS/FQ), `docs/DESIGN.md` (DS-L01–L06, DS-A01–A05), `.agents/skills/lessons-learned/references/review-lessons.md`, and `.agents/skills/backend-dev-flow/references/rules/owasp.md`. AGENTS.md and CLAUDE.md were already loaded in this session's context.

Source files checked:
- `sidebar.config.ts`: all 773 lines.
- `sidebar-nav.tsx`: complete.
- `account-menu-items.tsx`, `topbar.tsx`, and `(application)/route.tsx` lines 1–150.
- `planning-navigation.ts`, `recipe-search.ts`, `command.tsx` lines 1–150, `dialog.tsx` lines 1–150.
- `sidebar-nav.test.tsx` lines 1–150, `sidebar.permissions.test.ts` lines 1–299, `account-menu-items.test.tsx`.
- `vitest.logic.config.ts`, `vitest.ui.config.ts`, `use.permissions.ts`.
- `docs/plans/2026-10-26-sidebar-regroup.md` lines 1–8.

Targeted Grep/Glob checks:
- Other callers of `AccountMenuItems`, `SidebarNav`, and `sidebar.config` across tests (`master-unit/rbac.test.ts`, `layout.test.ts`, `purchase/po/routes.test.ts`, `sidebar.active-path.test.ts`). None is missed by T1/T2: the `src/test/layout` runs plus the rbac run cover them.
- No existing Ctrl/Cmd+K handler and no Topbar or Ctrl+B tests; the plan's claim holds.
- `kbd.tsx` and `button.tsx` exist.
- The arch layer and naming tests cover only `src/features/**`, so the new `components/layout/use.navigation.ts` and `src/lib/keyboard.ts` names are allowed.
- jsdom precedents for `ResizeObserver`/`scrollIntoView` stubs exist in other cmdk tests.
- `usePendingApprovalCount`/`usePurchaseSettings` staleTime, the QueryClient default staleTime, `useGlobalSettings`, and router `defaultPreload`.
- `docs/modules/table-reports.md` is a precedent for a single-file cross-cutting module doc.
- `module-documentation` sets the UIT path `docs/testing/<scope>-fe-uit.md`.

Codebase findings verified: every path:line in plan lines 104–111 matches the source (`sidebar.config.ts:46/82/573/675/700/743`, `sidebar-nav.tsx:55/234/235`, `planning-navigation.ts:10`, `recipe-search.ts:52`, `use.permissions.ts:24`, `route.tsx:15/105/122`).

Plan checklist: the REQUIRED SKILL, Rules, and Verification columns are present in every task. Dependency order T1→T2→T3→T4→T5 is correct, and no contract track is needed. Ownership has one fe track and one docs track with no shared source path. AC1–AC9 each map to a task. Test-first is visible for T1/T2/T4 logic, and each test file falls in the correct Vitest partition. The docs task is last, the Execution Context has the mode `PENDING`, and the plan contains no pasted code. Duplicate destinations are handled: the five RM items on `/forecast/rm` are kept distinct by `rmPlanningGroup`; `/settings` is merged with identical gates (`SYSTEM_ADMIN_PERMS` in both places); repeated titles such as Fragrance/Import/Local are told apart by parent path. Existing handoff behavior is preserved: `rmPlanningNavigation` and `recipeForecastHandoff` are reused, and the approval inbox stays visible while the pending count is null.

### Coverage (owasp.md)
- Idempotency: n/a. The change adds no mutation or POST; navigation only.
- Race conditions: n/a. No write and no check-then-act. Permission revocation while the dialog is open is handled by recomputing the catalog (plan lines 39–40, AC7).
- N+1: found as F1 (hover preload per result) and F4 (refetch on open). Not found otherwise: matching is local over a static catalog, and the plan reuses existing query hooks with shared keys, so no service call per result.
- A01 Access control / API1 / API5 / API7: not found. Results come from the same `filterSidebarGroups` + `hasAny` + `applyApprovalInbox` path as the sidebar. The account `/settings` gate equals the sidebar gate. Query text never becomes a navigation target (plan line 51), so there is no open redirect. The backend `requirePerm` stays the authority (FS01). No user-supplied URL is fetched, so SSRF is n/a. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a. No headers, CORS, or config change. The known gap that `apps/web` sets no CSP is unchanged (FS08).
- A03 Supply chain: not found. The ownership table forbids manifest and lockfile changes, and `cmdk` is already a dependency of `command.tsx`.
- A04 Cryptography: n/a. No token, secret, or storage change. The query is kept in component state only, not in the URL or storage (FS02, FS11).
- A05 Injection: not found. No `dangerouslySetInnerHTML`. Labels and aliases are static config strings rendered as React text (FS03).
- A06 Insecure design / API6: not found. No business flow, and the dialog can execute no actions (non-goals, line 16).
- A07 Authentication / API2: n/a. The auth flow is unchanged, and the search lives inside the authenticated shell (`route.tsx:42-79`).
- A08 Data integrity: n/a. No mutation, so no activity log is needed.
- A09 Logging and alerting: n/a. No logging is added, and the query text is not logged.
- A10 Exceptional conditions: not found. The plan keeps the sidebar's loading and error defaults for settings and the pending count (lines 38, T1), and an empty result cannot navigate (line 68).
- API3 Object properties: n/a. No request body or response DTO.
- API4 Resource consumption: found as F1 (preload fan-out on hover). Otherwise the catalog is a finite local list of about 50 entries (A2).
- API9 Inventory: n/a. No new route or endpoint. Plan line 112 notes that `routeTree.gen.ts` may change only if generation requires it.
- API10 Third-party APIs: n/a. No outbound integration.

Limitations: I did not read beyond line 150 of `topbar.tsx` (the file has 113 lines, so I read all of it), `command.tsx`, `dialog.tsx`, or `(application)/route.tsx` (I read 150 of its lines; the rest is the main/outlet markup). I did not read the `Can` component, `kbd.tsx`, `button.tsx`, `sidebar.tsx`, `sidebar.redirect-active.test.ts`, or `sidebar.active-path.test.ts` in full; their names and roles come from Grep/Glob only. I did not open the frontend-code-review, frontend-security-review, and frontend-auth checklist files separately. I applied their rule IDs through the frontend rules catalog. The F2 browser-default claim about Ctrl+K is from general browser knowledge [Likely]; I did not verify it, because running a browser is out of scope for this review. Per instructions, I ran no tests, gates, or commands.

## Author dispositions

| Finding | Decision | Plan correction |
|---|---|---|
| F1 | Accepted | Use CommandItem selection with no anchors. Test hover and arrow movement without preloading or navigation. Record L073. |
| F2 | Accepted | Handle shortcuts inside the open search input before editable checks. Verify prevention of browser default and retained focus. |
| F3 | Accepted | Match normalized word prefixes. Pin PO search results to exclude import-only matches. |
| F4 | Accepted | Mount visibility hooks outside dialog content. Keep their arguments stable across opening and typing. |
| F5 | Accepted | Reset the query in the opening handler. Add FT05 to T3. |
| F6 | Accepted | Disable the primitive close button. Use local DialogClose and Button with the Indonesian label Tutup. |
| F7 | Accepted | Preserve forecast rm as parent metadata. Test Recomendasi behavior under active and loading settings. |

The F7 UI label is `Rekomendasi`; the unchanged sidebar supplies that exact label.
The fixes change plan requirements only. Production code and application tests remain untouched.
The remaining low findings clarify this design; L073 records the reusable architectural risk.

## Historical lesson identifiers after main sync

The reviewer reply above retains its original identifiers and lesson counts.
For menu search records, L073 is now L078, L074 is L079, and L075 is L080.
The existing main lessons retain L073–L075. L076 and L077 are unchanged.
