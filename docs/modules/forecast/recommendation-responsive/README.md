# Responsive RM Recommendation

- Status: implemented locally · Standard · option A accepted, 2026-12-28
- Owner: Forecast FE in `apps/web/src/features/forecast/{rm,recommendation}`
- Implementation baseline: `origin/staging` at `a26f39deb`. Integrated locally in `85a83e68b`.
- Design baseline: `origin/staging` at `e9a3cf334f0a8a61f8ad16cb8c590a3223528efd`
- Previous reference: `Rekomendasi-Responsif-V1/Rekomendasi-Responsif.html`, SHA-256 `1cf309ff7b7ff22fabaec9dc8ba09c4ce8819fa0683a834fefc97a3237922c4d`.

- Selected V2 reference: `Rekomendasi-Responsif-V2/Rekomendasi-Responsif-V2.html`, SHA-256 `70dc544ac34d57e871966476fbf0e566613e4473d6a64170a42401951268fa0c`.

[FE impact and draft work order](impact.md)

## Purpose

PPIC needs to see and change WO Priority while checking material requirements. The same work must remain usable across window sizes.

## Problem and impact

The current Priority badge does not accept changes. A user opens the row menu and then a submenu to set Priority.
The page separates bulk actions from reports and exposes many filter controls at once.
Success means opening Priority and choosing a value in two interactions, without a nested action menu.
Preserve every authorized operation and every data field. Compare the same group, role, period, data and stage across layouts.

## Codebase findings

Paths below use `W = apps/web/src`, `F = W/features/forecast`, `R = F/rm/components` and `A = F/recommendation/components`.
Read these paths at the baseline revision. The baseline includes PRs #1173 and #1172. The second merge leaves the RM list and approval behavior unchanged.

