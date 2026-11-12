# DESIGN review r1 — Trash view actions

- Reviewed commit: `d91783fa64746786de8388b3b3c7e194c3aabca1`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.

Verdict: REVISE

Summary: DS-B06 matches the user's policy, and the catalog, DESIGN.md, JSON and skill references mostly agree. The toolbar guidance (`showTableTools={!isTrashMode}`) also fits `ListReportToolbar`. Two existing rules still conflict with DS-B06 (DS-B04 and the unscoped lines in `list-and-table.md`). One DS-B06 sentence is ambiguous, and there are three smaller gaps.

Findings:
- id: F1
  severity: medium
  rule: DS-B04, DS-B02, DS-B06
  path: docs/DESIGN.md:637-639; .agents/skills/frontend-design/references/list-and-table.md:49-51; docs/design.rules.json (DS-B04 and DS-B02 messages)
  evidence: DS-B04 says "Keep create, add, delete, and the main action visible in page and table toolbars". `list-and-table.md:51` says "Keep the main action and any create, add, or delete action visible". DS-B06 says "Hide create, import, sync…". The commit changed line 46 to "active-list tools" but left lines 49-51 unscoped. Line 49 says "Keep column settings in the same toolbar", while DS-B06 hides column settings in Trash. DS-B02 also still says "Table actions sit in one toolbar" with reload, column settings and export, and never mentions the Trash exception. A reviewer applying DS-B04 to a Trash screen gets the opposite answer from DS-B06. The author's own checklist says to align or change both rules in one commit (`frontend-design/SKILL.md:135-139`, L126).
  fix: Add "Except in a Trash view (DS-B06)" to DS-B02 and DS-B04, in `DESIGN.md`, the JSON messages and `list-and-table.md`. Scope lines 49-51 of `list-and-table.md` to the active list, or add the same exception to them.

- id: F2
  severity: medium
  rule: DS-B06
  path: docs/DESIGN.md:649; docs/design.rules.json (DS-B06 message, last sentence)
  evidence: "Keep row actions visible regardless of saved column preferences for the active view." "Active view" can mean the current view (Trash) or the non-Trash list. The skill text means the second, because it asks for distinct `tableId` values so that preferences saved in the active list do not hide the Trash action column (`data-table.md:86`). The JSON says "active-view column preferences", which also reads two ways. Elsewhere the diff uses "active list". This breaks the one-term-one-meaning standard.
  fix: Reword to "Keep row actions visible even when the user saved column preferences for the active list." Use the same term in the JSON.

- id: F3
  severity: low
  rule: DS-B06
  path: docs/DESIGN.md:645; .agents/skills/frontend-design/references/list-and-table.md:56-63
  evidence: The diff removes the old placement rule ("place permanent trash cleanup after the tools, with a divider"). DS-B06 requires "Kosongkan Sampah" but does not say where it goes. It also does not say how the user enters or leaves Trash, beyond "view navigation". `ListReportToolbar` has a separate `trashAction` slot, shown in a "Aksi Sampah" group. With `showTableTools=false` it renders without the divider (`list-report-toolbar.tsx:123-127`). The Trash guidance never mentions that slot. Two implementers could place the button differently.
  fix: Add one line to the Trash views section, for example: "Place 'Kosongkan Sampah' in the toolbar's right group (`trashAction`)."

- id: F4
  severity: low
  rule: DS-B06
  path: .agents/skills/frontend-ui/references/data-table.md:87
  evidence: "Disable multi-select when the user has no bulk Trash action. Omit selection props and selected reports in that view." The rule never says what happens to selection made in the active list when the user switches views. `rowSelection` is controlled by the feature, and `DataTable` remounts on `tableId` (`data.tsx:84-86`). `ListReportToolbar` shows "N terpilih" and `selectedActions` whenever `selectedCount > 0`. A stale active-list selection could therefore appear in Trash. The doc says "supported" in DS-B06 but not here.
  fix: Add "Clear the row selection when the view switches." Add "supported and permitted" to the same line, so it matches DS-B06.

- id: F5
  severity: low
  rule: -
  path: .agents/skills/frontend-ui/references/data-table.md:13
  evidence: The contents list now has one entry, "Table toolbar and Trash views". The file has two separate headings, "Table toolbar" (line 73) and "Trash views" (line 80).
  fix: Use two contents entries, or merge the sections.

Coverage:
- Diff: all six changed files, read in full from the saved diff.
- Opened at the changed sections: `list-and-table.md:25-75`, `data-table.md:55-99`, `DESIGN.md:615-654`, `frontend-design/SKILL.md:135-159`.
- Policy check: DS-B06 text, the JSON message, the skill Trash views and the checklist were compared against the requested policy. Hiding the ordinary tools, keeping cleanup and row actions by permission, and gating selection on available bulk actions are all covered.
- Code check: `list-report-toolbar.tsx` was read in full. `showTableTools=false` hides reload, column settings, Ekspor and the "Lainnya"/`manageData` popover (the create, import and sync path), and keeps `trashAction`. `data.tsx:84-86` and `:330-358` were checked: `DataTable` is keyed by `tableId`, and `renderToolbar` replaces the default settings row. The skill claims match this code.
- Cross-references: grep for DS-B02, DS-B04, "Pilih aksi" and "Trash" across `.agents/skills` and the design docs. "Pilih aksi" matches DS-G04 and `list-and-table.md:75`. The relative links and anchors are valid.
- Not applicable: the OWASP block is for code and this change has no application code, so I did not fill it.

Limitations:
- Read-only, no commands run. I did not verify the author's claim that `.design-config.ts` parses the catalog.
- I did not check whether the existing Trash screens in the working tree follow DS-B06. That was out of scope.
- I did not open `docs/DESIGN.md` outside the Actions section, and `design.rules.json` only through grep and the diff, so I could not check its JSON syntax or neighboring entries.
- I did not check `frontend-dev-flow/references/rules.md` or other catalogs for a competing Trash rule. The grep for "Trash" found none in `.agents/skills`.

## Disposition

- F1 accepted. DS-B02 and DS-B04 now point to DS-B06 for Trash.
- F2 accepted. The rule and references use “active list” for the non-Trash list.
- F3 accepted. The rule places cleanup on the right. The UI reference names the shared toolbar slot.
- F4 accepted. The rule clears selection on view changes. The UI reference identifies the query filter.
- F5 accepted. The contents lists the two headings separately.
