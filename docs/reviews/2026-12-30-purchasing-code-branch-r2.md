# Purchasing review · round 2

Reviewed commit: 2dedc63b86767986db0b37354dfb01eaae0163f9
Reviewer: Claude Code · Opus · high

Verdict: **REVISE**

Summary: F1–F12 are all resolved in the delta. The F1 fix adds one medium regression: section links on the PO detail page can scroll to the wrong offset. I found it by reading the code and did not reproduce it in a browser. I found no other new defect.

## Findings

- **id:** R2-F1
  - **severity:** medium
  - **rule:** FU05; `docs/plans/2026-12-30-po-detail-layout.md:20` (keep section links with the collapsible sticky header)
  - **path:** `apps/web/src/features/purchase/po/components/po-detail-navigation.tsx:115`, with `:57-60`, `:65-73`, `:118-130`; consumer `apps/web/src/components/layout/object-page.tsx:76`
  - **trigger:** Open a PO detail page with the summary expanded and unpinned. Then do one of these:
    - Click a section link such as "Riwayat".
    - Open a URL with a section hash.
    - Return from the draft editor to `#po-charges`.
  - **evidence:**
    1. `jump()` calls `setCompact(true)` and schedules `target.scrollIntoView()` in `requestAnimationFrame`.
    2. That scroll uses `scrollMarginTop: calc(var(--object-page-header-h) + 1rem)`.
    3. Before this delta, `compact` was an effect dependency. The layout effect therefore updated the variable before the frame callback.
    4. Now only the `ResizeObserver` updates it after a compact change. Browsers run `ResizeObserver` callbacks after animation-frame callbacks in the same frame.
    5. The scroll therefore uses the old expanded height while the header is already compact. The later update does not correct the scroll position.
  - **impact:**
    - The section lands too low by the height of the hidden summary, which can be up to `40dvh`. The end of the previous section fills the gap.
    - A second click lands correctly, so the same link gives two positions.
    - On the next small scroll, `sync()` can highlight the previous section when the gap exceeds its 32 px allowance. `active` also feeds `actions(active)`, so "edit draft" can return to the wrong section.
    - The editor is not affected, because its branch measures the header directly.
  - **fix:** Keep `compact` out of the main effect, so F1 stays fixed. Publish the height in a small separate layout effect:
    ```tsx
    useLayoutEffect(() => {
        const header = ref.current;
        header?.parentElement?.style.setProperty("--object-page-header-h", `${header.offsetHeight}px`);
    }, [compact]);
    ```
    Setting the variable in the `jump()` frame callback, just before `scrollIntoView`, also works. Add a regression test with `editing={false}` that checks the variable holds the compact height when `scrollIntoView` runs. Check a first click and a hash URL in Chromium.

## Round 1 dispositions

| ID | Result | Check |
|---|---|---|
| F1 | Fixed, but causes R2-F1 | A compact change no longer calls `keepFieldVisible`. The new test covers the scroll back to the top. |
| F2 | Fixed for mouse input | The pressed flag blocks scrolling until `pointerup`, `pointercancel` or `blur`. Keyboard focus still reveals the field. Listeners are removed on cleanup. |
| F3 | Fixed | The notice renders after the header (`po-form-page.tsx:152`). The 401, 403 and 404 branch still removes the form. |
| F4 | Fixed | `total > 0` with no rows shows the page message, with and without filters. |
| F5 | Fixed | Reset restores the supplied defaults. Tables without defaults still reset to `{}`. The Warehouse list gets the same correction. No current caller passes the controlled callback. |
| F6 | Fixed for the four purchasing views | The older forecast copy remains, as the disposition implies. |
| F7 | Fixed | The display-only sum is documented and tested with two units. |
| F8 | Fixed | The cited values use shared formatters. The percent sign is not duplicated, and the time is explicitly WIB. |
| F9 | Fixed | The guarded render-time comparison covers the tab and all seven filters. Search and set changes do not clear the draft. |
| F10 | Fixed | No reference to the removed code remains in `apps/web/src`. The tests now cover the active journal. |
| F11 | Fixed | The extracted fields keep the same lock, receipt, date and note conditions. `shipment === null` matches the previous `isNew`. |
| F12 | Fixed | The label is correct and the duplicate date is gone. |

## Coverage

I read all 1,712 delta lines, including tests, docs, dispositions and security evidence. I also opened the navigation, form page, data table, payment filters, shipment form, PO detail and object page files for context, plus the plan follow-up section, the review prompt, the frontend review skill and the gate protocol.

**OWASP and integrity, delta only**
- **Idempotency:** not found. Shipment submit, resend and key handling are unchanged.
- **Race conditions:** no data race found. R2-F1 is a layout timing defect.
- **N+1:** not found. No request was added.
- **A01, API1, API5:** not found. The capability guard, write gate and disabled fieldset remain.
- **API7:** n/a, no server-side fetch.
- **A02, A03, A04, API8:** n/a, no configuration, dependency or cryptography change.
- **A05:** not found. Values render as React text.
- **A06, API6:** not found. No new write path.
- **A07, API2:** not found. Lost access still removes the form.
- **A08:** not found. Display sums do not enter commands.
- **A09:** n/a, no handler or logging change.
- **A10:** not found. F3 and F4 are fixed.
- **API3, API4:** not found. DTOs, payload builders and paging are unchanged.
- **API9, API10:** n/a, no endpoint or integration change.

## Limitations

- I ran no tests, scans or browser. The passing results are the author's evidence, and the final full UI and logic run was still pending.
- The supplied browser evidence covers the editor, not section jumps on PO detail.
- The evidence does not show a touch check for F2. On touch, focus can follow `pointerup`, so the pressed flag may already be cleared. I did not file this as a finding, but one tap on a partly covered button at 390 px would settle it.
- I did not reopen the full rule catalog, `docs/DESIGN.md` or the OWASP reference this round. I used the review skill's checklist and the round 1 coverage list.

## Author disposition

**R2-F1 — accepted.** The first click left an extra 85 px gap in local Chromium.
A failing test observed the old header height during the first scroll.
Commit 0bba30722 publishes the height in a separate layout effect.
The first click, second click and direct hash now leave the same 16 px gap below the header.

**Touch follow-up — accepted.** Chromium sent a compatibility mouse event after pointer release on a 390 px viewport.
The button moved before click. One tap now adds one row. The keyboard focus test still passes.

**F4 follow-up.** The shared pager could show the range 51–50 on an expired page.
Commit 392ce395f shows an empty range and returns to the last available page on Previous.