| Area | Evidence at staging | Consequence |
|---|---|---|
| Entry | `W/app/(application)/forecast/rm.tsx`, `W/components/layout/sidebar.config.ts:245–294`, `R/index.tsx:181–204` | Master RM shares the component. Isolate changes by group. Sementara has a separate route but reuses columns, toolbar and filter controls. Require an explicit opt-in from the group list. |
| Query | `F/rm/use.rm.ts:147–229`, `R/rm-filter-row.tsx:15–70` | Keep server paging, SKU sorting, category slugs, visibility, priority and both statuses. Preserve the month and group horizons. |
| Report selection | `W/hooks/use-table-report-selection.ts:5–25`, `W/lib/table-report-selection.ts:8–28`, `R/index.tsx:118–146,287–291` | Selection survives paging and sort. The current page only supplies WO targets for mutations. Reports receive selected item IDs. |
| Priority | `R/priority-controls.tsx:26–54,111–181`, `R/recommendation-columns.tsx:117–133,214–252` | Reuse eligibility, expected WO version, pending state, errors and mutation. Keep reset separate from Priority. |
| Table | `W/components/ui/table/data.tsx:50–59,136–165,288–331` and `data-table-grid.tsx:108–121,168–170` | The shared grid already supports pin preferences and reordering. Pinned headers stay fixed during the existing reorder gesture. |
| Month cells | `R/recommendation-columns.tsx:154–257`, `F/rm/planning-report.ts:17–29` | Each monthly series is one report column. Move each series as one column in chronological order. |
| Unit | `A/recommendation-unit-panel.tsx:162–197,208–241`, `A/recommendation-unit-actions.ts:54–76` | The unit owns totals, blockers, signer data, actions and the legacy branch. List filters cannot change these totals. |
| Navigation | `A/recommendation-sheet.tsx:305–314`, `A/recommendation-unit-tabs.tsx:9–26` | The monthly sheet is for approvers. PR #1173 removed the PO link. Purchase totals now stay inside Recommendation. |
| Purchase totals | `A/recommendation-purchase-totals-tab.tsx:9–80`, `F/recommendation/recommendation.queries.ts`, [PU1 change](https://github.com/mandalikaitdeveloper/erp-mwsh/pull/1173) | Fetch only on open for submit or approve holders. Show approved or allocated WOs in batches of 20. Keep the server summary. |
| Disclosure | `A/recommendation-draft-po-tab.tsx:26–57`, `A/recommendation-unit-tabs.tsx:9–26` | The paged total counts allocation rows. The unit totals cannot supply a distinct PO count. History loads on demand. |
| Signature | `A/recommendation-signed-dialogs.tsx:125–156` and [approval requirements](../recommendation-approval/ui.md) | Retain the actual signature preview and signed command. Never use sample names, signature values or stage transitions. |

Practice: [SAP Grid Table](https://experience.sap.com/fiori-design-web/grid-table/) supports aligned comparison of many values.
[Object Cell](https://www.sap.com/design-system/fiori-design-android/v26-4/components/list-view-cells/object-cell/usage) supports item previews.
Preserve comparison through aligned quantities and named monthly data in detail.
[Sort and Filter](https://www.sap.com/design-system/fiori-design-android/v26-4/patterns/sort-and-filter/usage) separates pending filters from applied criteria.

Practice: [TanStack Table v8 pinning](https://tanstack.com/table/v8/docs/guide/column-pinning) and [selection](https://tanstack.com/table/v8/docs/guide/row-selection) inform the state model.
[WCAG 2.2 SC 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) requires a single-pointer alternative to dragging.
Use the [project rules](../../../DESIGN.md) for controls, icons, breakpoints, localization and focus. See the local DS-B02 exception below.

## Actors and permissions

| Actor | Can | Permission key | Scope | Status |
|---|---|---|---|---|
| Reader | Read the list and available detail | `forecast:rm:read` | Authorized group and period | Existing |
| PPIC | Set Priority and submit eligible units | `forecast:rm:submit` | Versioned WO or whole unit respectively | Existing |
| WO editor | Create, change or reset an eligible WO | `forecast:rm:workorder-write` | Existing WO rules and allocation locks | Existing |
| Planner | Adjust eligible planning values and manage RM visibility | `forecast:rm:adjust` | Existing planning targets | Existing |
| Manager SC | Open monthly approval and decide eligible units | `forecast:rm:approve` | Existing approval scopes | Existing |

Keep group horizons behind `forecast:rm:horizon-settings` (`R/recommendation-horizon-filters.tsx:13–38`). Preserve run, finalize, unfinalize and PO read guards. The server remains authoritative.

## Scope

Use Responsive V2 with staging and [the approval module](../recommendation-approval/README.md).
Include only FFO (`FFO`), FP Import (`FP_IMPORT`), FP Local (`FP_LOCAL`) and Kertas Tester (`TESTER`).
Keep Master RM, Sementara, Discontinue and Prodev unchanged.
Target the existing paged list. The starting fixture has nine materials, eight WOs and three Priority WOs.
The fixture is a review example only. Never bake its data, periods or dimensions into the application.

Exclude backend, permissions, DTOs, database, queues, business calculations, report formats and unrelated screens.
Retain the ERP shell, current route, existing query cache and shared primitives.
Stop for iteration when the reference and actual data, authorization, workflow or ERP rules disagree.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Restrict the change to the agreed RM group views. | Sidebar and route above | Route consumer | Implemented |
| BR2 | Preserve one query, selection, edit context and pending operation through every breakpoint. | V2, DS-L07, FD04 | Page state | Implemented |
| BR3 | Offer direct Priority changes only for authorized, versioned WOs in an editable unit. | Priority gate above | FE and existing API | Existing eligibility |
| BR4 | Distinguish selected materials, eligible WOs and skipped selections before any bulk write. | Selection above, DS-G05 | Toolbar | Implemented |
| BR5 | Preserve all applicable columns, values, units, edits and explanations across the three views. | Column definitions above, V2 | List and detail | Implemented |
| BR6 | Keep identity and actions reachable. Move monthly series and Work Order as complete groups. Provide equivalent pin, reorder and reset actions without dragging. | V2, WCAG 2.5.7 | Table | Implemented |
| BR7 | Group CSV and Print PDF under Unduh at every width. Preserve filters, selected IDs and report fields. | Report helpers above, DS-B02 | Report controls | Implemented |
| BR8 | Keep list, unit and monthly approval scopes distinct. Enforce actual sign-off and legacy behavior. | Approval module | Existing unit controls | Existing |
| BR9 | Preserve independent grants, period settings and conditional actions. Prevent duplicate writes during resize and retries. | `R/index.tsx:227–291`, FS01, FD05 | Page and dialogs | Existing |
| BR10 | Show accurate loading, empty, failure and recovery states without inventing counts. | FU04, allocation reads above | List and panel | Implemented |
| BR11 | Keep Pembelian per WO within its unit. Preserve grant checks and the approved-or-allocated WO population. | PU1 and shared recommendation schema lines 521–541 | Panel and existing API | Existing |

## Acceptance criteria

Every case uses `/forecast/rm?group=…` unless it checks an excluded host. See the [QA evidence](../../../qa/2026-12-28-recommendation-responsive.md) for results.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given an included group, when opened, then show its name and data. All four excluded views remain unchanged. | List | Route regression |
| AC2 | BR2 | Given a selected second result, when resizing through 1024, 1023, 768 and 767 px, then preserve its ID, filter, order, detail and unsaved note. Switching to Ringkas preserves selection and data. | List | Browser |
| AC3 | BR2 | Given an unapplied filter, when cancelling, then keep the URL. Applying resets the page and invalid selections. | Filter | Router test |
| AC4 | BR3 | Given eight WOs with three Priority, when one Non-Priority WO becomes Priority, then show four of each from refreshed totals. | Row and card | Mutation fixture |
| AC5 | BR3 | Given missing submit rights, no WO, a locked unit or legacy flow, when inspecting Priority, then offer no executable change. | All layouts | Gate matrix |
| AC6 | BR4 | Given five selections with two elsewhere and one local without a WO, when setting Priority, then send only two eligible targets. | Aksi | Payload test |
| AC7 | BR4 | Given no eligible targets, when inspecting Aksi, then show the reason. Reject over 500 targets without silently splitting the request. | Aksi | Boundary tests |
| AC8 | BR5 | Given a four-month horizon across December, when inspecting detail, then match amounts, source, locks, two-month comparison, zero overrides, notes and corrections for that item. | Detail | Fixture comparison |
| AC9 | BR5 | Given a conditional reservation or supplier warning, when switching layouts, then retain it. Never substitute sample data for unavailable planning. | List | UI test |
| AC10 | BR6 | Given wide data, when scrolling horizontally, then only the center moves. After pinning, its single bottom scrollbar spans the remaining center. | Table | Visual and interaction |
| AC11 | BR6 | Given a keyboard or single-pointer user, when moving a column, then match drag results. Reject an impossible pin without losing preferences. | Table | Browser |
| AC12 | BR7 | Given five selected items across pages, when downloading, then report those five IDs. With no selection, report the entire filtered result. | Unduh | Report spy |
| AC13 | BR7 | Given a pinned monthly series, when exporting, then send its existing column ID once. Preserve the original report contents. | Unduh | Query test |
| AC14 | BR8 | Given two visible materials in an eight-WO unit, when opening submission, then preview the whole unit and current signer. Cancel sends nothing. | Panel | Dialog test |
| AC15 | BR8 | Given approver-only access, when opening monthly decisions, then retain existing actions and blockers. A submit-only user cannot approve. | Approval | Grant matrix |
| AC16 | BR8 | Given an empty confirmed unit, when no list rows exist, then keep eligible printing. Preserve legacy signatures for legacy units. | Panel | Component test |
| AC17 | BR9 | Given a pending write, when resizing or tapping twice, then dispatch once. On version conflict, show recovery and refresh before retry. | All layouts | Deferred mutation |
| AC18 | BR9 | Given adjust rights without group setting rights, when editing an item horizon, then the shared horizon stays read-only. | Settings | Permission test |
| AC19 | BR10 | Given a failed allocation read, when opening Rincian PO, then show retry. Display zero only after a successful empty response. | Panel | Query states |
| AC20 | BR10 | Given a failed list read, when retrying, then keep criteria. Distinguish no matches from no data and from a failed request. | List | Query states |
| AC21 | BR11 | Given 21 eligible WOs, when opening totals, then show 20 and the unit summary. Load one more without doubling the summary. | Pembelian per WO | Query test |
| AC22 | BR11 | Given read-only access without submit or approve, when opening the panel, then omit the trigger and the totals request. | Panel | Permission test |
| AC23 | BR4 | Given only off-page selections, when viewing the toolbar, then explain disabled Aksi. Keep authorized selected downloads available. | Selection | UI test |
| AC24 | BR4 | Given five selections, when removing one in review, then retain four. X on the toolbar clears all pages. | Selection | UI test |
| AC25 | BR6 | Pin each monthly series or the Work Order group as a unit on either side. Preserve order through resize and reset. | Table | Browser |
| AC26 | BR8 | Given an approver, when opening Persetujuan, then show monthly units and existing actions. Preserve unit navigation. | Monthly sheet | Grant matrix |

QA scope: black-box AC1–AC26 and white-box BR1–BR11 after implementation.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Wrong permission | Use WO edit rights to set Priority | No mutation without submit authority. Keep server denial handling. | FS01 | AC5 | PASS |
| AB2 | Duplicate change | Resize during a pending Priority request and repeat | One write and one result. No optimistic success after a conflict. | FD05 | AC17 | PASS |
| AB3 | Stale selection | Switch group, period or account before export | The old IDs cannot enter the new report. | FD04 | Report regression | PASS |
| AB4 | Signed action | Attempt approval from an ineligible session | Preserve act-as restrictions, stale-read guards and blockers. | FS01 | AC15 | PASS |
| AB5 | Export injection | Supply an unsupported display key or untrusted note | Preserve the report allowlist and existing output escaping. | FS03 | AC13 | PASS |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User, direct Priority goal |
| C2 | Actors and permissions | Clear | Existing module permission matrix and gates |
| C3 | Scope and non-goals | Clear | Four included and four excluded views |
| C4 | Rules and examples | Clear | Staging targeting and group pinning. See AC6, AC12–13 and AC23–25 |
| C5 | Data and lifecycle | Clear | Existing approval flow. No new data ownership or deletion |
| C6 | States and transitions | Clear | Existing action policy and legacy fallback |
| C7 | UX and list mode | Clear | Existing paged list. User selected V2 option A |
| C8 | Edge and abuse | Clear | AC5, AC7, AC17 and AB1–AB5 |
| C9 | Integrations and jobs | N/A | No changes to integrations or jobs |
| C10 | Non-functional limits | Clear | Current report guards and 500-WO contract limit |
| C11 | Impact | Clear | Scope shared hosts explicitly. Verify AC1 and AC25 |
| C12 | Terminology | Clear | Existing column labels and the V2 candidate |
| C13 | Completion signal | Clear | AC1–AC26 and matched screenshots at the breakpoint edges |

## Clarifications

### Session 2026-12-28

- Reference → Responsive V2, option A. V1 is historical. Use the latest staging baseline. Iterate before accepting any difference.
- Delivery → Frontend only. No execution, push, issues or milestones during planning.
- Owners → Kujangga holds SA, ARC, FE and QA. BE is out of scope.
- Run → Inline Codex. The user chose this session for FE after approval.
- Reviews → Claude Opus high, maximum two rounds each for combined DESIGN+PLAN and whole-branch CODE.

### Responsive V3 follow-up

Use [the V3 UI wording and access rules](ui.md#v3-wording-and-action-scope) for the four RM groups.
Persetujuan stays beside the period on all screens. Pembelian per WO uses the existing purchase totals. Ajukan keeps its unit scope.
Retain the V2 selection model and report order. The original decisions follow for reference.

### Responsive V2 review

- Q1. Limit the rollout to the four groups above. Apply no global table or shell changes.
- Q2. Keep staging destinations, grants, signed actions and blockers. Expose Persetujuan Bulan to approvers through the desktop toolbar or mobile period menu.
  Open the existing monthly sheet. Preserve the production unit links.
  Expand Total Pembelian within its unit for submit or approve holders. Load approved or allocated WOs on demand.
- Q3. The user chose option A on 2026-12-28. Retain staging selection semantics under both options.
- Q4. The user authorized a local DS-B02 exception for the four views at all widths.
  Place Unduh before the rightmost settings gear in the normal toolbar. Keep CSV and Print PDF eligibility, fields, ordering and content.
  Keep the staging sequence for other fields when pinning. Ignore saved pins on fixed anchors. Respect explicit ordering and visibility.
- Selection styling. In selection mode, keep Aksi and the eligible Ajukan Rekomendasi solid blue at every width. Preserve their positions, permissions and behavior. The user authorized this DS-B01 exception only for the four included groups.
- Q5. Pin Needs Buy, Sales History and Open PO by series only. Keep each existing column ID and chronological order.

### Selection decision

V2 opens on page two. The demo uses five rows per page to show two pages with nine materials.
Keep production paging unchanged. Preserve selected IDs through paging, sorting and resizing. Clear stale selections when the actor, group, period or filters change.

- Show the page split below the selected total. Keep the breakdown visible before users open a menu.
- Tap the count to review selections, remove one or open its page. Select-page affects the active page only.
- Reuse selected IDs. Keep display labels separate from action targets. Never submit cached off-page WO versions.
- Invalidate page links after sorting or page-size changes. Offer a page link only for known current positions.
- Show two Priority targets among three current selections. One has no WO. Two other selections belong to another page.
- Check the active page and grants independently for horizon, visibility, reset and legacy actions. Keep all eligible commands.
- Send five selected IDs for reports. Use the full filtered result when the selection is empty.

## Ready

Ready: 2026-12-28, user. The user chose V2 option A and requested the implementation plan. Execution requires separate approval.

SA hand-off to ARC (Kujangga, inline as requested). SA executor = Codex GPT-6.
Self-review SA passed. Each BR maps to an AC. The UI and acceptance tables cover negative cases, boundaries and data sources.
Open items for ARC: none. The approved reference governs visual checks. Stop before push.

## Open questions

None. Stop for a user review if a production constraint requires a visible departure from V2.
