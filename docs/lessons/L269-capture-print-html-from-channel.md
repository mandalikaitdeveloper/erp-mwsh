# L269 — Capture print HTML from channel

Date: 2026-11-24 · Area: tooling · Source: browser · Status: active
Keywords: print, window.print, print-host, BroadcastChannel, orca, browser, QA, eval

## Symptom

During live QA of the candidates print, `orca eval` and `orca screenshot` on the `print-host.html` tab hung past 60 s, twice. The user had to cancel a native print dialog in the pane, and the tab still did not answer.

## Cause

The print host calls `window.print()` after `load`. In the Orca browser the print dialog blocks that tab, so page automation on it waits. The earlier RM print worked only because the eval finished before the dialog opened.

## Rule

In Orca browser QA, capture print HTML from the print-host BroadcastChannel; window.print blocks the print tab.

## Guard

none yet. The next fold adds the capture recipe to `print-report` or `frontend-testing`. The recipe: patch `BroadcastChannel.prototype.postMessage` in the ERP tab. Read the `html` of the `report` message, then close the print tab.

## Evidence

`docs/qa/2026-11-23-wo-recommendation-signature.md` BB24, BB25, BB34 evidence (print HTML captured from the channel); stopped background task of the hung eval in this session.
