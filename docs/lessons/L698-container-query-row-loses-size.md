# L698 — A container-query row loses its size when content above leaves in the same commit

Date: 2026-12-31 · Area: frontend · Source: execution · Status: active
Keywords: container query, @container, chrome, chromium, 0x0, useDeferredValue, disappear, browser, layout

## Symptom

The buyer picked the last missing date of a PO draft. The alert left, and every payment term row disappeared. The rows stayed
in the DOM with `display: grid` and a size of 0x0. All UI tests passed.

## Cause

Chrome 156 (Playwright build 1248) skips the layout of the `@container/terms` section when the alert above it leaves in the same
React commit as the changed row. Chrome 159 and WebKit 27.2 lay it out. The fault is in the engine; the commit order triggers it.

## Rule

Defer live content above a container query with useDeferredValue when a field change can remove it; check an older Chrome.

## Guard

None yet. jsdom has no layout, so only a browser check shows it. `PoDraftBlockers` holds the deferral and a comment.

## Evidence

Plan `docs/plans/2026-12-31-po-draft-required-fields.md`, task T2.
