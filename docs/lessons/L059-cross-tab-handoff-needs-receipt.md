# L059 — Cross-tab handoff resolved without a receipt

Date: 2026-10-28 · Area: frontend · Source: review · Status: active
Keywords: broadcastchannel, postMessage, receipt, handoff, print-host, timeout, race

## Symptom

CODE review r1 F1 (Codex, medium): the ERP tab resolved the print right after it posted the
report. A host that had already expired showed a failure, and the ERP tab showed no error.

## Cause

`BroadcastChannel.postMessage` delivers in a later task to the receivers that exist then. A sent
message proves nothing about delivery. The host also gave up at its 5 s deadline without telling
the ERP tab.

## Rule

Resolve a cross-tab handoff only on the receiver's receipt; a BroadcastChannel postMessage proves no delivery.

## Guard

- Step 3 of the host flow in `.agents/skills/print-report/references/frontend.md`.
- Tests in `apps/web/src/test/forecast/components/print-host.test.ts`: the print resolves only
  after `received`; `expired` and a missing receipt reject.
- The host sends `expired` at both deadlines (`print-host-page.test.ts`).

## Evidence

`docs/reviews/2026-10-28-print-popup-low-spec-render-code-branch-r1.md` (F1); the fix commit is in
the plan ledger.
