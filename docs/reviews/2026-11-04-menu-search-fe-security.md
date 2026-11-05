# Frontend security evidence — menu search

Skill: frontend-security-review
Scope: apps/web/src/components/layout, apps/web/src/lib/keyboard.ts, apps/web/src/app/(application)/route.tsx
Findings: none
Remediation: not needed
Re-review: Main sync checklist refreshed against `34488a4c`. FS01–FS11 passed. The committed scan passed: 34 changed files, one security scope.
Status: PASS

Reviewer: Codex, building session; this is the security gate, not the independent CODE review.
Compared production changes with execution base `43c2b9ee`.
Reviewed 12 changed production files, including `menu-search-trigger.tsx`, and their existing permission, settings-query, and destination dependencies.

## Entry points

| Entry | Chain and authorization |
|---|---|
| Sidebar search and Ctrl/Cmd+K | Shared shell `MenuSearch` → `useNavigation` → existing permission and query hooks |
| Sidebar links | `SidebarNav` → `useNavigation`; `navigationTarget` preserves existing destination helpers |
| Account dropdown links | `AccountMenuItems` → shared account metadata → `Can` with the existing system read keys |
| Forecast settings read | `useGlobalSettings` → settings queries/service → `GET /forecast/settings`; backend requires forecast or RM read |
| Purchase settings read | `usePurchaseSettings` → PO queries/service → `GET /purchase/po/settings`; backend requires a purchase category read key |
| Approval count read | `usePendingApprovalCount` → PO queries/service → `GET /purchase/po/approvals`; backend requires a purchase approval key |
| Application shell | Authenticated bootstrap is unchanged; one search controller serves the desktop and mobile sidebar triggers |

The API paths above use the existing `apiFetch` application prefix.
No new endpoint, destination guard, permission key, mutation, or service call was added.

## Checked, no issue

- FS01: Search receives the same filtered tree as the sidebar, including ancestor permissions and `allOf` constraints.
- FS01: Account settings retain the existing permission array; own-profile links keep their existing self-service behavior.
- FS01: Bypasses remain in the existing permission hook and auth atoms.
- FS01: Permission changes remove visible results; selection resolves against current results.
- FS02, FA07: No token persistence, server store write, session bootstrap change, or auth cache was added.
- FA02, FD03: Existing query hooks retain permission-based enablement and the existing service transport.
- FA06: Query observers remain mounted while search is closed; query text does not control their inputs.
- FS03: React renders labels as text; query text never becomes markup or executable code.
- FS04: Selection resolves static catalog metadata; query text cannot supply a URL.
- FS04: The shared adapter rejects absent, absolute, and protocol-relative destinations.
- FS05, FS06: No environment variable, secret, console output, stack rendering, or error transport changed.
- FS09–FS11: Search performs no mutation and stores no personal data in its URL or storage.
- FU05: Real primitive tests cover accessible names, focus restoration, keyboard selection, and blocked shortcut contexts.
- Dependencies: Manifests and lockfile are unchanged; dependency audit is not applicable.

## Coverage (owasp.md)

- Idempotency: n/a; no write action or submission was added.
- Race conditions: not found; revoked results disappear before selection, and tests reject stale Enter selections.
- N+1: not found; no per-result API call exists, and command items cannot trigger router intent preloading.
- A01 Access control / API1 / API5 / API7: not found; shared visibility and existing backend read permissions were checked. Tenant isolation is n/a (S09).
- A02 Misconfiguration / API8: n/a; configuration and headers are unchanged. The existing frontend CSP gap is outside this change.
- A03 Supply chain: n/a; no dependency changed, and setup used the frozen lockfile.
- A04 Cryptography: n/a; no secret, credential, cookie, or cryptographic operation changed.
- A05 Injection: not found; user text is matched locally and never rendered as HTML or used as a target.
- A06 Insecure design / API6: not found; abuse cases cover hidden menus, revoked permissions, arbitrary text, and passive result exploration.
- A07 Authentication / API2: n/a; authenticated bootstrap and refresh behavior are unchanged.
- A08 Data integrity: n/a; no writes, queues, callbacks, or activity-log behavior changed.
- A09 Logging and alerting: n/a; no logs, secrets, or alerts were added or changed.
- A10 Exceptional conditions: not found; empty results cannot navigate, and unavailable settings retain existing sidebar defaults.
- API3 Object properties: n/a; no request body or response contract changed.
- API4 Resource consumption: not found; matching uses a finite local catalog without per-query network requests.
- API9 Inventory: n/a; no endpoint or API version changed.
- API10 Third-party APIs: n/a; no external integration or outbound request was added.

