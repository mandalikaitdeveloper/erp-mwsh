# CODE review branch r1 — Product Trash toolbar and tooltip

- Reviewed commit: `3db2c35d868e0da6c8a72f01c667cd3d0a2d71bf`
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.

Verdict: APPROVED
Summary: The Trash toolbar fix reaches the root cause. `FGToolbar` hides the table tools, `FGList` turns off bulk selection in Trash mode, and the shared `ListReportToolbar` keeps its default behavior for other callers. I found one low-severity cosmetic risk in the shared tooltip change and no high or medium findings.

Findings:
- id: F1
  severity: low
  rule: DS (visual consistency)
  path: apps/web/src/components/ui/tooltip.tsx:56-58
  evidence: The `border border-border` class stays on the content, but the arrow is now a plain SVG with `fill-popover` or `fill-foreground` and no stroke. The old arrow had `border-b border-r border-border`. With `variant="light"`, the bordered bubble now has a borderless arrow, so a seam can show where the arrow meets the border. `TooltipContent` is global and the diff does not list a callers check.
  fix: Check the `variant="light"` callers visually. If the seam shows, add `stroke-border` or accept it and record the choice. No new test is needed, because this is presentation only.

Coverage:
- **Files read:** all seven listed files, as diff plus current source for `list-report-toolbar.tsx`, `tooltip.tsx`, `fg-toolbar.tsx` and `index.tsx`. `fg-toolbar.test.tsx` and the security evidence file I read in full. For `fg-bulk-permissions.test.tsx` I read only the diff hunk.
- **Bug report:** root cause, fix and `Security:` section all match the diff.
- **Selection state:** `useTableReportSelection` is keyed by a query that includes `trash`, so selection should reset when Trash toggles. I did not open the hook.
- **Trash bulk and selection paths:** `index.tsx:93` forces `hasSelected` to false in Trash mode. `index.tsx:271-273` turn off multi-select and drop the controlled selection props. `fg-toolbar.tsx:55` forces `selectedCount` to 0 as a second guard.
- **Authorization:** cleanup stays behind `canDelete` (`index.tsx:143`) and restore behind `canWrite`. The backend `requirePerm` remains the authority, and this change adds no requests.
- **Tests:** the new tests assert the Trash toolbar contains only the cleanup button, and that multi-select is disabled. The permission test covers the toggle with and without `inventory:fg:delete`.
- **Integrity classes:**
  - Idempotency: n/a, there is no new POST or form.
  - Race conditions: n/a, there is no new write.
  - N+1: n/a, there are no loops or per-row calls.
- **OWASP Top 10:2025 and API Top 10:2023:** I checked every row against this diff. This is a UI-only change with no new endpoint, input, rendering of raw HTML, dependency, storage or redirect. Nothing found; Broken Access Control is covered by the permission checks above.

Limitations:
- I did not run tests, gates or the browser checks. The bug report's claims of 51 targeted tests, the gate, the build and Chromium checks at three widths are the author's evidence, and I did not verify them.
- I did not open the other callers of `TooltipContent` or `ListReportToolbar`. I relied on `showTableTools = true` as the default and on the single FG caller shown in the diff.
- I did not read the full `fg-bulk-permissions.test.tsx` beyond the changed hunk. I did not open `.agents/skills/*/references/rules.md` or `docs/DESIGN.md`, so I did not check rule IDs against them.

## Disposition

- F1 is an accepted cosmetic difference. The light tooltip has a thin border line where the arrow joins the bubble.
- The Chromium fixture confirmed that the arrow clears the label and the bubble fits at 390 pixels.
- The supplemental review covers the files and rule catalogs omitted in round 1.
