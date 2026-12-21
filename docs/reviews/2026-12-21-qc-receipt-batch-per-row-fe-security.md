# Security review: fe track of the QC receipt batch per row (T15–T18)

Date: 2026-12-21
Branch: feature/qc-receipt-batch-per-row-fe
Plan: docs/plans/2026-12-21-qc-receipt-batch-per-row.md (task T19, worker part)
Position: FE (self-review; the builder reviews its own work, so the CODE review of another model family still runs)
Diff reviewed: 66ba6706f..b8cb1cafe (T15 16809ac46, T16 518632bb9, T17 0464a61b7, T18 b8cb1cafe). Context: the contract commit
66ba6706f (migration `qc_internal_batch`, `@erp/shared` incoming and penyerahan schemas).

Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/penyerahan, apps/web/src/test/qc
Skill: frontend-security-review
Findings: 1. FE-S1 (low, FS12) apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:124 — the suggestion read of "Ubah Terima Fisik" is not stopped while the save is uncertain. No high or medium finding.
Remediation: FE-S1: add `&& !uncertain` to `enabled` of `useInternalBatchSuggestion` at incoming-batch-dialog.tsx:124, as in incoming-receive-dialog.tsx:177. Accepted by the orchestrator and fixed in 11ce203aa (see Dispositions).
Re-review: 2026-12-21, fix of the whole-branch CODE review r2, track fe, on 36194fe32 (F1 and F2 c9fd3d937, F3 36194fe32).
F1 (D12, AB28, FS12): a held receive keeps the stored SJ number and date that the form followed at the send in `display.stored_sj`
(`incoming-receive-dialog.tsx:297`). A reopen of the held attempt restores that baseline (`receive-stored-sj.ts`, open effect).
At the release, the check compares the latest detail with that baseline. So a correction of Purchasing made during the hold
replaces an untouched field, or raises a conflict on an edited field. The stale SJ value is not sent with the fresh versions.
`execute` still removes `display` before the request (`use.incoming.ts:277`), so the request fields, the replay body, and the
key do not change. `display` is part of the key fingerprint, as before (FS10). F2 (DS-M06): a conflicting SJ field shows
"Data server: <value>" as React text with a link button "Pakai data server". The conflict and its field error end together when
the warehouse presses it, or when the field value equals the server value, also while focused. A focus no longer ends it. The
send stays off while a conflict is open (`incoming-receive-dialog.tsx:375`). That is UX only: the server checks the versions
(AB28) and stays the authority for the SJ data. F3 (I17, BR60): `renderDocumentPrintHtml` has an opt-in `keepSpaces` on a field
and a column. That value or cell gets the class `keep-spaces` (`white-space: pre-wrap`), and only the cell, not the header. The
value still goes through `escapeHtml` (`print-report.ts:421`, `:426`), so FS03 holds; tests print `<b>x</b>` plus a line break as
escaped text. The Batch supplier field of the lot documents and the Keterangan cells of the arrival and `Penyerahan` prints use it.
The no-break space replacement (`printBatchText`) is gone. No new entry point, key, or storage. `check:security -- --base
66ba6706f --head HEAD` passed on 36194fe32 (exit 0, 50 changed files, 1 security scope).
Before it: fix of the whole-branch CODE review r1, track fe, on 350dcdafe (F1 f7accc7c6, F2 8eed8c27d, F3
350dcdafe; F4–F7 belong to the ARC session). F1 (D12, AB28): Terima Fisik keeps the stored SJ number and date that it last
followed (`receive-stored-sj.ts`). After the read of a 409 STALE_VERSION, an untouched field takes the fresh stored value. An
edited field stays. When its stored value also changed, the field shows "Data Surat Jalan berubah di server. Periksa sebelum
mengirim." and the send waits until the warehouse focuses that field. Files stay. A held attempt keeps its values; the check runs
at its release. The request fields and the expected versions do not change; the server stays the authority for the SJ data. F2
(FS12, DS-M07, BR61): "Simpan" of Ubah Terima Fisik waits while a `stored: true` answer differs from the typed number and no read
has shown the stored number. A held save keeps that stored number in `display`, beside its body. The send removes `display`
before the PATCH (`use.incoming-supplier-batch.ts:37`), so the replay body and key do not change; a test compares the Kirim
Ulang body with the first body. The attempt keeps no entries on the device (`draftOf` is null). F3 (BR60, I17): the internal
number text has `whitespace-pre-wrap`. The prints of a batch (`printBatchText`, `lot-document.ts:18`) print each space before
another space as a no-break space. The renderer still escapes the text (`escapeHtml`), so FS03 holds; a test prints
`<b>x</b>  y` as escaped text. `print-report.ts` is outside the fe ownership of this fix, so its CSS does not change. No new
entry point, key, or storage. `check:security -- --base 66ba6706f --head HEAD` passed on 350dcdafe (exit 0, 47 changed files, 1
security scope).
Before it: fixH after CODE review fe r7 on be2de6846 (record only; no source or test change). fixH corrects the
fixG text below on the trigger of the replacement read. Correction: an effect starts it, not an event handler. QC delivers a
confirmed refusal through the pre-existing `useEffect` of `useQCRefusal` (`use.qc-command.ts:91-95`, unchanged since 66ba6706f)
and the equivalent refusal effect of Terima Fisik (`incoming-receive-dialog.tsx:248`). In that effect, `acknowledge` releases
the slot first. Then the `QC_INTERNAL_BATCH_TAKEN` branch calls `suggestion.replace()` (`incoming-receive-dialog.tsx:255`,
`incoming-batch-dialog.tsx:205`). `acknowledge` returns true only once per refusal key, because the slot no longer holds that
key after the release (`use-command-outcome.ts:308-324`). So each confirmed refusal makes exactly one fresh read: one query start
with `staleTime: 0`, under the retry policy of `MakeQueryClient`. Accepted risk: F1 of CODE review fe r7 (medium, FT05). A read
that starts inside an effect breaks FT05. The user accepted it on 2026-12-21, because QC delivers every confirmed refusal through
these effects. A refactor of the command slot to callbacks is a follow-up item outside this plan. No new entry point, key, or
storage. `check:security -- --base 66ba6706f --head HEAD` passed on be2de6846 (exit 0, 44 changed files, 1 security scope).
Before it: fixG of CODE review fe r6 on e75d11d13 (F1 and F3 e75d11d13, F2 this record), corrected by fixH on the trigger. fixG
keeps fixF and changes only the start of the replacement read. The confirmed-refusal effect of `QC_INTERNAL_BATCH_TAKEN` releases
the attempt (`acknowledge`) and calls `suggestion.replace()` in the same effect run (`incoming-receive-dialog.tsx:255`,
`incoming-batch-dialog.tsx:205`). No other effect starts a suggestion read. The focus waits for the unlock in its own effect
(`incoming-receive-dialog.tsx:239`, `incoming-batch-dialog.tsx:219`). The slot is already released, so `replace` reads past the
held prop of that render (`use.incoming.ts:189-196`). Its answer shows and fills from the render of the release. A first-send
refusal and a resend refusal each make exactly one new query start; the edit guard (`fieldTarget`) does not change. A hold
cancels no read. A read from before the send can end while held, or retry under the `MakeQueryClient` policy. Its answer stays
hidden and fills nothing until the release. The sent body and key do not change, so FS12 holds. A new session scope is a new
revision of the QC session: the page mounts its detail again (`incoming-detail.tsx:342`). The dialog closes, the read of the old
session is cancelled, and the first read of the new session comes from the next mark (`incoming-detail-session.test.tsx`). No
new entry point, key, or storage. `check:security` passed on e75d11d13.
Before it: fixF of CODE review fe r5 on b4a4a6341 (F1 and F2 b4a4a6341, F3 this record). fixF replaces the
activation of fixE. Only an event starts a suggestion read, never a render or a change of the props (FT05). The query has no
observer. Each activation, "Coba Lagi", and replacement makes one explicit query start: `client.invalidateQueries` on the exact
key with `refetchType: "none"`, then one `client.query({ ...options, staleTime: 0 })` (`use.incoming.ts:143-144`). A cached
answer with a future `dataUpdatedAt` (a device clock set back) is stale after that call, so the start always fetches (F2). One
query start is not always one GET: the query inherits the retry policy of `MakeQueryClient` (`lib/query.ts:8-13`). A 503 or a
network failure retries up to two times; a 401, 403, or 429 does not retry. `useSuggestionActivation` (`use.incoming.ts:210`)
sends `activate` or `deactivate` from the change events of the form: a mark, an unmark, a new date, and the reset of the open
(`incoming-receive-dialog.tsx:186`, `incoming-batch-dialog.tsx:118`). A reopen of Terima Fisik reads nothing until a new mark
(F1 test "a close with a marked line and a reopen read nothing until a new mark, then once"). A close, an unmark, a new
activation, and an unmount cancel the read in flight. A session scope change, a hold, and a release start no read: the props only
gate what shows. A hold cancels no read (corrected in fixG): a read from before the send can end or retry while held, and its
answer shows only after the release. The held attempt starts no read, fills nothing, and keeps its number (FS12); the sent body
and key do not change.
A replacement after `QC_INTERNAL_BATCH_TAKEN` is a new activation: a read sent before the refusal never gives it. The replacement
guarantee is limited: only a successful fresh answer without an edit before it goes over the refused value. After a failed
replacement read, or after an edit, the typed value stays in the field. The submit button checks `busy` and `detailRead` only
(`incoming-receive-dialog.tsx:375`), so the warehouse can send that value again. The server then refuses it again with
`QC_INTERNAL_BATCH_TAKEN` (BR59, the unique index); the client is not the guard. No new entry point, key, or storage.
`check:security` passed on b4a4a6341. Before it: fixE of CODE review fe r4 on 0a2e8e99b (F1 and F2 0a2e8e99b), superseded by
fixF where they differ. fixE: one query start per activation from an effect on the live key, `staleTime: 0` without an
invalidation, and a replacement that reused a read in flight; review fe r5 found the effect-driven read (F1), the freshness
test against a future `dataUpdatedAt` (F2), and an overstated record (F3). fixE also kept a pending refusal across an uncheck
and a recheck with the same key; an edit, a reset, a new key, or a replacement answer ends it. No new entry point, key, or
storage. `check:security` passed on 0a2e8e99b. Before it: fixD of CODE review fe r3 on 8951066db (F1 and F2 8951066db),
superseded by fixE where they differ. fixD: each activation of "Nomor tanpa
batch" (first mark, mark after unmark, reopen, new date or scope, refusal) records its time and update count and sends one GET
with `cancelRefetch`; only a successful read written after it fills the field, never the cache. A deactivation (no marked line,
a close) cancels the read in flight and empties an untouched field. The change handler of the field calls `markEdited`; an edit
ends a pending replacement and blocks automatic fills until a refusal, a reopen, or a new session scope. No read starts on its
own (staleTime Infinity on this query); review fe r4 F2 found a second GET at a reactivation after a failed refresh, fixed in fixE. The held attempt still reads nothing and keeps its
number (FS12); the sent body and key do not change. No new entry point, key, or storage. `check:security` passed on 8951066db.
Before it: fixC of CODE review fe r2 on bf4b76b1f (F1 ddb07d4e7, F2–F4 771d47d66, F5 bf4b76b1f). fixC: a
checked lot shows the sent number only when the held attempt marked it; an untouched internal lot shows its stored batch
(display only, DS-M07). The suggestion counts only a read that ends after its generation starts (a new date or scope, an open,
a refusal). A send cancels the read that runs before it (FS12), so the replacement after QC_INTERNAL_BATCH_TAKEN comes from a
read sent after the release. The replacement and "Coba Lagi" use the same GET; the sent body and key do not change. The box
line and the lot are one column. `check:security` passed on bf4b76b1f. Before it: fixB of CODE review fe r1 on b7c43bcce
(F13 ea7a4453f, F7 a42f2b6f7, F6 54081b9e8, F11 b9c50f918, F10 7c4c99d4b, F12 b7c43bcce), after fixA on 8e22771c3 (F1 173ebaa8b; F2–F5 and F8 8e22771c3). fixA: the suggestion stops for the
whole held attempt (`held`, from the send to the release, also through Kirim Ulang), which replaces the `!uncertain` of FE-S1.
fixB: a new open of Terima Fisik without a held attempt discards the unheld receive key (FS10, as Ubah Terima Fisik does); a held
or uncertain attempt keeps its key. A user edit checks the internal number again after a refusal. The arrival print keeps
one entry per raw batch and mark; its text stays escaped (FS03). `ReceiveInternalBatch` and `AbsentBatchText` are now
`InternalBatchNumber` and `InternalBatchText`. The receive state of the page moved to `useIncomingReceivePart`, and
`incoming-detail.tsx` has 399 lines, so note 2 below is resolved. No new entry point, key, or storage.
`bun run check:security -- --base 66ba6706f --head HEAD` passed on b7c43bcce; the check on the merge base with `origin/main`
runs at the orchestrator O7 (result in the plan ledger).
Status: PASS

