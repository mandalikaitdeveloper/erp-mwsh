# CODE review r3: Forecast RM single note popover

- Reviewed commit: `cbb36acc` on `bugfix/master-trash-actions` (PR #293)
- Scope: the r2 fix diff (`review-r3.diff`), the full `rm-note-cell.tsx`, and its test file. Read-only.

**Verdict: APPROVE.** F1 and F2 are closed, and no high or medium finding remains.

## Findings

**F1 (medium, r2): Closed. [Certain]**
- The new `test.each(["touch", "pen"])` test at `rm-note-cell.test.tsx:79-105` covers both guards that r2 named:
  - **Hover guard (`rm-note-cell.tsx:36`):** The test checks that no dialog appears 300 ms after `pointerOver`. If the guard is removed, a hover timer opens the dialog and the assertion at `:88` fails. This catches Scenario B earlier than r2 expected.
  - **Click guard (`rm-note-cell.tsx:56`):** If every `detail > 0` click is blocked (Scenario A), the tap never opens the popover, and `getByRole("dialog")` at `:96` throws.
- The test advances 200 ms after `pointerOut` and checks the popover is still open. This shows that no close timer runs for touch or pen.
- A second tap closes the popover (`:98-101`). Radix's trigger exclusion on interact-outside stops the outside-dismiss path from interfering. That matches the r2 trace.

**F2 (low, r2): Closed. [Certain]**
- `:56` now blocks only clicks whose last `pointerdown` was a mouse. A pen tap and a click with no `pointerdown` before it (`""`) now toggle the popover.
- `:57` resets `pointerType.current` after every click, so an old pointer type cannot affect a later click without a pointer.
- With the pen case in the shared test, the code change is guarded.

**New regression: none found.** I traced these paths **[Likely]**:
- **Mouse hover and click:** The test at `:54-77` still passes. The flow is: mouse `pointerdown` sets `"mouse"`, the click is blocked, and the type is reset. Hover open and close timers still run for mouse.
- **Keyboard:** Enter and Space send `detail: 0` and still toggle the popover. Focus-visible open and Escape are unchanged.
- **Content `onPointerLeave` (`:69`):** This handler now ignores touch and pen. A touch scroll or a pen lifting off inside the content does not close the popover. That is an improvement.
- **Behavior change (accepted, not a finding):** A pen that can hover, such as a Surface or Wacom pen, no longer opens the popover on hover. The user must tap. Once open, the popover stays open until a second tap or a tap outside. The requirement covers mouse hover on desktop, so I accept this. The UIT doc could mention it.
- **Small untested detail (informational):** No test covers the reset at `:57`. If it were removed, only an assistive-technology click with `detail > 0` that arrives right after an interrupted mouse press would be affected. I do not ask for a change.

**F3 and F4:** These are unchanged in severity. On touch and pen, the popover now closes only on a tap, so the F4 hover-close focus loss cannot happen with those inputs. Their accepted dispositions still hold.

## Coverage

- Diff lines `rm-note-cell.tsx:36`, `:56-57`, and test `:79-105`.
- The full component, including timer cleanup, `changeOpen`, the content handlers, and the open and close autofocus handlers.
- The full test file, checked for interaction with the mouse, keyboard, and plain-text tests.
- The r2 record and its dispositions.
- **Fake timers:** With fake timers, Radix's deferred `pointerdown` listener registers inside the 200 ms advance. `vi.useRealTimers()` in `finally` stops the fake timers from leaking into later tests.

## Limitations

- As instructed, I ran no tests, gate, or browser. I rely on the author's statements for these:
  - The pen test failed before the fix and passes after it.
  - The earlier Chrome check (touch, hover, keyboard, Escape) passed on the restored database.
  - The combined verification is still running.
- For Radix behavior (trigger exclusion, touch dismiss deferred to `click`, Presence unmounting at once in jsdom), I used the r2 trace and did not re-read the installed sources.
- I did not test on devices: no real pen, Apple Pencil, or assistive technology.
- I did not check the UIT doc rows (U-09, U-13, or a "second tap closes" row), because the r3 diff does not touch them.

## Author verification

- The final integrated frontend gate passed 2,609 logic tests and 10 architecture tests. The UI suite passed 1,774 tests.
- The touch test fails when either pointer guard is removed in a scratch checkout. Both guards are present in the reviewed commit.
- Chrome on a local PostgreSQL 18 restore verified hover, mouse click, keyboard focus, Escape, touch, and zero API requests from the preview. The clone contains one local test note and one scoped test account.
- Migration tests on a separate PostgreSQL 16 database returned 238 passes, 3 skips, and 2 failures. Both failures reproduced at `4e59151b` with SQLSTATE 23503 instead of 23001.
