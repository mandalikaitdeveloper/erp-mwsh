# CODE review r2 — Forecast RM single note popover

- Reviewed commit: `4358c794` on `bugfix/master-trash-actions`.
- Reviewer: Claude Code 2.1.322, Claude Opus 5.5, high effort, read-only.

**Verdict: REVISE**

**Summary:** The single-popover change meets the user's desktop requirements. I traced hover open and close, mouse clicks, keyboard focus, Escape, and focus preservation through the installed Radix code, and all of them work. The one medium finding is that nothing tests touch, although it is one of the stated requirements. Three low findings cover edge cases in pen input, keyboard scrolling of long notes, and focus loss. I found nothing in security, permissions, or server effects.

**Findings:**

- id: F1
  severity: medium
  rule: FQ02 / testing policy ("every bug fix is test-first"), user requirement "a touch tap can open or dismiss the same popover"
  path: `apps/web/src/features/forecast/rm/note/components/rm-note-cell.tsx:36`, `:56`; `apps/web/src/test/forecast/rm/note/components/rm-note-cell.test.tsx:54-77`
  evidence: Two separate guards make touch work, and no test covers either one. **[Certain]**
    - The `pointerType === "touch"` early return in `scheduleHover` (`:36`) has no test.
    - The `pointerType.current !== "touch"` exception in `onClick` (`:56`) has no test.
    - Scenario A: change `:56` to `if (event.detail > 0) event.preventDefault()`. A touch tap then never opens the note. Every current test still passes: the plain-text test at `:122` uses `fireEvent.click` with `detail: 0`, which takes the keyboard path.
    - Scenario B: remove the touch return at `:36`. On a tap, `pointerenter` schedules an open and the `pointerleave` after lift schedules a 150 ms close. The click opens the popover and the close timer then shuts it. No test catches this either.
    - jsdom 28.1.0 is installed and supports `PointerEvent`, so these paths can be tested.
  fix: Add one test that sends `pointerOver`, `pointerDown`, `pointerUp` and `pointerOut` with `pointerType: "touch"`, then `click` with `detail: 1`. Assert the dialog opens and is still open after 200 ms. Then send a second touch `pointerDown` and `click` on the preview and assert the dialog closes. Break each guard once to confirm the test fails (L009).

- id: F2
  severity: low
  rule: FU05 (operable by every input type the requirement covers)
  path: `apps/web/src/features/forecast/rm/note/components/rm-note-cell.tsx:56`
  evidence: A pen that cannot hover can never open the note. Apple Pencil on most iPads and many Android styluses report `pointerType: "pen"` and send no hover events. **[Likely]**
    - Event order for such a pen: `pointerenter`, then `pointerdown`, `pointerup`, `pointerleave`, then `click`.
    - `pointerenter` schedules the open after 300 ms. `pointerleave` fires right after the pen lifts, cancels that timer and schedules a close.
    - The click has `detail: 1` and the pointer type is `"pen"`, not `"touch"`, so `preventDefault()` blocks the toggle. The popover never opens.
    - The same `!== "touch"` check treats a click with no `pointerdown` before it (`pointerType.current === ""`) as a mouse click. Assistive-technology clicks can arrive this way. **[Guessing]**
  fix: Block the click only for a mouse: `if (event.detail > 0 && pointerType.current === "mouse") event.preventDefault();`. Reset `pointerType.current = ""` at the end of `onClick`. The user's rule is about desktop clicks, so this still keeps the mouse click from toggling the popover.

- id: F3
  severity: low
  rule: FU05 / DS-A (keyboard operability)
  path: `apps/web/src/features/forecast/rm/note/components/rm-note-cell.tsx:65`, `:69`
  evidence: A keyboard user can no longer scroll a long note.
    - Before this change, Radix's default open autofocus moved focus into the content (`react-focus-scope` `index.mjs:87-88`, `tabIndex: -1` at `:132`). Arrow and Page keys then scrolled the `overflow-y-auto` content.
    - Now `onOpenAutoFocus` is blocked, so focus stays on the trigger. The content is portaled to the end of `<body>`. Pressing Tab moves focus to the edit icon, which counts as focus outside and closes the popover.
    - A note can be 2000 characters (`RM_NOTE_MAX_LENGTH`). At `w-96` with `text-sm` that is about 40 lines or more, which can be taller than `--radix-popover-content-available-height`.
    - Two things soften the impact. The button's accessible name is the full text, because the truncation is visual only, so screen readers still get the whole note. The history dialog also shows the text. **[Likely]**
  fix: You can accept and document this, since the history dialog is a fallback. Or keep focus on the trigger and handle `ArrowDown`, `ArrowUp`, `PageDown` and `PageUp` in its `onKeyDown` while `open`, scrolling the content through a ref. Either way, add a row to the UIT doc.

