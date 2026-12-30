# L690 — End of a derived status

Date: 2026-12-30 · Area: docs · Source: review · Status: active
Keywords: derived status, reservation, shortage, Bahan kurang, Kekurangan, finish, cancel, final state, slice, discovery

## Symptom

P1 gave a request the mark "Bahan kurang" when its reservation does not cover its need. P3 releases the reservation at the finish. So each finished request would have had the mark in the list, the filter, and the week view.

## Cause

The rule named only the states before the finish. The slice that ends the reservation came later, and nobody read the derived values again.

## Rule

For a status derived from a reservation, state what the document shows after the reservation ends.

## Guard

none yet. One example per final state for each derived value would catch it.

## Evidence

P1 BR20 and AC76 on `feature/production-request`. P3 BR23 on `feature/production-result`.