## Entry points reviewed

Entry points reviewed: 6

| Screen | Component → hook → service | Backend route | Keys |
|---|---|---|---|
| Terima Fisik | `IncomingReceiveDialog`, `ReceiveItem`, `ReceiveInternalBatch` → `useIncomingReceive` (`useCommandOutcome`, page slot) → `incomingService.receive` | `POST /qc/incoming/:slug/receive` | `qc:incoming:receive` + PO category `read` and `receive` |
| Nomor tanpa batch, suggestion (both dialogs) | `useInternalBatchSuggestion` → `incomingQueries.internalBatchSuggestion` (`scopedRead`) → `incomingService.internalBatchSuggestion` | `GET /qc/incoming/:slug/internal-batch-suggestion` | `qc:incoming:receive` + PO category `read` and `receive` (service) |
| Ubah Terima Fisik | `IncomingBatchDialog`, `IncomingBatchNotice` → `useIncomingSupplierBatch` (`useLotCommandRecovery`) → `updateSupplierBatches` | `PATCH /qc/incoming/:slug/supplier-batches` | `qc:incoming:receive` + PO category `read` and `receive` |
| Incoming detail, Riwayat | `IncomingLotQuantities`, `IncomingCountHistory`, `IncomingLotWork` (read only) | `GET /qc/incoming/:slug` | `qc:incoming:read` + PO category `read` (unchanged) |
| Penyerahan detail | `PenyerahanDetail` (read only) | `GET /qc/penyerahan/:slug` | unchanged |
| Prints | `buildArrivalDocument`, `lotSourceFields` (Laporan Kualitas, Laporan Kuantitas, both BA forms), `buildPenyerahanDocument` | – (client HTML) | unchanged |

