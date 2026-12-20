# CODE review round 1: quality decision and Penyerahan, backend and contract

Reviewer: Codex CLI, `gpt-6.1-sol`, effort high, read-only, one new session per slice.
Reviewed commit: `302c8f203`. Base: `c89c4302f` (the merge of the quantity plan).
Plan: `docs/plans/2026-12-16-qc-lot-quality-release.md`.

| Slice | Content | Verdict | Findings |
|---|---|---|---|
| be1 | Shared contract | APPROVED | none |
| be2 | Migrations, schema, release step, golden cases | REVISE | be2-1, be2-2, be2-3 |
| be3 | Quality decision | REVISE | be3-1, be3-2 |
| be4 | Penyerahan | REVISE | be4-1, be4-2 |
| be5 | Receive, count, Goods Issue, place, FG | REVISE | be5-1, be5-2, be5-3 |
| be6 | Attachments, PO photos, forecast | REVISE | be6-1, be6-2, be6-3 |
| be7 | Decision tests | REVISE | be7-1, be7-2, be7-3, be7-4 |
| be8 | Other tests and setup | APPROVED | none |

No finding is high. The author checked each finding against the code before the fix.

## Findings with a changed behavior

Each test below failed before its fix.

- **be6-1 (medium, BR44, BR47, BR48): a REJECT of the rest lost its evidence on the PO.**
  Accepted. The follow-up shows the cacat sampel of the first decision when the own lines do not cover the REJECT. Its photos open too.
  Test: `po.reject-followup.test.ts` → "a REJECT of the rest shows the cacat sampel of the first decision…".
- **be5-1 (medium, D14): an FG that another transaction deletes still took stock.**
  Accepted, also for the Penyerahan, which had the same gap. `assertPostedFgsActive` checks again after the ledger locked the FG.
  Tests: `penyerahan.create.test.ts` → "an FG that is deleted while the document is saved refuses it"; `release-qc-lots.test.ts` → "the FG is deleted during the move: the lot waits".
- **be7-3 (medium, T07): the AB17 race test did not read the error of the loser.**
  Accepted. With the code in the test, it showed a deadlock: the BA delete locked the lot before the Incoming. The upload had the same order.
  Both now lock the Incoming first. Test: `incoming.decision-hold.test.ts` → AB17, three runs green.
- **be6-2 (medium, S11, T08): another officer with the same key got the result of the first one.**
  Accepted. The request hash of an upload and of a delete holds the actor, so another officer gets 409 `IDEMPOTENCY_CONFLICT`.
  An upload that was sent before the deploy and is repeated after it also gets 409.
  Test: `attachment.decision.test.ts` → "the key of another officer is a conflict…".
- **be2-3 (low, T01): the dry run did not see a changed role of Gudang QC.**
  Accepted. Test: `release-qc-lots.test.ts` → "its Gudang QC has another role now: the dry run says so too".

## Findings without a changed behavior

- **be2-1 (medium, D09): one freeze query per warehouse in the dry run.** Accepted. `frozenWarehouses` in `stock-ledger.ts` reads all of
  them in one query, and `assertWarehouseNotFrozen` uses it.
- **be2-2 (medium, T07): no parallel test of the release step.** Accepted. Two applies at the same time move the lot once, and an apply
  against a decision follows the first one. The code needed no change.
- **be3-1 (medium, D09): one Goods Issue posting per sample.** Refused. A decision has at most 10 samples (shared schema). Each sample is
  its own document with its own posting group, because each one is reversed alone (BR54, BR55). The ledger takes one posting group per
  call. A batch writer needs a change of the shared ledger for a bounded case.
- **be3-2, be7-4 (medium, T08): parallel equal sends with samples, and one key of two officers.** Accepted. Tests:
  `incoming.decision-samples.test.ts` and `incoming.decision-defects.test.ts`. The code needed no change.
- **be4-1 (medium, T08): the same for the Penyerahan and its reversal.** Accepted. Tests: `penyerahan.reverse.test.ts`. No code change.
- **be4-2 (low, S26): a warehouse name in the activity text.** Accepted. The text names the document only.
- **be5-2 (medium, T02): 401 and 403 tests of the Goods Issue routes.** Accepted. One table in `issue.routes.test.ts` covers all eight routes.
- **be5-3 (medium, T08): repeated requests of each Goods Issue operation.** Accepted. Tests: `issue.service.test.ts`. No code change.
- **be6-3 (low, H01): a service took the params DTO.** Accepted, for the photo link of the PO and of the Incoming.
- **be7-1 (medium, T01): the size test used an invalid payload.** Accepted. It sends one valid decision at the limit and one byte above it.
- **be7-2 (medium, T04): spies on internal functions.** Accepted. One test reads the locks of a decision that waits for its numbers. The
  other one uses a real shortage at the destination.

The author also found two weak tests in the sweep: `incoming.direct-lot-destination.test.ts` picked a random item, and AB8 in
`incoming.direct-receive.test.ts` accepted a failed second send. Both are fixed.

Lessons: L542, L543. Round 2 reviews the fix commit.
