# CODE review r2: qc-final-decision

Reviewer: codex:gpt-6.3-astra, effort high (`codex exec -s read-only`), one deep read of the stock path
Reviewed commit: f6062988d · Base: 49e92ee9a (merge of `main` into PR #978)
Verdict: REVISE

## Findings and dispositions

Each accepted finding has a test that failed before the fix.

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | A Goods Issue takes the undecided goods of a lot that waits for the final decision, so the lot ends without one | Fixed. `assertNoFinalDecisionWaits` refuses it in the posting and in the reversal of a return. Only a lot from before lot-release was open; a DIRECT lot already refused HOLD |
| F2 | high | The final decision locks RM, then FG. A reversal locks FG, then RM: two lots can deadlock | Fixed. `lockHandoverFgs` locks the paired FG before the first posting |
| F3 | high | A BA of a count checks only the category `read` key | Fixed. A write needs `receive`, as the count does |
| F4 | high | A held rest of 400 after GOOD 600 is rejected without lines, against S2 AC66 | Fixed. `canRejectLot` refuses it, and the form offers only Release with lines |
| F5 | medium | A VOIDED follow-up loses or changes its lines after a correction | Fixed. A follow-up reads the newest Release before its own decision |
| F6 | medium | A BA is accepted after the HOLD ended, or after a corrected receive | Part fixed: a corrected receive closes the HOLD. Part rejected: S2 BR53 locks only the delete, and one more page removes no evidence. `api.md` now says so |
| F7 | medium | "Koreksi Hitung" of a Release after a HOLD offers Cek ulang and Hold, which the API refuses | Fixed. The missing reversal without a replacement is the S2 design of that dialog and stays |
| F8 | medium | The BA of an older HOLD on a rest shows 3 rejects and an empty table | Fixed. Without own sample lines it shows those of the first decision |
| F9 | medium | FG stock and Purchasing stay stale after a final decision | Fixed, also for a correction |
| F10 | medium | A retry of a request body from before the release gets 422, not its stored answer | Rejected. The API and the web deploy together. It needs a save that lost its answer in the minutes of the deploy; the reload then shows the saved state |
| F11 | medium | The idempotency key of an attachment is unique per owner type, not per actor | Rejected for this change. The index is on `main` for every owner type. The hash has the actor, so another actor gets 409 and no data |
| F12 | low | Purchasing shows the note of a Cek ulang or a Hold as the count result | Fixed. Only a Release is a count result |

## Candidate lessons

- A review with zero findings on a stock change needs a second read by a stronger model.
- A command that posts stock in more than one statement takes all item locks, FG before RM, before its first posting.