## Evidence and limits

- T1 layout logic and master-unit RBAC: 188 passed; existing layout UI: 24 passed.
- T2 layout logic: 200 passed, including permission filtering, aliases, and distinct targets.
- T4 layout UI: 47 passed; keyboard logic: 5 passed; TypeScript check: exit 0.
- Component tests use mocked router and feature-query boundaries with real UI primitives.
- Historical checkpoint: browser authorization and layout checks were pending. Superseded by the 2026-11-05 browser sections below.
- Historical checkpoint: CODE review and broad gates were pending. Later sections and the plan ledger record their outcomes.

The user subsequently authorized CODE review; see the plan ledger for the inline checkpoint outcomes.

## Browser follow-up — 2026-11-05

The user approved browser verification, but browser control became unavailable at the login-stage viewport setup.
No authenticated feature check completed.
See the [UIT attempt](../testing/menu-search-fe-uit.md#attempt-on-2026-11-05) for setup and recovery evidence.
This approval does not resolve the separate CODE-review checkpoint.

## Placeholder adjustment — 2026-11-05

The user requested a placeholder-style trigger and removal of the visible shortcut hint.
The diff changes presentation only; the accessible name, visibility hook, and navigation handlers are unchanged.
The focused security checklist found no new issue.
Search/topbar UI tests passed 23 cases; architecture and palette checks passed 10 cases; verification greps reported no hit.
The resumed Developer browser check passed at 1600×802 and 390×844; restricted-account coverage remains automated only.
The post-adjustment scan exited 0: `security-quality: PASS (29 changed files, 1 security scope(s))`.

## Sidebar placement — 2026-11-05

The user approved placing the trigger below the sidebar logo, before Dashboard.
Reviewed the shell, sidebar, topbar, shared search controller, and new trigger component against the checklist.
The shell mounts one search controller; both sidebar instances receive its opening callback.
Selecting a permitted destination closes the mobile drawer through a local callback.
Permissions, settings hooks, matching, destination validation, authentication, and transport remain unchanged.
No new storage, request, dependency, or user-controlled navigation target was introduced.
Findings: none. Remediation: not needed.
Three new behavior tests failed before implementation, then passed with the existing search and shell tests: 26 total.
Browser checks passed for desktop, collapsed sidebar, and the 390px mobile drawer.
The mobile purchase destination opened with the expected category and status; its data list displayed a loading error.
That destination-data failure is outside this placement change and is not a successful data-loading claim.
Final follow-up checks passed: frontend gate, 1374 UI tests, production build, verification greps, parity, and security scan.
At the sidebar placement checkpoint, CODE review remained pending. The following section records its completion and authorized fixes.

## CODE review follow-up — 2026-11-05

The independent reviewer approved the change with five low findings and no high or medium findings.
The user authorized the proposed fixes and final checks.
The selection handler now ignores events after the dialog starts closing.
The catalog and destination adapter now share the same internal-path predicate.
Reviewed these changes against FS01–FS11: no new authorization, transport, persistence, rendering, or mutation risk was introduced.
The predicate preserves the previous internal-path behavior; tests passed before and after extraction.
Real-primitive exit-animation tests reproduced repeated navigation, then passed with one navigation and one close callback.
Findings: none. Remediation: not needed.
The earlier pending CODE statements describe historical checkpoints. The plan ledger records the latest outcome.

## Main synchronization — 2026-11-05

The user authorized synchronization, push, and a draft PR after the local handoff.
Merged main commit `34488a4c` into the feature branch.
Only the lesson index conflicted. Existing main identifiers remain authoritative; menu search lessons were renumbered with historical mappings.
The sidebar merged automatically and retains the current main favicon above the search trigger.
Its image source is the fixed local `/favicon.svg`; its alternative text remains React-rendered deployment branding.
No search permission, token, destination, query, or selection behavior changed.
The frontend source diff against main has the same verbatim patch ID before and after synchronization:
`3ba8a2f823e676c78467bfac6b0257532ec730e9`.
FS01–FS11 remain satisfied for this feature. No new security finding arose from the combined sidebar.
The main-based scan returned `security-quality: PASS (34 changed files, 1 security scope(s))`.
Fresh integration checks are recorded in the plan ledger before push.
