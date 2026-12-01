# Transfer UI code review — round 1

Reviewed commit: `c1bbfdac5`. Reviewer: Claude Sonnet, medium, Orca. Verdict: CHANGES REQUESTED.

- M1: Route submit errors to their first affected step. Stepper only permits returning to completed steps; forward steps are disabled. Added error routing.
- M2: Subscribe to `isDirty`, restore the dirty state when cancelling a selection change, reset after a successful draft write, and test the blocker and unload predicate.
- L1: Keep draft available once the existing draft fields are valid, as the user selected.
- L2: The write-guarded route requires transfer write permission. Keep action gating in place.
- L3: Add an unsaved-change guard on receipt. Keep the user-selected suggested quantity and its notice; the server validates it.
- L4: `Semua` is the main view and the status filter narrows it. Document that a bare URL now opens tasks.
- L5: Good and Reject always have explicit labels. Condition color applies to the selected value.
- Tests: added dirty guard coverage. Existing form tests cover cancelled changes and server field errors.

Follow-up changes need independent review.