The be track is not merged into this branch. The routes were read on the be track head `031635a24` (`git show`, read only):
`incoming.route.ts:78-84` (suggestion), `:103-109` (receive), and `:113-120` (supplier batches) call
`requirePerm(PERMISSIONS.qc.incomingReceive)`. The services call `assertPurchaseCategory(actor, …, "receive")`, which checks the
category `read` and `receive` keys (`qc.shared.ts:75-80`): the suggestion at `incoming.service.ts:230`. The keys match the UI.
Verify after merge (T21, T22): the merged routes keep these keys.

## Checklist

### 1. Authorization (FS01)

- Terima Fisik opens only with `canReceive` (`incoming-detail.tsx:87`): `PERMISSIONS.qc.incomingReceive`, the PO category `read`
  key, and the PO category `receive` key. "Ubah Terima Fisik" and its "Kirim Ulang" need the same keys (`useReceiveAllowed`,
  `incoming-batch-part.tsx:30-35`). No raw key string; keys come from `PERMISSIONS` and `poPermission`.
- The suggestion read runs only inside these two dialogs (`enabled` needs an open dialog with a marked line). A user without the
  receive keys never reads it. The server checks the same keys (above), so a direct GET without them answers 403 (AB30).
- `IncomingBatchNotice` moved from `incoming-batch-dialog.tsx` to `incoming-batch-part.tsx` without change: it still offers no
  resend without `allowed`.
