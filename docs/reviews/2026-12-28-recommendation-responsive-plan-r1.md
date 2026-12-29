# Responsive RM Recommendation — combined DESIGN+PLAN review 1

Reviewed commit: 24aa48b1d · Claude Code Opus · high · read-only detached review

```text
Verdict: REVISE
Reviewed commit: 24aa48b1d (matched). Stage: combined DESIGN+PLAN, round 1/2. Reviewer: Claude Opus, effort high.
Summary: Scope, selection targeting, report scope, permissions and AC-to-task mapping match staging. The plan misses the owner of two behaviors it promises (conflict refresh, state that survives a resize), leaves excluded hosts exposed, and defers two known design-policy conflicts. No high finding, 7 medium, 3 low.

Findings:
- id: F1
  severity: medium
  rule: FD05, AC17
  path: docs/plans/2026-12-28-recommendation-responsive.md T10; flow.md Selection lifecycle, last bullets
  evidence: AC17 and flow.md require a refresh of affected data after a version conflict. T10 says to reuse the existing save path. `F/recommendation/use.recommendation.ts:94-100` invalidates only in onSuccess, and `use.recommendation.test.tsx` has the test "a refused save refreshes nothing" (409 STALE_RM_WORK_ORDER, invalidate not called). After a conflict the row keeps the stale expected_version, so each retry fails until some other refetch. The hook file is in no task and outside the FE May write row (it is neither R nor A). Discontinue and Prodev share the PriorityMenu that calls it.
  fix: Decide where the refresh runs. Either add an RM-scoped onError refresh in the host, or change the hook with its test and own both files. State the effect on Discontinue and Prodev. Name the RED case.

- id: F2
  severity: medium
  rule: BR2, BR9, AC17, FD03
  path: plan T10, T14 and Codebase findings row 2
  evidence: `C/priority-controls.tsx:119-148` holds the mutation inside each menu body and passes onSuccess and onError per mutate() call. When the table swaps to cards, that component unmounts. TanStack Query then skips the per-call callbacks, so the toast, the conflict error and onDone are lost, and the new card control starts with isPending=false and accepts a second write. ui.md says to keep mutation ownership above layout switches, but the plan says to reuse this path and does not name the gap.
  fix: Have T10 lift the RM Priority mutation, pending lock and result handling to the ForecastRmList host. Assert one request, one visible result and a disabled control after a resize during the request. Apply the same rule to RecommendationMonthSheet in T15: its attempt slot is local (`recommendation-sheet.tsx:86`), so one instance must stay mounted when its trigger moves between the header and the period menu.

- id: F3
  severity: medium
  rule: BR2, AC2
  path: plan T14 Files; impact.md T6
  evidence: The plan promises that edit drafts survive a resize. `R/note/components/rm-note-cell.tsx` keeps editOpen and historyOpen in cell state and renders RmNoteDialog inside the cell; the form lives in that dialog. A desktop-to-card switch unmounts the cell and drops the open note and its text. The other row dialogs are hosted by index.tsx. No task lists the note files, and the cell is shared with Master RM and Discontinue.
  fix: Add an opt-in host-owned note edit and history path for the four groups, own the note files and tests in T14, and test an unsaved note across 1023/1024 and 767/768 px.

- id: F4
  severity: medium
  rule: BR1, AC1
  path: plan Codebase findings row 2, T12, T13, T15; README Codebase findings, Entry
  evidence: The findings name only Discontinue and Prodev as importers of shared controls and say temporary pages use another route. `C/forecast-rm-tmp-list.tsx:30,43,44` imports getRmRecommendationColumns, PlanningToolbar and RmFilterRow, and Master RM renders the last two. T12 and T13 edit those files with no opt-in. T15 edits the unit panel, tabs and sheet used by `discontinue/components/material-tab.tsx:16-20,180` and `prodev/components/recommendation/index.tsx:12-14,182`, also with no opt-in; only the superseded impact.md says to scope the panel. A direct edit changes excluded views.
  fix: List every caller in the findings. Require an explicit RM-group opt-in or a separate component in T12, T13 and T15. Name an unchanged-output assertion for Sementara, Master RM, Discontinue and Prodev.

- id: F5
  severity: medium
  rule: BR2, BR4
  path: flow.md Selection lifecycle ("On Priority success, clear all selections per index.tsx:290") and the edge "Priority success --> normal"
  evidence: At staging only the bulk menu clears the selection (`C/index.tsx:289-290`, onDone). The row menu passes no onDone (`recommendation-columns.tsx:132`). The text covers all Priority success, so a direct row or card change would wipe a five-item cross-page selection. README says to retain staging selection semantics.
  fix: Limit the clear to bulk Aksi. State that E6 row and card changes keep the selection, and add that case to T10.

- id: F6
  severity: medium
  rule: DS-B02, docs/DESIGN.md Change Process item 3
  path: plan Ownership and T20
  evidence: Change Process item 3 requires a per-case exception to be recorded in the plan and then added to the Known Deviations table. The DS-B02 exception has no task that writes `docs/DESIGN.md`. The docs row may write only D, P, the PRD and PLAN records, and the fe row forbids design policy. The next audit will read Unduh as a violation.
  fix: Add `docs/DESIGN.md` (one Known Deviations row for the four views) to T20 and to the docs May write cell. No rule text change is needed.

- id: F7
  severity: medium
  rule: DS-B01
  path: flow.md SOP decisions row 1; ui.md S1; Desktop.png of V2
  evidence: V2 shows two filled primary buttons on one page in the selected state: Aksi and Ajukan Rekomendasi (`.dock #actions` uses the primary background). DS-B01 allows one. ui.md asks for one primary finishing action, while the visual contract requires a match with V2. The SOP row defers it ("Review any visual conflict before implementation") and no task owns that review. The user authorized only DS-B02.
  fix: Ask the user in the start bundle: render Aksi as outline, or record a DS-B01 exception. Write the answer in ui.md and the visual contract.

