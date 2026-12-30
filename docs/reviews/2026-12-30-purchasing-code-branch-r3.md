# Purchasing review · round 3

Reviewed commit: 129742a8535a004b492cca2d51e61d4b09b0c867
Reviewer: Claude Code · Opus · high

**Verdict: APPROVED**

Reviewed commit: `129742a8535a004b492cca2d51e61d4b09b0c867` · CODE round 3 · delta from `2dedc63b8`

**Summary:** R2-F1 and both follow-ups (touch focus, expired pager) are fixed at the cause. I found no new defect in the delta and no high-severity issue outside it. This comes from reading the code; I ran nothing.

## Findings

None.

## Checks

| Item | Result | Basis |
|---|---|---|
| **R2-F1**, first jump offset (FU05) | Fixed | `po-detail-navigation.tsx:37-39` publishes the height in a layout effect when `compact` changes. It is declared before the hash effect at `:149`, so a direct hash also gets a published height. On a jump, the compact height is set before the frame callback scrolls. |
| **Round 1 F1**, no scroll jump when the header changes density | Still fixed | `compact` is not a dependency of the main effect (`:125`). The new effect only sets the CSS variable and never calls `keepFieldVisible`. |
| **Other header height changes** | Covered | The `ResizeObserver` still publishes them (`:70-78`), including pin, extra facts and wrapping. |
| **Touch focus** | Fixed | The compatibility `mousedown` sets the pressed flag again before focus, and `mouseup` clears it (`:83-84`). Keyboard focus still reveals the field. Cleanup removes both listeners with matching capture flags (`:117-118`). |
| **Expired pager** | Fixed | The range shows `0-0`, the page shows `—`, and Previous goes to the last available page (`data-table-pagination.tsx:40-42`, `:91`, `:111`). First still works, and Next and Last stay disabled. |
| **Other pager users** | No regression found | `listPageCount` never returns less than 1, so page 1 is never expired. For valid pages, the range and the Previous target are unchanged. |
| **New tests** | Meaningful | They check the height at the moment of the first scroll, the touch event order, and the expired range with its Previous target. |

## Coverage

I read all 299 delta lines, including the round 2 record, its dispositions and the security evidence. I also read:
- **Code:** both changed components and their tests in full, `object-page.tsx`, the relevant part of `data.tsx`, the four direct pager call sites, and the shared page-count helpers.
- **Rules:** the plan, including the follow-up section, the review prompt, the frontend review skill, the gate protocol, the frontend rule catalog and the OWASP reference.

**OWASP and integrity, delta only**
- **Idempotency:** n/a, no write command changed.
- **Race conditions:** not found. I checked the order of the layout effect, frame callback and observer.
- **N+1:** not found, no request added.
- **A01, API1, API5, API7:** not found. No access check, route or outbound fetch changed.
- **A02, API8:** n/a, no configuration change.
- **A03:** n/a, no dependency change.
- **A04:** n/a, no cryptography or token change.
- **A05:** not found. The CSS value is a measured number, and the pager renders React text.
- **A06, API6:** not found, no new business flow.
- **A07, API2:** n/a, no authentication change.
- **A08:** not found, no stored or submitted data changed.
- **A09:** n/a, no logging or handler change.
- **A10:** not found. The expired page now has a clear state and a way back.
- **API3:** n/a, no DTO change.
- **API4:** not found. The list window cap is unchanged, and Previous stays within it.
- **API9, API10:** n/a, no endpoint or integration change.

## Limitations

- Test, scan and browser results are your evidence; I did not reproduce them.
- The full UI suite was still rerunning. This approval does not replace that result, so confirm it passes before finishing.
- The touch evidence is from Chromium at 390 px. Safari on iOS and physical devices are untested.
- The plan's follow-up section has no ledger rows for R4–R6 yet. Add them with the final UI result; ledger-only rows do not invalidate this review.