- No new route, sidebar entry, or super-admin bypass. The page guard of `/qc/incoming/$slug` and `/qc/penyerahan/$slug` is
  unchanged. The new badge and the history text are read-only and need the page read keys only (`ui.md:333`).

### 2. Tokens and session (FS02, FA07)

- No token, key, or form value goes to Web Storage, a URL, a log, or a query key. The receive attempt keeps its display state in
  the page slot (memory) only. No server-side store write.
- AB30 scope: the suggestion key nests under `qcIncomingKeys.scopedDetail(slug, scope)` (`incoming.queries.ts:24-25`), and the read
  goes through `scopedRead` (`incoming.queries.ts:64-69`). A scope change reads again; an answer of an old scope throws before it
  reaches the cache of the new scope. `useInternalBatchSuggestion` does not read while the scope is "" (`use.incoming.ts:99`).

### 3. Transport and auth errors (FS07, FS08, FD03)

- The only new call is `apiFetch` in `incoming.service.ts:90-101` with `isCurrent`. No own `fetch`, no own refresh, no new retry.
  A 403 of the suggestion read shows "Saran nomor gagal dimuat." and never logs the user out (the query client skips 401/403/429).

### 4. Env and bundle (FS05)

- No `import.meta.env` or `VITE_*` value changed.

