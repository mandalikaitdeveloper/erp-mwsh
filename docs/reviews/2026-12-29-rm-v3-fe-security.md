# Frontend security review of responsive RM V3

Scope: apps/web/src/features/forecast, apps/web/src/components/ui/table, apps/web/src/test/forecast
Skill: frontend-security-review
Findings: No open findings in the presentation delta.
Remediation: None required.
Re-review: Checked the changes from 8f5fca2be for both responsive and shared hosts.
Status: PASS

- Access. The approval trigger still needs forecast:rm:approve. The units route checks this grant before it reads data.
  Detail retains the destination read grant. Alokasi WO retains the submit or approve requirement.
  Period commands retain separate grants. The new labels do not determine eligibility.
- Integrity. Pilih Semua reuses the current loaded rows. Batalkan clears local selections and their verification results.
  Approval uses the existing qualifying rows or the existing month-wide preview. Signed attempt slots and confirmation steps remain unchanged.
  Priority writes retain the WO version. Hapus Forecast uses the original item IDs and period.
- Reports. Both downloads keep the selected IDs, report order and visibility checks. No CSV or print renderer changed.
- Rendering. React escapes text from rows, makers and blockers. No new HTML injection, navigation target or storage.
- Environment. No changes to authentication, tokens, service clients, backend code or dependency versions.
  Local browser checks used a disposable database and synthetic roles. No business transaction was submitted.

## Center scrolling follow-up

Scope: apps/web/src/components/ui/table, apps/web/src/test/components/table
Skill: frontend-security-review
Findings: No open findings.
Remediation: None required.
Re-review: Compared the input handling against f29ab8cbf. Only the responsive RM table opts into center pins.
Status: PASS

- Wheel and pointer offsets affect only the local scroll box. The handlers accept no dropped data and dispatch no commands.
- Pointer panning excludes headers, pinned cells and interactive controls. Vertical input and browser zoom remain available.
- The effect removes its listeners when the grid unmounts or loses overflow. No new permission, storage, endpoint or dependency.

## Vertical wheel input over center columns

Scope: apps/web/src/components/ui/table, apps/web/src/test/components/table
Skill: frontend-security-review
Findings: No open findings.
Remediation: None required.
Re-review: Compared the wheel delta and target checks against e1cb4bff9. The handler still changes only the local grid offset.
Status: PASS

Only unpinned headers and cells in the active grid convert vertical wheel input. The event target must belong to the grid.
The handler leaves browser zoom and the outward vertical gesture at either boundary available.
The change adds no API request, data mutation, permission, storage or navigation.

## Center wheel motion

Scope: apps/web/src/components/ui/table, apps/web/src/test/components/table
Skill: frontend-security-review
Findings: No open findings.
Remediation: None required.
Re-review: Compared the motion and gesture handling against 299b1ceae. Each animation uses the grid's bounded local offset.
Status: PASS

The effect cancels its frame and removes input listeners on cleanup. Reduced motion bypasses animation.
The changes add no server interaction, storage, navigation, permission or data exposure.

## Desktop Work Order group

Scope: apps/web/src/features/forecast/rm/components, apps/web/src/components/ui/table, apps/web/src/test/forecast/rm
Skill: frontend-security-review
Findings: No open findings.
Remediation: None required.
Re-review: Checked the grouped grid and report projection against 48a543ba1.
Status: PASS

- The group reuses the four existing cell renderers. Creation, review and versioned priority writes retain their existing checks.
- The shared projection expands only declared fields. Each field still respects saved report visibility and the existing planning schema allowlist.
- The detail sheet keeps the individual fields. React escapes the correction reason and approval messages.
- No new endpoint, mutation, storage key, navigation, signature or permission.
