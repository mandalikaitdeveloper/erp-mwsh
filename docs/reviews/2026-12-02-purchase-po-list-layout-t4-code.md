# CODE review T4 — purchase-po-list-layout (filter bar)

Builder: codex:gpt-6.1-terra, effort medium (Orca terminal, spec `/tmp/po-list-layout/t4-spec.md`)
Reviewer: claude:opus-5.5 (another model family than the builder)
Reviewed commit: 2c92b9c77 (T4 working tree reviewed before the commit; the commit holds exactly the reviewed files)
Verdict: APPROVED after two fix rounds

## Round 1 (first T4 diff)

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | `po-filters.tsx` restyled the Filter trigger from outside with `[&>button]:` selectors; it hid the active state and a primary-filled trigger competed with "Buat PO" (DS-B01). | Fixed: the trigger in `po-filter-dialog.tsx` is always `outline`; the count shows in the Badge. |
| F2 | low | The Filter count counted `poMonth` and `poYear` although the dialog has no period field; "Reset Semua" cleared the inline period. | Fixed: the dialog counts and resets only supplier and payment status; the period stays. Tests added in `po-filters.test.tsx`. |

## Round 2 (user screenshot: the bar is not consistent)

| Id | Finding | Disposition |
|---|---|---|
| C1 | View toggle and status radio used `min-h-11` on every device (DESIGN.md:826: 36 px desktop, 44 px touch). | Fixed: every bar control `h-9 pointer-coarse:h-11`. |
| C2 | "Per PO | Per Item" used another segmented style than the category switch. | Fixed: same group and `bg-primary text-primary-foreground` active item; icons dropped like the category switch. |
| C3 | Mixed `font-bold` and normal weight. | Fixed: `text-xs font-medium` on every bar control. |
| C4 | Search placeholder cut. | Fixed: search `flex-1`, `sm:min-w-64`. |
| C5 | Status radio taller and padded. | Fixed with C1 and C3. |

Verification on 2c92b9c77: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → 0 error (1 pre-existing F005 warn), arch 10, logic 464/4208 passed; `bun run --cwd apps/web test:ui` → 316 files / 3201 passed. Live screenshots (Haiku, Orca browser, 689 px pane): Terbuka per item and Draf show one bar, one height, one weight.

Candidate lessons: L-candidate — a filter bar change must check every control in the bar against one height and one segmented style, not only the control the user pointed at. Recorded as L370.