### 5. Rendering untrusted content (FS03)

- The batch, the internal number, the mark, and the history render as React text (`receive-item.tsx:40-55`,
  `incoming-batch-dialog.tsx` `AbsentBatchText`, `incoming-lot-quantities.tsx`, `incoming-count-history.tsx:72`,
  `penyerahan-detail.tsx`). No `dangerouslySetInnerHTML`.
- Prints: `batchText` (`lot-document.ts:12`) builds plain text. Every print passes it through `renderDocumentPrintHtml`, which
  escapes each field value (`print-report.ts:421`) and each table cell (`print-report.ts:426`), also with `keepSpaces`. The arrival print puts it in the
  `note` cell (`arrival-print.ts:43`), the lot documents in the "Batch supplier" field (`lot-document.ts:24`), and the
  `Penyerahan` print in the `note` cell (`penyerahan-print.ts:51`). Tests print a batch of `<b>x</b>` as `&lt;b&gt;x&lt;/b&gt;`:
  `arrival-print.test.ts:36`, `count-report-print.test.ts:69`, `ba-hold-print.test.ts:96`, and the quality report and `Penyerahan`
  print tests of T18.
- No `eval`, `new Function`, string `setTimeout`, new `href`, or `target="_blank"` (grep of the added lines: no hit).

### 6. Redirects (FS04)

- No new `navigate`, `next`, or `window.location`. The dialogs are page state, not search params.

### 7. Errors (FS06)

- `QC_INTERNAL_BATCH_TAKEN` shows "Nomor <number> sudah dipakai" built from the sent number (`incoming-receive-dialog.tsx:245-250`,
  `incoming-batch-dialog.tsx:207-211`). `QC_INTERNAL_BATCH_FIXED` shows the backend message `ApiClientError.message`
  (`incoming-batch-dialog.tsx:212-216`). Other refusals keep `showQCApiError` and `applyQCIssues`. No stack, no object dump, no
  `console` call.

### 8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12)

- The internal number is not an authority. The client sends the typed value only with a marked row (`buildReceiveRequest`,
  `incoming-forms.ts:204-233`) or while the Incoming stores none (`toSupplierBatchCommand`, `incoming-supplier-batch-form.schema.ts:132`).
  The server checks the number against every Incoming (`QC_INTERNAL_BATCH_TAKEN`, BR59) and against the stored one
  (`QC_INTERNAL_BATCH_FIXED`, BR57). The suggestion reserves nothing (W17).
- The mark is not an authority. `supplier_batch_internal` is form-only: `toSupplierBatchCommand` builds each line from
  `lot_slug`, `expected_supplier_batch`, and `supplier_batch` or `supplier_batch_absent`, and never copies it. The shared request
  schemas are strict (AB16, AC87), and the server sets `supplier_batch_internal` from `supplier_batch_absent` in its transaction.
- The client checks (`ReceiveCheckSchema`, `supplierBatchFormSchema`, the 100-lot `Alert`) are UX only. The server validates the
  same shared schemas (FF05). A disabled "Terima ke Gudang QC" during the 409 read is UX; the server checks the versions (AB28).
- Display state: the receive payload carries `display` (lines, absent items, number, row map) for a reopen only. `execute`
  removes it before the request (`use.incoming.ts:168`), on the first send and on a resend. The T15 service test asserts the exact
  multipart body without it.
- FS10: the key comes from the payload (`useCommandOutcome` → `commandKey.keyFor(payload)`, `use-command-key.ts:13-19`). One grouped
  payload keeps one key; a changed payload gets a new key; a confirmed success resets it. The display state is part of the
  fingerprint. Two payloads with the same request but another display state can get two keys only when no attempt is held (after a
  sure refusal or a success), so no committed command is sent again under a new key.
