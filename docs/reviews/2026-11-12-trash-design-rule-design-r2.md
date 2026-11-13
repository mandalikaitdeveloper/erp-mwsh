# DESIGN review r2 — Trash view actions

- Reviewed commit: `01e9e21be1c87d0902941e82dcb6ab30ae642c75`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.

Verdict: APPROVED

Summary: The r1 findings F1 to F5 are closed in the committed text. I found no new concrete contradiction between DS-B02, DS-B04, DS-B06, `DESIGN.md`, `design.rules.json`, and the skill references. I list two optional observations as low-severity notes.

Findings:
- **F1 closed.** DS-B02 and DS-B04 now defer to DS-B06 for Trash.
  - `DESIGN.md` and both `design.rules.json` messages carry the pointer. The DS-B02 message uses "on the right of the active list".
  - `list-and-table.md` follows the same pattern. Line 23 points to Trash views. The tools line reads "active-list tools". The column-settings line reads "active-list column settings". The visibility line reads "available … actions".
  - The `frontend-design/SKILL.md` checklist splits into an active-list item and a Trash item, which matches L126.
- **F2 closed.** "Active list" now names the non-Trash list in DS-B06, in the JSON, and in `data-table.md`. The ambiguous "active view" is gone.
- **F3 closed.** DS-B06 places "Kosongkan Sampah" on the right of the toolbar. `data-table.md` names the `trashAction` slot. The divider line applies only "when it shares the toolbar", which matches `showTableTools=false` rendering no divider.
- **F4 closed.**
  - DS-B06, the JSON, and both references now say to clear selection when the view switches.
  - `data-table.md` uses "supported and permitted", which matches DS-B06.
  - The instruction to include the `trash` filter in the `useTableReportSelection` query fits the hook. Callers build `query` from `table.queryParams`, so a `trash` param flows in unless the caller filters it out.
- **F5 closed.** The `data-table.md` contents list has separate "Table toolbar" and "Trash views" entries. Both headings exist at lines 74 and 81.
- **N1 (low, optional).** DS-B06 says "Hide … routine reload", while the Trash views reference keeps "retry on load failure". These are consistent, because one is routine and the other is error-only. An implementer could still read the retry as a reload button. The text is clear enough as written.
- **N2 (low, optional).** The DS-B06 JSON message ends with "regardless of saved column preferences for the active list". `DESIGN.md` has the same text. The `tableId` mechanism that makes this work appears only in `data-table.md`. This is fine for a review-only rule.

Coverage:
- Read the r1 record and its dispositions in full, and the whole saved diff (six files).
- Cross-checked DS-B02, DS-B04, and DS-B06 across `DESIGN.md`, the JSON, `list-and-table.md`, `data-table.md`, and the `frontend-design` checklist for wording and term consistency.
- Grepped `useTableReportSelection` to check the query-filter claim. Grepped the `data-table.md` headings to confirm F5.

Limitations:
- Read-only review. I ran no tests or gates and did not validate the JSON syntax or that `.design-config.ts` parses the new DS-B06 entry.
- I read the diff and a few grep hits. I did not re-open full files or check existing Trash screens against DS-B06.
- I did not re-verify `ListReportToolbar` behavior beyond what r1 recorded.

## Disposition

- F1 through F5 are closed.
- N1 and N2 are informational. The design rule defines behavior. The UI reference gives the implementation.
