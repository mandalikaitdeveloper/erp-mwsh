# L590 — Move focus after the render that enables the target

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: focus, disabled, useEffect, render, FU05, a11y, remove, keyboard

## Symptom

Finding S2-03 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`: after "Hapus Foto" at the cap of 5, the handler focused "Tambah Foto" before the render.
The button was still disabled, so the focus fell to the body when the removed button went away.

## Cause

`focus()` ran in the event handler. The state change that enables the target takes effect only at the next render.

## Rule

Move focus in an effect after the render that enables the target; focus() on a disabled element does nothing.

## Guard

An effect in `DefectLineFields` moves the focus after the render. Two UI tests assert the focused element for 5 to 4 and 6 to 5.

## Evidence

The fix commit of CODE branch r1; RED before the fix.