- FS12, Terima Fisik: a lost answer keeps the grouped request (key, versions, files, rows) in the page slot. The dialog reopens
  read-only with the visible lines (`attemptValues`), and "Kirim Ulang" sends the same key and body. While an attempt is held
  (`held`, `incoming-receive-dialog.tsx:180`), no event starts a suggestion read, and no answer fills or shows. A hold does not
  cancel a read that started before the send. That read can end, or retry up to two times (`lib/query.ts:8-13`; never on 401,
  403, or 429). Its answer shows only after the release. `QC_INTERNAL_BATCH_TAKEN` unlocks the form (`use.incoming.ts:264`).
  This is safe: the server gives it after the locked replay check (`api.md:138-140`), and a committed first attempt stores the
  number on this Incoming, so another Incoming cannot hold it. `QC_INTERNAL_BATCH_FIXED` is not in the receive list, so a lost
  receive followed by it stays uncertain (api.md defines it only for the PATCH).
- FS12, Ubah Terima Fisik: both codes are in the post-replay list (`use.incoming-supplier-batch.ts:22-23`); the server gives them
  after the locked replay check (`api.md:190`). A resend reuses the key and body of the slot; the form values and the suggestion
  never feed a resend. The identity is read at each send (`useCommandOutcome.resend`).
- Late answers: the suggestion key holds the date (`received_on` or null), so an answer of an old date stays in its own key and never
  fills the field. A read carries its `activationId`; the end of a read of another activation, or of a read that a deactivation,
  a new activation, or an unmount cancelled, changes nothing (`internal-batch-suggestion.ts:82`). A hold cancels no read; it hides
  the answer until the release. A manual edit is not overwritten (`fieldTarget`, `internal-batch-suggestion.ts:104`), except by
  the answer that replaces a refused number.
- FS11: the only new search param is `received_on` (a date). The query key holds the slug, the session scope, and the date. The
  scope string holds the user id and the grants, not a name, email, phone, or address (`auth-scope.ts:9-13`, an existing pattern).

### 9. Uploads and downloads

- No upload changed. The receive files keep `ReceiveDocuments` and the multipart service. `receiveDocumentProblems` moved into
  `receive-documents.tsx` without change of the rule.

### 10. Dependencies

- No package changed. `bun run check:audit` is not needed.

## Findings

### 🟢 Low

1. **FE-S1. apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:124 — the suggestion read runs while the save
   is uncertain (FS12)**
   Risk: low. While "Ubah Terima Fisik" holds an uncertain attempt with a newly checked lot, the dialog still reads the suggestion.
   A `stored: true` answer then starts `readClosedLots` (`:231`), a reload that the user did not ask for. The resend still uses the
   key and body of the slot, so no payload or key changes and nothing is sent twice. Terima Fisik stops the read in the same state
   (`incoming-receive-dialog.tsx:177`).
   Fix: `enabled: newMark && storedOfIncoming === null && !uncertain`. Test: a lost PATCH with a newly checked lot makes no
   suggestion request until the attempt settles (exact call list, FQ07).

## Dispositions

| Finding | Decision | Commit | Evidence |
|---|---|---|---|
| FE-S1 (low, FS12) | Accepted by the orchestrator (2026-12-21), fixed as proposed: `enabled: newMark && storedOfIncoming === null && !uncertain` in `incoming-batch-dialog.tsx` | 11ce203aa | RED: the new test "a reopen of an uncertain save with Tidak ada batch reads no suggestion and shows the sent number" (`incoming-batch-dialog.test.tsx`) failed before the fix, 1 suggestion call. GREEN: the file passes, 50 of 50 |

The CODE review note on the duplicated badge is also closed: `InternalBatchBadge` (`internal-batch-badge.tsx`) replaces the five
copies in 2c3c42f33. The badge renders `INTERNAL_BATCH_MARK` as React text, so FS03 does not change. `penyerahan-detail.tsx` now
imports the badge from `features/qc/incoming/components/` instead of the constant from `prints/`.

## ui.md check (L230)

Every Elements row and permission line of the change 2026-12-21 against the components.

