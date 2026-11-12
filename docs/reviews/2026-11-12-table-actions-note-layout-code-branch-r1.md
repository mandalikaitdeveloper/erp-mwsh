# CODE review branch r1 — Table actions and RM note layout

- Reviewed commit: `b66e27080bf8def5a75d6d925a7bced67b7cca6a` on `bugfix/table-actions-note-layout`.
- Reviewer: Claude Code 2.1.322, Claude Opus 5.5, high effort, read-only.
- Transport probe: Read, Grep, and Glob were available. Write and shell tools were unavailable.

## Reviewer response (English translation)

Verdict: APPROVED

Summary: The Aksi trigger shows text and a down chevron, and its column stays movable. The note preview opens the full text on click or tap. The three icon actions have tooltips and accessible names. The reviewer found no regression supported by the code.

Findings: None.

### Coverage

- The FG trigger uses an outlined `Button` with the label **Aksi** and a decorative chevron. The visible label satisfies DS-B05 without the old tooltip.
- The `actions` column definition stays last by default. `DataTableGrid` excludes the select column and pinned columns from dragging. The user requested a movable action column.
- The note preview uses `whitespace-nowrap` and `truncate`. The popover preserves line breaks, wraps long words, and scrolls within the available width and height.
- **Tambah catatan**, **Ubah catatan**, and **Riwayat catatan** use matching tooltip text and accessible names. The icons are decorative. The shared `Tooltip` supplies its provider.
- The FG accessible name includes the visible word **Aksi**, as required by WCAG 2.5.3. Existing tests cover its name. Focus restoration still uses `onCloseAutoFocus`.
- The note popover has the dialog role and the name **Catatan {rmName}**. The regression test covers Escape and focus restoration.
- The note preview exposes the full note text as its accessible name. The old focusable preview also exposed the full text, up to 2,000 characters.
- The note wrapper leaves about 112 px or more for the preview when both icons are present. The class merge resolves the button's flex, alignment, weight, and padding. Tailwind supports `wrap-anywhere`.
- The note edit permission and read-only checks stay in place. Existing tests cover both. Note history remains available. FG actions keep their permission checks and delete confirmation.
- React renders note text as plain text in both views. The `<b>x</b>` test checks both views. Opening the popover adds no request, mutation, or query. Idempotency, races, and N+1 checks do not apply.
- Module documentation and UIT cases U-09 and U-10 match the new note behavior. The FG module documentation makes no claim about an ellipsis trigger. The security evidence matches the diff.
- The bug report records a failing regression test before the fix. Browser evidence covers the presentation changes to the trigger, chevron, and tooltips.

### Limitations

- The reviewer used the supplied browser, test, and security evidence. The review session did not run these checks.
- The bug report did not clearly tie the drag check to the new text trigger. The reviewer confirmed that the reorder code runs at the column header.
- The separate Daftar RM table still uses an ellipsis. The requested scope covers Daftar Produk.
- The reviewer did not measure preview contrast. The existing primary text token supplies the color.

## Author verification

Chrome confirmed on the reviewed commit that the labeled **Aksi** column moves before **Status**. The keyboard still opens the menu after the move. This check used sample data.
