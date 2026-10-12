# PO Correction + Rate Lock — Code Review Dispositions

- Branch: `feature/po-correction-rate-lock`, base `main` merge-base.
- Sources: executor's whole-branch review by a fresh read-only subagent (I1, M1–M6) and
  the Codex CODE review r1 at `1b8464a` (F10–F13, verdict BLOCKED because Task 15/16
  evidence did not exist yet at that commit).
- Every fix below landed with a test that failed first (RED → GREEN).

| ID | Sev | Root cause | Disposition / commit |
|---|---|---|---|
| I1 / F11 | Important / medium | `form.watch("items")` returns the same array mutated in place, so the memoised correction slice never refreshed after typing or Terapkan. A first fix with `useWatch` caused an infinite render loop with `PoLineEditor`'s `setValue` effects and was discarded. | Fixed in `0d98718` with a per-render slice snapshot; regression extended (apply → edit back → re-apply) in `0d9a9a8` (`po-editor.test.tsx` "approver correction state updates live after Terapkan"). |
| M2 | re-graded Important | The detail card had no state although spec §5.2 requires it. | Fixed in `0d98718` (state against the saved PO; header counts pending rows). |
| F10 / M1 | medium | The approval preview was cached per slug only, carried no PO version, and Setujui stayed enabled during refetch; a 409 for a moved rate showed the version-conflict notice; the dialog refetched twice (manual refetch + mutation invalidation). | Fixed in `3094bf9`: preview DTO carries `version`, query keyed per version, approve enabled only for a settled preview of the confirmed version, rate change shows its own message, duplicate refetch removed. Tests: shared schema, API preview version, `approve-dialog.test.tsx` (older version, moved rate → wait for new preview → snap-2). |
| F12 | medium | `buildCorrectionRequest` mapped only row-indexed schema issues; the `max(100)` issue sits at `["corrections"]`, so submit stopped silently. | Fixed in `0d9a9a8`: array-level issues return `formError`, shown in the dialog. Tests: helper 100 accepted / 102 rejected with message; dialog renders the message. |
| F13 | low | Dialog used a raw `<form>`. | Fixed in `0d9a9a8`: `<Form methods>` with the general reason in react-hook-form (`TextareaForm`). Native `required` removed because it blocked submit before the shared-schema message; covered by the dialog test. |
| M3 | Minor | `getPreviousOutcomes` searched any round with outcomes, so a newer reason-only round surfaced an older round's result. | Fixed in `706c79b`: latest `CORRECTION_REQUESTED` round only. |
| M4 | Minor | `withEmptyHistory` did not clear `purchase_orders.exchange_rate_history_id` (RESTRICT) before deleting snapshots. | Fixed in `706c79b` inside the rolled-back transaction; regression test with a locked PO. |
| M5 | Minor | Claimed divergence between live editor state and frozen outcome. | No code change: resubmit is only reachable from the detail page after the editor drawer saves or discards; after M2 the detail card evaluates against saved rows like resubmit does. |
| M6 | Minor | `exchange_rate_date` stored the UTC day of `fetched_at`; the cron runs 08:15 WIB but bootstrap fetches can happen before 07:00 WIB. | Fixed in `706c79b`: approval stores the Asia/Jakarta day; regression test with a 22:30 UTC snapshot. |
| F14 | medium (Codex r2 @ `cd1f966`) | A preview for a newer server version (tab on v2, server on v5 after correction + resubmit) only showed a message; `isStale` stayed false, so the version-conflict reload never appeared and Setujui stayed blocked. | Fixed in `b00dfc4`: the version-conflict reload is offered whenever the preview version is ahead; after reload the dialog waits for the preview of the new version. Test: `approve-dialog.test.tsx` "a newer server version offers a reload, then approves that version" (detail v2 → preview v5 → reload → approve v5) RED→GREEN. |

