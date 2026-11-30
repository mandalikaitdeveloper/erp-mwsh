# Item issuance mode — flow

Status: implemented ([2026-11-30-item-issuance-mode](../../../plans/2026-11-30-item-issuance-mode.md))

## Mode table

| FG Forecast (`forecast_settings.fg_forecast_active`) | RM item issuance reads | RM item issuance writes | Web menu and pages | RM item form and list | Role editor |
|---|---|---|---|---|---|
| inactive (`false`) | every live RM item | every live RM item (BR2) | menu shown, pages work | Others checkbox and "Ubah Others" shown | `item:rm-issuance:*` shown |
| active (`true`) or row missing | every live RM item | 409 `RM_ISSUANCE_DISABLED` (BR3) | menu hidden, info page (BR4) | hidden (BR5) | hidden, stored grants kept (BR6) |

FG item issuance has no mode: it is the same in both rows.

## Eligibility (one clause)

`eligibleClause` (`item/issuance/issuance.service.ts`) drops the `is_others` condition. RM and FG
then share one rule: the item is live (`deleted_at IS NULL`) and of the path type. Every RM path
uses it or its Prisma `where`: list, rekap, report (`issuance-report.shared.ts`), picker
(`listEligibleIssuanceItems`), entry and save (`assertEligible` goes away with
`ITEM_NOT_ELIGIBLE`), import preview (`import.service.ts`), template, and the worker batch
(`bulk.upsert.ts`). The `FOR SHARE` lock on the item rows stays: it still guards Trash and
permanent delete (D14).

## RM item issuance write gate (one function)

`item/issuance/internal/rm-issuance-mode.shared.ts` is the `item` module's own copy of
`inventory/issuance/internal/rm-issuance-mode.shared.ts` (A02: no import across features; A08:
`src/lib/` stays business-agnostic). It exports the code `RM_ISSUANCE_DISABLED`, the plain
pre-check, and `assertRmIssuanceEnabled(tx)`, which runs
`SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE` and throws
`ConflictError("RM Issuance nonaktif karena FG Forecast aktif", "RM_ISSUANCE_DISABLED")` unless
the value is `false` (a missing row counts as active).

| Path (RM only) | Where the gate runs | Result of a concurrent settings save |
|---|---|---|
| Save (`PUT /rm`) | plain pre-check first (mode priority), then the first statement of the save transaction | the settings `UPDATE` waits for the save, or the save waits and then reads the new value |
| Lock, unlock (`POST /rm/lock`) | plain pre-check first, then the first statement of a new transaction around `updateMany` | same |
| Import preview, execute | plain pre-check only (no row is written) | the worker decides |
| Import worker, RM job | plain pre-check first, then the first statement of ONE transaction that runs every batch (at most 50,000 entries) | all entries or none; a settings save waits until the import commits |

Lock order in a write: the settings row, then the item rows (`FOR SHARE`), then the
`item_issuances` rows. The settings save locks only the settings row, so no cycle.

A settings save waits for the shared lock of an open RM write. The settings save runs in a
Prisma transaction with the default 5 s timeout (`forecast/settings/settings.service.ts:198`).
When an RM import job holds the lock longer, the settings save fails and the admin saves again
after the import ends. RM Issuance (Inventory) has the same behavior since #609; this change does
not alter the settings save. A typical RM item import (one row per RM item and channel) has far
fewer than 500 entries. Measured worst case (T9, 50,000 entries on a local test database): 1.77 s on the write path and 0.99 s on the unchanged path, below the 5 s settings timeout.

## RM import worker (one transaction)

FG jobs keep the current flow ([../issuance/flow.md](../issuance/flow.md) → Import, step 3: one
transaction per batch of 500; a failed batch continues). RM jobs change:

1. Plain mode pre-check. Active → `UnrecoverableError` (no retry).
2. One `prisma.$transaction` with `maxWait` 10 s and `timeout` 600 s. Its first statement is
   `assertRmIssuanceEnabled(tx)`. Then every batch of 500 runs steps 3.1–3.4 of the current flow
   inside it, in order. Basis of the timeout: an RM job has at most 50,000 entries
   (`ITEM_ISSUANCE_IMPORT_MAX_ENTRIES`), so at most 100 batches with a fixed number of queries
   each (D09). The plan measures a 50,000-entry RM job on the test database; the measured time
   must stay at or below half the timeout (300 s), else the build stops for a design decision.
   The other limits stay above the timeout: the execute lock is 1,800 s
   (`issuance-import.worker.ts:33`), and BullMQ renews the job lock while the processor runs.
3. During the transaction the status shows `processed` only, written after the first batch and then once per 10 batches (be security L1); the result counts (`written`,
   `unchanged`, `skipped_locked`, `failed`) and the warnings go to the status after the commit.
   A batch error rolls back the whole job: the status shows `failed`, counts 0, and the generic
   `failed_reason`. BullMQ retries a non-mode failure up to 3 times; a retry starts from zero,
   so all-or-nothing keeps it safe.
4. A mode rejection inside the transaction (`ConflictError` `RM_ISSUANCE_DISABLED`) becomes
   `UnrecoverableError`. The `failed` handler treats it as final at the first attempt and writes
   `state: failed`, `failed_code: RM_ISSUANCE_DISABLED`, and the `failed_reason` of api.md.

## Web flag handling

The #609 pieces move from `features/inventory/issuance/rm/` to `features/auth/` (the owner of
the flag): the error check `isRmIssuanceDisabledError` and its texts, the hook
`useRmIssuanceDisabled`, and the info page component (with a `title` prop). RM Issuance
(Inventory) and item RM issuance both import them. Behavior of RM Issuance does not change.

- A 409 `RM_ISSUANCE_DISABLED` of a save, lock, preview, or execute: toast, `disableRmIssuance`,
  then `refreshMeFeatures` (as #609).
- An import status with `failed_code = RM_ISSUANCE_DISABLED`: the progress panel shows the
  `failed_reason`, then `disableRmIssuance` and `refreshMeFeatures`.
- The sidebar entry `/item/issuance/rm` gets `requiresRmIssuance: true`.

## Role editor (BR6)

The prefix check becomes a list of two prefixes, `inventory:rm-issuance:` and
`item:rm-issuance:`, on both sides:

- Server `role.service.ts` `keepStoredRmIssuanceKeys`: while off, the saved set is the submitted
  keys without either prefix, plus the role's current keys with either prefix. The settings read
  under `FOR SHARE` and the lock order stay as forecast/issuance-mode flow.md → Role editor.
- Web `permission-selection.ts` `isRmIssuanceKey`: the editor hides each scope whose keys all
  match, keeps the loaded keys in the payload, and drops a copy source's keys of either prefix.

## Others in the RM item form and list (BR5, web only)

- `rm-item-form-sheet.tsx` renders the Others checkbox only while the flag is true. The form
  values keep `is_others` from the loaded item (create: `false`), so a save while the flag is
  false sends the stored value.
- `item-list-screen.tsx` renders "Ubah Others" for `type = "fg"` always and for `type = "rm"`
  only while the flag is true.
- The API (`PATCH /item/rm/others`, the item import column `OTHERS`) is not gated (user Q2).

## Rollout

No data change and no migration. After the release, with FG Forecast inactive, RM items with
Others off show in the picker and accept issuance at once. Item issuance feeds no forecast
(item issuance BR18), so no recalculation is needed.
