# L553 — A message after a save shows where the user acted

Date: 2026-12-12 · Area: frontend · Source: browser · Status: active
Keywords: banner, alert, DS-M01, scroll, section, save, in-view

## Symptom

Live QA of termin-tracking S2 saved a payment in the card `Termin Pembayaran`. The success banner rendered at the page top, above the tabs. The page stayed scrolled to the card, so the user never saw the banner.

## Cause

ui.md placed the banner in the slot of the page-level approval Alert by habit. Nobody asked where the user is when the save ends. The UI test rendered the banner alone, so it could not show the position.

## Rule

Place a status message about a save inside the section the user saved from, not at the page top.

## Guard

The banner moved into the card (588f16260) and its test asserts the card region. Guard: none yet; fold it into `frontend-design` (message channel and placement).

## Evidence

`docs/qa/2026-12-12-termin-tracking-s2.md` → Findings Q3 and live L2; `docs/modules/purchase/termin-tracking/ui.md` change a684fe9c7.
