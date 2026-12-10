# L472 — The attempt slot owner stays mounted

Date: 2026-12-04 · Area: frontend · Source: review · Status: active
Keywords: slot, uncertain, FS12, DS-M07, dialog, reopen, refetch error, unmount, entry button, use-command-attempt-slot

## Symptom

The PLAN reviewer found F1 (high). The decision dialog had to show an uncertain attempt again after a close. The page removes the dialog when a reload fails, and it hides the open button when no lot has HOLD. A lost decision of the whole HOLD then had no way back.

## Cause

The plan tested the dialog with its `open` property. It did not ask which component owns the slot, or what shows the entry when the data that enables it is gone.

## Rule

Keep the attempt slot of a write in a component that stays mounted when the data hides or fails.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/frontend-forms/SKILL.md`, beside L307. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md` finding F1. The fix is plan note N10 and cases T24.17–T24.19.

2026-12-04, PLAN review r2: findings F2 and F23. The outcome layer releases the slot on success and on acknowledge. A recovery state after them needs its own owner on the page. Name the slot owner of every write of the plan, and test "Periksa Data" when the data changed.

2026-12-04, PLAN review r3: findings F6 and F7. Offer "Kirim Ulang" only while the outcome layer allows a resend (`canResend`). Test each recovery action by a click that sends its read, not by a background load.

2026-12-04, PLAN review r4: finding F4. A 401 ends its session, so the attempt goes with the scope. Only a 403 keeps the key. Test that "Periksa Akses" reads and sends no write.

2026-12-04, PLAN review r5: findings F3 and F4. Classify an access refusal by its effect on the session, not by its status code. Read the status handling of the API client first. A 403 of an inactive account ends the session. A 401 that the refresh repairs never reaches the page.

2026-12-04, PLAN review r6: findings F1 to F3. Before a case asserts a page state after a session change, check that the page stays mounted. The end of an act-as session opens `/user`. An inactive account opens the login page.

2026-12-04, PLAN review r7: finding F2. A case that asserts absence must observe the page while it is mounted. An unmounted page has an empty document, so the case cannot fail.

2026-12-09, CODE review fe r4 of `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`: finding F1. After a 409 `STALE_VERSION` and a 503 on the detail read, the page closed the "Keputusan Kualitas" dialog. The fix `d8758b5b7` moves the recovery owner to the page (`use.incoming-decision-recovery.ts`). The dialog stays open through a temporary failure; 403 and 404 close it.
