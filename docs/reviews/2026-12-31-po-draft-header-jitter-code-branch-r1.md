# PO detail header CODE review, round 1

Reviewer: Claude Sonnet, high. Reviewed commit: `d9a05465ec`.
Verdict: CHANGES REQUESTED.

- Medium: The CSS fix had no automatic regression test. Disposition: the browser fixture verifies scroll anchoring; new component tests cover short and long scroll ranges. A jsdom class assertion would not verify browser scrolling.
- Medium: A short page may clamp scroll to zero when the header shrinks. Disposition: reproduced in Chrome. The header now stays expanded when the remaining scroll range is insufficient. A focused test failed before the change and passes after it.
- Low: Disabling anchoring across the PO detail can shift the reading position when content loads above it. Disposition: accepted as a residual risk. The change is limited to PO detail.
- Low: The draft edit page also uses the navigation component. Disposition: the supplied recording shows the detail page. The editor's separate anchoring behavior remains outside this fix.