- id: F4
  severity: low
  rule: User requirement "a hover close must not steal focus" (the reverse case: focus is lost)
  path: `apps/web/src/features/forecast/rm/note/components/rm-note-cell.tsx:66`
  evidence: Focus can fall back to `<body>` in two cases. **[Likely]**
    - Clicking inside the content (for example to select text) focuses it, because FocusScope gives it `tabIndex: -1`.
    - If the pointer then leaves, the popover closes after 150 ms. If the user presses Escape instead, it closes at once.
    - In both cases the focused node is removed. `onCloseAutoFocus` is blocked without a condition, so neither Radix's return to the trigger (`react-popover` `index.mjs:176-181`) nor the FocusScope fallback (`react-focus-scope` `index.mjs:99`) runs. Focus ends on `<body>`.
  fix: Track whether focus is inside the content with `onFocusCapture` and `onBlurCapture` on `PopoverContent`, kept in a ref. In `onCloseAutoFocus`, always call `event.preventDefault()`. If focus was inside, also call `triggerRef.current?.focus({ preventScroll: true })`. A plain hover close with focus elsewhere still leaves focus where it was.

**Coverage:**
- **Files read:**
  - the saved diff and the final `rm-note-cell.tsx` and its test
  - `components/ui/popover.tsx`
  - `docs/modules/forecast/rm-notes/ui.md` (no stale "select the preview" text is left)
  - UIT rows U-09 and U-13, the security evidence file (`Status: PASS`), and the r1 review with its dispositions
  - `.agents/prompt-review.md`, `frontend-code-review/SKILL.md`, the frontend rules (FU05, FQ02), and DESIGN.md (DS-N04, DS-N05)
  - the note schema bound (2000 characters)
- **Radix sources traced:** `react-popover` 1.1.23 (trigger toggle, non-modal close autofocus, `onInteractOutside` trigger exclusion), `react-dismissable-layer` 1.1.19 (deferred pointer-down-outside, focus outside, Escape on the top layer), and `react-focus-scope` 1.1.16 (mount and unmount autofocus).
- **Mouse:** Hover opens the popover after 300 ms. A click before or after the open is blocked (`detail > 0`), so there is no second view and no toggle. Pressing on the trigger while open is not an outside interaction (popover `:194-195`). Moving from the trigger to the content within 150 ms keeps it open. Moving from the content back to the trigger keeps it open, because `pointerleave` fires before `pointerenter`. Leaving closes it.
- **Hover focus:** Hover open does not move focus, because open autofocus is blocked. Hover close does not move focus either. The test at `:75-76` asserts this, and it would fail if either `preventDefault` were removed.
- **Keyboard:**
  - A mouse-click focus does not match `:focus-visible` in Chrome, so focus opens the popover only for keyboard focus.
  - Enter and Space send `detail: 0`, so they toggle the popover.
  - Escape closes it and focus stays on the trigger (test `:38-52`).
  - Tab to the next control closes it through focus outside, and focus stays where Tab moved it.
- **Timers:** Every path that opens or closes clears the pending timer first (`changeOpen`, `scheduleHover`, content `pointerenter`). The unmount cleanup at `:28` clears it, so `setOpen` never runs after unmount. Reading `.current` in that cleanup is intentional, and the web app has no `react-hooks` lint.
- **Touch (by trace only, see F1):** A tap opens the popover and the hover handlers ignore touch. A second tap closes it. A tap outside closes it through the deferred pointer-down-outside on `click`. Scrolling inside the content stops at the content (`onTouchMove` `stopPropagation`). iOS waits for no hover first, because the popover opens on click and not on `pointerover`.
- **Plain text:** `{text}` renders as a React text child in both the preview and the content, with no `dangerouslySetInnerHTML`. The test at `:118-127` covers it.
- **Permissions and icons:** The edit icon is still behind `!readOnly` and `<Can perm={PERMISSIONS.forecastRm.adjust}>`. The history icon, both icon tooltips, and both dialogs are unchanged. The AC5 and read-only tests are unchanged.
- **Server effects:** The diff adds no service, query, `apiFetch`, mutation or fetch. The note comes from the row data that was already loaded. Idempotency, races and N+1 do not apply.
- **Design rules:** Radix HoverCard does not support touch or keyboard open, so composing on top of `Popover` is justified. This is one use, so it stays local (AGENTS.md, coding guideline 3). No DS-N violation.

**Limitations:**
- As instructed, I ran no tests, gates or browser. I relied on the author's statement that the hover tests, focused tests and Chrome sample passed. I did not verify the full integrated checks or the restored-dump browser run, and I do not claim either.
- I traced Radix from the bundles installed in this worktree, not from runtime checks. Reading the main checkout's `node_modules` was blocked because it is outside the allowed directories, so I used the worktree copies.
- The pen event order (F2) and how assistive technology dispatches clicks are **[Likely]** and **[Guessing]** respectively. I did not test them on devices.
- I did not fill the OWASP report block row by row. The change has no server, auth or data path, so every row would be n/a.
- The UIT doc has no rows for "keyboard focus opens, Escape keeps focus" or "a second tap closes". U-09 and U-13 are still marked "Not run".

## Dispositions

- F1: Added an automated touch test for open, timer behavior, and dismissal. The restored-dump Chrome check also passed.
- F2: Allow pen taps and limit hover timers to mouse input. The new pen test failed before the fix and passed after it.
- F3: Accepted as a low risk. Keyboard focus shows the preview, and the history dialog provides the full note for keyboard reading.
- F4: Accepted as a low risk. Escape keeps focus on the trigger during keyboard use. Clicking inside the scroll area can move focus to the document when it closes.
