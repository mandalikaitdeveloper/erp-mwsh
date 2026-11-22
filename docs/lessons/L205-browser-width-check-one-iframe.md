# L205 — Measure a layout width in one iframe, not several

Date: 2026-11-22 · Area: tooling · Source: browser · Status: active
Keywords: iframe, viewport, responsive, width, overflow, orca, browser, refresh

## Symptom

The Orca browser CLI has no viewport command, and the split pane was 494 px wide. Six `/warehouse` iframes of different widths loaded at once: one rendered, five stayed empty. The next `orca eval` and `orca goto` calls on that tab hung, and the tab had to be closed.

## Cause

Each iframe boots the web app and calls the refresh endpoint with the same refresh cookie. The first refresh rotates the cookie, so the parallel ones fail. A long `await` inside one `orca eval` then blocked the tab.

## Rule

Measure page widths in one same-origin iframe and resize it; parallel iframes race the refresh token.

## Guard

none yet. Candidate owner: the browser check section of `frontend-testing` (next lessons fold).

## Evidence

QA finding Q9 rerun, 2026-11-22: one iframe resized from 700 px to 1440 px gave `main` `scrollWidth` equal to `clientWidth` at every width (plan ledger, row `qa | T51`).