| ui.md row | Component | Result |
|---|---|---|
| `ui.md:55` "Lot / Batch" badge | `incoming-lot-quantities.tsx` (`Badge`, `INTERNAL_BATCH_MARK`) | match |
| `ui.md:58` "Riwayat" text | `incoming-count-history.tsx:72` (`batchText`) | match |
| `ui.md:59` step box | `incoming-lot-work.tsx` `finalBadge` (a marked lot has `supplier_batch`) | match |
| `ui.md:60` `Penyerahan` detail badge | `penyerahan-detail.tsx` batch cell | match |
| `ui.md:127` Baris box | `ReceiveBoxLines`, `receiveRestLine` copies the batch and the mark | match |
| `ui.md:128` Batch supplier per line | `LineBatch` `InputForm`; shared schema messages | match |
| `ui.md:129` Tidak ada batch per line | `LineAbsentBatch`, `LineBatch` text with badge or "Nomor tanpa batch belum diisi" | match |
| `ui.md:130` Nomor tanpa batch | `ReceiveInternalBatch`, `useInternalBatchSuggestion` | match |
| `ui.md:131` Lot summary | `receive-item.tsx:160,190` (`receiveItemLotCount`); `receiveLotLimitMessage` `Alert` | match |
| `ui.md:133` Terima ke Gudang QC | `buildReceiveRequest`, `pathMapper`, `display`, TAKEN, the 409 read | match |
| `ui.md:183` Tidak ada batch (open lot) | `AbsentBatchBox`, `canMarkAbsentBatch`, `rowOf` | match |
| `ui.md:184` Nomor tanpa batch (Ubah) | `stored === null && newMark` field; `AbsentBatchText` | match |
| `ui.md:186` Simpan | `toSupplierBatchCommand`, TAKEN, FIXED, `stored: true`, `supplierBatchFieldOf` | match |
| `ui.md:311` prints | `batchText` in the arrival print, the lot documents, and the `Penyerahan` print | match |
| `ui.md:332` matrix: Terima Fisik, Ubah, suggestion | `canReceive`, `useReceiveAllowed` | match |
| `ui.md:333` matrix: see the mark | the page read guards, unchanged | match |

Notes for the CODE review (not security findings):

1. `penyerahan-detail.tsx` and `penyerahan-print.ts` import `INTERNAL_BATCH_MARK` and `batchText` from
   `features/qc/incoming/prints/lot-document.ts`, a helper of another feature folder (not a service import).
2. `incoming-detail.tsx` is 424 lines (F003 advisory).

## Coverage (owasp.md)

- Idempotency: not found. One `idempotency_key` per grouped payload, owned by the page slot, reset after a confirmed success
  (FS10). The display state never reaches the request. A disabled button is not the guard.
- Race conditions: not found. A lost answer keeps the key and the grouped body (FS12). Two sessions with one suggestion: the server
  refuses the second with `QC_INTERNAL_BATCH_TAKEN` (BR59, the unique index). FE-S1 is a low extra read, not a race on a write.
- N+1: not found. One POST per receive with all rows, one PATCH per batch change, one explicit suggestion query start per
  activation, "Coba Lagi", or replacement, never two at once for one activation; no request per line (FD06). A start can send up to
  two retries of a 503 or a network failure (the `MakeQueryClient` retry policy). The service tests assert the exact call list (FQ07).
- A01 Access control / API1 / API5: not found. The buttons and the resend check the receive keys; the routes on the be head check
  the same keys (verify after merge).
- A02 Misconfiguration / API8: n/a, no change of env or headers.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. React text only; every print value is escaped by the print builder (FS03 tests).
- A06 Insecure design / API6: not found. The number rules and the 100-lot limit are in the shared schema and the server too.
- A07 Authentication / API2: not found. No token handling changed.
- A08 Data integrity: not found. No mark, internal flag, or display state is sent as an authority; the strict schemas refuse other
  fields.
- A09 Logging and alerting: n/a. No `console` call.
- A10 Exceptional conditions: not found. A failed suggestion read leaves the field to type in with "Coba Lagi"; a failed 409 read
  keeps the send off with "Muat Ulang" (AB28).
- API3 Object properties: not found. The suggestion answer is parsed with `ResponseQCInternalBatchSuggestionSchema`; the detail with
  `parseIncoming`.
- API4 Resource consumption: not found. The shared schema limits the number to 100 characters and refuses NUL; at most 100 rows.
- API7 SSRF, API9 Inventory, API10 Third-party APIs: n/a.

## Checks run on b8cb1cafe

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`: exit 0.
- Affected tests, `vitest.logic.config.ts` (T15, T17, T18 logic files): 10 files, 164 tests passed, exit 0.
- Affected tests, `vitest.ui.config.ts` (T16, T17, T18 UI files): 5 files, 195 tests passed, exit 0.
- `bun run check:parity`: 0 error, 0 warn, exit 0.
- Grep of the added lines of `apps/web/src` for `dangerouslySetInnerHTML`, Web Storage, `console.`, `window.location`, `navigate(`,
  `import.meta.env`, `target="_blank"`, `eval(`, `new Function`: no hit.
