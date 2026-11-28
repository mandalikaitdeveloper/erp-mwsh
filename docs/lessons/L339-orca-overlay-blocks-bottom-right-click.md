# L339 — Orca overlay blocks a bottom-right click

Date: 2026-11-28 · Area: tooling · Source: browser · Status: active
Keywords: orca, browser, click, overlay, focus, keypress, Enter, side panel, footer

## Symptom

In the Orca browser, a click on the lock side panel button "Kunci" at the bottom right sent no request; the panel stayed open.

## Cause

A floating Orca overlay covers the bottom-right corner of the page, over the side panel footer. The click landed on the overlay, not on the button.

## Rule

When an Orca browser click changes nothing, focus the button and press Enter; an overlay may cover it.

## Guard

none yet: the QA steps now focus the button and press Enter when a click changes nothing.

## Evidence

Live QA on 2026-11-28: the keyboard submit wrote the lock (`POST /api/app/item/issuance/fg/lock 200` in the API log); screenshot `.design-board/qa/item-issuance/ac10-lock-panel-qf1.png`.
