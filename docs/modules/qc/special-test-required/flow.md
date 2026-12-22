# QC special test required per item — flow

Status: implemented (branch `feature/item-s12d-followups`, plan c). Rules: [README](README.md). Contract: [api.md](api.md).

## Check save of a flagged item

```mermaid
flowchart TD
  save["POST /qc/incoming/:slug/decisions"] --> lock["lock the lot, replay read"]
  lock --> allowed["assertSpecialTestsAllowed (REJECT_LOT, reuse)"]
  allowed --> plan["planDecision"]
  plan -->|"history.sample set (reuse, REJECT_LOT after HOLD)"| old["first plan, no special test: save"]
  plan -->|"live plan not APPLICABLE"| noplan["no plan: save (BR7)"]
  plan -->|"APPLICABLE, result not REJECT_LOT"| flag{"lot item special_test_required?"}
  flag -->|"no"| save2["save as today (BR10)"]
  flag -->|"yes, tests sent"| save3["plan the tests, save (AC8)"]
  flag -->|"yes, no tests"| refuse["422 QC_SPECIAL_TEST_REQUIRED (BR6, BR8)"]
```

- The flag is read in the save transaction, after the lot lock (BR9). The item row is not locked: a flag change that commits
  after the read applies to the next check. This is the accepted window of BR9; no stock or money depends on it.
- No state machine changes. The flag adds no status.

## Item writers

- An FG item that loses `plan_purchase` (form, bulk, CSV) loses the flag in the same statement (data.md §3).
- The flag change is logged with the item edit (BR3).

## Web

- `incoming-decision-forms.ts`: when `special.offered` and the lot has `special_test_required`, the form sets
  `has_special_tests` to `true`, disables the tick, and opens the first card. A lot without the flag keeps today's form.
- A 422 `QC_SPECIAL_TEST_REQUIRED` shows the existing Alert above "Simpan" and refetches the Incoming detail (BR9).
