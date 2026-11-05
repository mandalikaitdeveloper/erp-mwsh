# Menu search frontend verification

Feature: [Navigation and menu search](../modules/navigation.md).
Plan: [2026-11-04 menu search](../plans/2026-11-04-menu-search.md).
Status: behavior tests passed; browser verification is blocked by unavailable browser control. Independent CODE review and final broad gates remain pending.

## Automated evidence

Tests ran in the isolated menu-search worktree with Bun 1.3.14 as the script launcher.
Vitest used installed Node 22.19.0 through a command-local PATH, with `CI=1`.
Tests mock feature query and router boundaries, while dialog and command primitives remain real.
They do not establish browser layout or authenticated destination loading.

| Check | Observed result | Evidence |
|---|---|---|
| T1 layout logic and master-unit RBAC | 188 passed | `/tmp/menu-search/t1-logic-green.log` |
| T1 existing navigation UI | 24 passed | `/tmp/menu-search/t1-ui.log` |
| T2 layout logic, including matching | 200 passed | `/tmp/menu-search/t2-green.log` |
| T3 search interactions | 10 passed | `/tmp/menu-search/t3-green.log` |
| T4 keyboard helper | 5 passed | `/tmp/menu-search/t4-keyboard-green.log` |
| T4 complete layout UI suite | 47 passed | `/tmp/menu-search/t4-ui-green.log` |
| T4 TypeScript check | Exit 0 | `/tmp/menu-search/t4-types.log` |
| Frontend security review and scan | PASS; no findings | [Security evidence](../reviews/2026-11-04-menu-search-fe-security.md) |

The plan ledger records the earlier RED runs and the pre-change baseline.
Temporary logs are local evidence; test sources and this report are committed.

## Acceptance matrix

| Acceptance | Automated coverage | Browser check |
|---|---|---|
| AC1: complete visible catalog | Catalog, hook, and search component tests | Compare open search with sidebar and account links. |
| AC2: visibility parity | Existing permission tests; hook defaults, bypasses, and settings updates | Use restricted and system accounts. |
| AC3: matching and aliases | Prefix, case, separators, parent words, and alias tests | Enter `stok`, `pembelian import`, and `forecast rm`. |
| AC4: context and duplicate targets | Settings alias merge and five RM target tests | Inspect repeated Fragrance and Import labels. |
| AC5: destination behavior | Adapter and component tests for purchase, RM, and recipe targets | Open destinations and inspect actual URL context. |
| AC6: keyboard and focus | Click, arrows, Enter, Escape, current-page selection, and shortcut tests | Inspect focus trap and focus ring visibility. |
| AC7: safe local exploration | Revocation, text-only matching, no anchors, and no navigation/preload assertions | Inspect network traffic while typing and hovering. |
| AC8: responsive layout | No automated layout claim | Inspect topbar, scrolling, wrapping, and viewport overflow. |
| AC9: lifecycle and existing shortcuts | Query reset, listener cleanup, modal/editing guards, and Ctrl+B tests | Repeat opening across sidebar states. |

## Browser checklist

The user authorized desktop and 390px browser checks on 2026-11-05.
The attempt reached the local login page, but browser control became unavailable before the feature could be inspected.
The offline plan viewer does not count as application visual evidence.

### Attempt on 2026-11-05

- Frontend: feature worktree at `http://localhost:3002`; API: unchanged main checkout at `http://localhost:3000`.
- Database: existing local development database `erp_v1`; no seed or migration ran.
- Route observed: `/login?next=%2F`; authenticated state was not confirmed.
- Account source: existing Developer seed definition; no credentials, tokens, or cookies are included in evidence.
- Initial empty `VITE_API_URL` produced a login 406; setup switched to the documented direct API origin (L053).
- A desktop viewport request did not complete; subsequent tab, inventory, and native Chrome checks also stopped responding.
- The requested viewport dimensions were not confirmed; no desktop or mobile screenshot was captured.
- Console evidence showed an extension-related hydration attribute mismatch on the login page, before feature rendering.
- Owned API and frontend processes were stopped; ports 3000 and 3002 were confirmed clear.
- Local setup logs: `/tmp/menu-search/browser-api.log`, `/tmp/menu-search/browser-web.log`, and `/tmp/menu-search/browser-web-direct.log`.
- Result: blocked. Resume the existing matrix after browser control reconnects.

The browser viewport override may need resetting after reconnection; its final state could not be inspected.

| Viewport | State | Expected result | Result |
|---|---|---|---|
| 1440×900 | Expanded sidebar, all results | Search trigger and breadcrumb remain readable. | Pending |
| 1440×900 | Collapsed sidebar | One search opens; Ctrl+B remains functional. | Pending |
| 1024×768 | Long labels and repeated titles | Parent context wraps without clipping. | Pending |
| 390×844 | Topbar and open search | Icon trigger works; dialog fits the viewport. | Pending |
| 390×844 | Long result list | Results scroll without horizontal page overflow. | Pending |
| All | Empty results | Empty message appears; Enter cannot navigate. | Pending |
| All | Keyboard close | Focus returns to the connected opener. | Pending |
| All | Loading or failed settings | Visibility follows the existing sidebar defaults. | Pending |

Record the route, account permissions, viewport, screenshot path, and result when browser checks run.
Use [Browser and UI Verification](browser-ui.md) for the evidence format.

## Limitations

Browser assertions need a running frontend and an authenticated account with suitable permissions.
No backend or shared contract changed, so their test gates and Postman updates are not applicable.
No dependency changed, so dependency audit is not applicable to this change.
