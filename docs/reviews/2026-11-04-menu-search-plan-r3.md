# Menu search PLAN review — round 2

Date: 2026-11-04
Reviewed commit: `95ceffb4b77456e0bd97ceb237e8cd303545cb3d`
Reviewer: Claude Code 2.1.310, `opus` resolved to `claude-opus-5-5`, effort `high`
Author: Codex, OpenAI family
Session: `35d5eb5f-6e2f-42e0-8638-4b20ab929ba3`
Transport: CLI with only Read, Grep, and Glob; no MCP tools.

## Full reviewer response

Verdict: APPROVED
Summary: The revised plan at commit `95ceffb4` resolves all seven round-1 findings (F1 medium, F2–F7 low), and the fixes introduce no regression in scope, task order, ownership, or acceptance mapping. No high or medium finding remains open. This approval covers only commit `95ceffb4b77456e0bd97ceb237e8cd303545cb3d`.

Findings:
None.

Coverage:
- **F1 (closed):** Results are now `CommandItem` selections, never anchors or router links. Router navigation runs only from the accepted selection handler, and hovering or arrowing through results never preloads a destination (plan lines 54–56). The fix holds against the router's `defaultPreload: 'intent'` (`apps/web/src/router.tsx:36`), because only links preload. T3 now asserts that results are not anchors and that hover and arrow movement trigger neither navigation nor preloading (line 151). AC7 now also covers result exploration (line 139). L073 is written and indexed (`docs/lessons/README.md:92`).
- **F2 (closed):** The plan now orders the checks: a shortcut inside the open search dialog is handled first, with `preventDefault` and focus kept in the input. A1 then applies only to events outside the dialog, and a second dialog never opens (lines 80–81). T4 adds the matching test (line 152). Ctrl+B behavior is unchanged.
- **F3 (closed):** Matching now uses word prefixes (line 59), with the "po"/"import" example stated (line 60). I re-checked the sidebar titles: with prefix matching, "po" matches only "Approval PO", "Jenis Biaya PO", and the purchase alias. FP Import, Import Stok FG, and Import Stok RM no longer match. Punctuation-wrapped terms still work, because normalization splits "(FG)" and "(BARDAT)" into plain words. T2 pins the "po" result set (line 150). AC3 is reworded (line 135).
- **F4 (closed):** The visibility hook now mounts in the always-mounted topbar search component, outside the dialog content. Its query arguments do not depend on dialog state or search text (lines 34–35). `Topbar` renders unconditionally in `route.tsx:144`, and `SidebarNav` already observes the same query keys, so no new request is introduced. T3 asserts stable hook arguments (line 151).
- **F5 (closed):** The query is cleared in the opening event handler, not through an effect (line 71). FT05 is added to T3's rules.
- **F6 (closed):** The primitive close button is disabled and a local `DialogClose` with a `Button` labelled "Tutup" replaces it (line 72). `DialogClose` is exported from `dialog.tsx:173`, and no shared primitive changes.
- **F7 (closed):** "forecast rm" stays as an explicit alias on the parent (line 64). `filterSidebarItems` copies the item with `...item` when it renames the parent to "Rekomendasi" (`sidebar.config.ts:718-726`), so the alias survives the rename. T2 tests the active and loading cases (line 150). The plan spells the label "Rekomendasi", which matches the UI. The review record's disposition table writes "Recomendasi", but its line 116 already gives the correct spelling.
- **Regression checks:** Task dependencies (T1→T2→T3→T4→T5), file ownership, and the single fe track are unchanged. Each AC still maps to a task. Execution mode stays `PENDING`. The new ledger rows record the R1 verdict and the board-preview limitation accurately.
- **Files read:**
  - `/tmp/menu-search/plan-fixes-r2.diff` (complete).
  - Plan lines 29–88 and 129–160, which confirm that the committed text matches the diff.
  - `docs/reviews/2026-11-04-menu-search-plan-r2.md` (complete).
  - `docs/lessons/L073-menu-search-preload.md` (complete).
  - The `dialog.tsx` export list.
- **Checklists applied to the fixes:**
  - `frontend-code-review`: high-miss rows FT04/FT05, FT08, FU01, FU05, FD06/FQ07, and the "Also check" component-isolation and DRY items.
  - `frontend-security-review`: §1 authorization, §5 rendering, §6 redirects, §8 FS11. Results navigate only to configured internal targets, and query text never reaches the URL or `navigate`.
  - `frontend-auth`: Checklist B and Checklist C sidebar-filter items. No permission key or gate changes; the shared `filterSidebarGroups` path stays the only visibility source.
- **OWASP:** The coverage from round 1 stays valid for everything the fixes did not touch. The N+1 and API4 rows that were found through F1 and F4 are now addressed in the plan.

Limitations: I could not run git, so I did not check that the commit hash matches the working tree. Instead, I confirmed that the plan text I read matches the supplied diff. Because this is the PLAN stage, the fixes exist only as plan requirements and planned tests; they have no implementation or test evidence yet. Per instructions, I ran no tests or gates. The F2 claim that Ctrl+K moves focus to the browser's address or search bar is still marked [Likely], because I did not test it in a browser. I did not read the `references/` files of the three skills beyond their `SKILL.md` checklists.

## Final binding

| Scope | Review round | Reviewed commit | Later changes |
|---|---|---|---|
| Menu search plan | 2 | `95ceffb4b77456e0bd97ceb237e8cd303545cb3d` | Review records and ledger rows only; approval remains valid under prompt-review rule 4. |

All F1–F7 findings are closed. User plan approval and execution mode remain pending.
The initial plan header describes its pre-review state; the latest ledger row records reviewer approval.
No production code, application tests, or build ran during planning.

Lessons: L073 records the review finding. L004 governs the first launch failure.
The file-preview inspection was blocked by browser policy; no workaround was attempted.
No additional lesson duplicates that explicit platform restriction.

## Historical lesson identifiers after main sync

The reviewer reply above retains its original identifiers and lesson counts.
For menu search records, L073 is now L078, L074 is L079, and L075 is L080.
The existing main lessons retain L073–L075. L076 and L077 are unchanged.