- id: F8
  severity: low
  rule: Coding guideline 5
  path: ui.md E3; impact.md Filter and settings
  evidence: Density is listed as a setting to preserve. The shared table folder has no density control and the V2 HTML has no density text. No AC, task or test covers it.
  fix: Remove density, or define its values, storage, AC and task.

- id: F9
  severity: low
  rule: BR5
  path: ui.md E8-E9; plan T14
  evidence: The source need per month, the locked-period note and the two-month comparison exist only in tooltips (`recommendation-columns.tsx:65-77,185-189`), which touch does not open reliably. E8-E9 do not list them, so AC8 can pass while the phone view loses them.
  fix: List these values as visible text in S2 and add them to the T14 desktop comparison.

- id: F10
  severity: low
  rule: module-documentation
  path: plan T20
  evidence: `recommendation-approval/ui.md:29` documents Priority as a row-menu item. T20 updates only the new folder and the PRD, so two module docs will disagree for the four groups.
  fix: Add a short pointer in recommendation-approval/ui.md to this delta, and give T20 that path.

Coverage: Full plan, README, ui, flow, api, impact and PRD row. Staging sources: RM index, columns, priority controls, toolbar, filter row, horizon filters, planning state, use.rm, rm.queries, planning report files, report selection, note cell and dialog, DataTable, grid, pinning, order, settings, unit tabs, panel, sheet, Priority hook and errors, route, sidebar, part of the temporary list. Also the Vitest configs, relevant DESIGN rules and Known Deviations, feature-plan rules, team and QA docs. Checked and found consistent: V2 HTML SHA-256, 5/3/2 selection arithmetic and 2 WO targets, selection fingerprint, 500 limit, report column IDs, confirmed-empty print, purchase totals grants and page size 20, draft filters under the DS-G01 ERP exception, test globs, cited FE rule IDs, task dependencies.
Limitations: No tests, app or browser run. V2 was checked by hash, text search and two images (Desktop, Pin), not by interaction, so phone and tablet renders are unverified. F2 callback loss follows from TanStack Query behavior and the code; I did not reproduce it. I briefly wrote one scratch text extract of the V2 HTML outside the repository and deleted it; the worktree is unchanged.
```

## Dispositions

| Finding | Decision and evidence |
|---|---|
| F1 | Accepted. T10 owns conflict refresh in the scoped host. Retain the refused-save test of the shared hook. |
| F2 | Accepted. T10 keeps one mutation, result and lock across breakpoints. T15 retains the same monthly attempt slot. |
| F3 | Accepted. T14 owns the note files and draft regression through both breakpoints. |
| F4 | Accepted. The caller table and T12–T16 require explicit opt-in and unchanged-output checks for excluded hosts. |
| F5 | Accepted. Direct Priority edits preserve selection. Bulk success clears only the original selection when it remains current. |
| F6 | Accepted. T20 records DS-B02 for the four views under Known Deviations. No global rule changes. |
| F7 | Accepted. The user received the two styling choices. T7 requires the answer before FE hand-off. No DS-B01 exception is assumed. |
| F8 | Clarified. V2 HTML lines 1050 and 1614–1619 define Standar or Kartu and Ringkas. Lines 676–681 and 908 define compact layouts. See AC2 and T12. |
| F9 | Accepted. S2 and T14 explicitly cover values formerly available on hover. |
| F10 | Accepted. T20 links the existing approval documentation to the scoped controls. |

Candidate lessons: audit ownership of pending commands before responsive layout changes. Check temporary consumers of shared controls.
The reviewer reported a temporary extract outside the repository. The detached checkout and build checkout remained clean during review.
