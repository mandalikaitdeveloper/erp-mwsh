# CODE review r1 — Forecast RM note hover

- Reviewed commit: `89426310`.
- Reviewer: Claude Code 2.1.322, Claude Opus 5.5, high effort, read-only.

**Verdict: APPROVED**

**Summary:** The change adds a hover preview to the RM note cell. It reuses the shared `Tooltip` and `Popover`, and one `preview` state switches between them. Click, tap, Enter, Escape and focus return still work in the Radix code paths I traced. No API call, permission or data access was added. I found two low-severity issues; neither blocks the merge.

**Findings:**

- **L1 — low — FT05 / transient vs pinned state — `apps/web/src/features/forecast/rm/note/components/rm-note-cell.tsx:28-36`** **[Certain]**
  - **What happens:** While the popover is open, moving the pointer out of the note and back in still starts Radix's tooltip open logic. After the 300 ms delay, Radix calls `setOpen(true)` (`react-tooltip` `index.mjs:124-127`).
  - **Why the guard is not enough:** Because the tooltip is controlled, Radix runs its own `onChange` before your `onOpenChange` guard (`index.mjs:97-104`). That code calls `providerContext.onOpen()`, which sets `isOpenDelayedRef = false` (`index.mjs:51-55`). It also sends the document-wide `tooltip.open` event, which closes any other open tooltip. Nothing later calls `providerContext.onClose()`, because the controlled value never becomes true.
  - **Effect:** After the popover closes, the next hover on that cell opens the tooltip at once instead of after 300 ms. The second overlay never shows, so this is a small timing glitch, not a broken interaction.
  - **Fix:** Stop the tooltip's hover logic while the popover is open. On `TooltipTrigger`, add `onPointerMove={(event) => { if (preview === "popover") event.preventDefault(); }}`. Radix skips its own handler when the event is default-prevented (`index.mjs:190`).

- **L2 — low — FQ01 / testing policy ("keyboard flows") — `apps/web/src/test/forecast/rm/note/components/rm-note-cell.test.tsx:56-59`** **[Certain]**
  - **Gap:** The fix adds `onFocus={(event) => event.preventDefault()}` (`rm-note-cell.tsx:36`) so focus does not open the tooltip. No test checks this.
  - **How a regression would slip through:** After Escape, the popover moves focus back to the note button. In jsdom, `fireEvent.click` sends no `pointerdown`, so Radix's `isPointerDownRef` is false. Without the `preventDefault`, focus return would open the tooltip (`index.mjs:208-209`), and the Escape test would still pass.
  - **Context:** The bug report says Chrome checks covered Escape and focus return. It does not say the tooltip stayed closed after focus came back.
  - **Fix:** Add `expect(screen.queryByRole("tooltip")).toBeNull();` after the focus assertion on line 59. Break the `preventDefault` once and confirm the test fails (L009).

**Coverage:**
- **Event order (Radix 1.2.16 tooltip and 1.1.23 popover sources):** `TooltipTrigger` passes its handlers to `PopoverTrigger`. The tooltip's `onClick → onClose` runs before the popover's `onOpenToggle` (`react-popover` `index.mjs:94-96`).
  - With a mouse, `pointerdown` closes the tooltip first and the click then opens the popover. The `preview !== "popover"` check removes the tooltip content so it does not linger while fading out.
  - A click within 300 ms of hovering clears the pending timer through `handleClose`, so the tooltip cannot open late.
- **Escape and focus:** When only one overlay is open, Escape closes it through that overlay's dismiss handling. The non-modal popover moves focus back to the trigger, unless the user clicked outside to close it (`react-popover` `index.mjs:176-195`). A click on the trigger itself is excluded from outside-click handling, so clicking the note again closes the popover instead of reopening it.
- **Touch and pointer:** `pointermove` with `pointerType === "touch"` is ignored, so a tap goes straight to the popover. Pen hover acts like a mouse. Scrolling a container that holds the trigger closes the tooltip.
- **Data attributes:** The tooltip's `data-state` overrides the popover's on the button. `Button` has no `data-[state]` styles, so nothing changes visually.
- **Icons and permissions:** The edit icon stays behind `<Can perm={PERMISSIONS.forecastRm.adjust}>` and `!readOnly`. The history icon, its tooltip and its dialog are unchanged.
- **Plain text and styling:** Both overlays show `{text}` as a React text child, so markup in a note is not rendered. The tooltip styles cancel the base tooltip's balanced text wrapping and keep line breaks.
- **Server impact:** The diff adds no service, query, `apiFetch` call, mutation, effect or fetch. The note comes from the row data that was already loaded. Idempotency, races and N+1 do not apply because there are no writes or network calls.
- **Call sites:** I checked all three (`columns.tsx:327`, `recommendation-columns.tsx:225`, `material-columns.tsx:90`). None is inside a modal dialog, so the tooltip's scrollable content is not blocked by a scroll lock.
- **Docs and evidence:** The `ui.md` line, UIT row U-13, the security evidence file (`Status: PASS`) and the `ResizeObserver` stub with cleanup are fine.

**Limitations:**
- I did not run gates, tests or a browser, as instructed. The pass results and Chrome checks come from the bug report.
- The report mentions "one existing convention warning" without naming the file or rule. I cannot tell whether it is in a changed file, which would make it at least a should-fix under `frontend-code-review` step 5.
- U-13 is still marked "Not run" in `docs/testing/forecast-rm-notes-fe-uit.md`. The bug report's Chrome check used sample data, not the documented A1 account.
- **[Likely]** I traced Radix behavior from the installed bundles, not from runtime checks. Real browser event order (for example iOS Safari sending mouse events after a touch) could differ from my trace.

## Dispositions

- L1: Superseded by the user request for a single popover. The tooltip trigger was removed.
- L2: Superseded by the keyboard focus test for the single popover. It checks that Escape closes the popover and keeps focus.
