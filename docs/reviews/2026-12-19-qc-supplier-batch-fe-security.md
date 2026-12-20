# Security review: fe track of the QC supplier batch (T14–T17)

Date: 2026-12-19
Branch: feature/qc-receiving-final-decision-fe
Plan: docs/plans/2026-12-19-qc-supplier-batch.md (task T18)
Position: FE (self-review; the builder reviews its own work, so the CODE review of another model family still runs)
Diff reviewed: d40eb5d7b..ac92929ea (T14 d6cb84b9c, T15 dd621d18c, T16 e3fa82829, T17 ac92929ea)

Scope: apps/web/src/features/qc/incoming, apps/web/src/test/qc
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: `bun run check:security` on the merge base with `origin/main` runs at the orchestrator O7 (result in the plan ledger).
Status: PASS

## Entry points reviewed

Entry points reviewed: 3

| Screen | Component → hook → service | Backend route | Keys |
|---|---|---|---|
| Ubah Terima Fisik | `IncomingBatchDialog`, `IncomingBatchNotice` → `useIncomingSupplierBatch` (`useLotCommandRecovery`) → `updateSupplierBatches` | `PATCH /qc/incoming/:slug/supplier-batches` | `qc:incoming:receive` + PO category `read` and `receive` |
| Keputusan Akhir, batch gate | `FinalLotDialog` → `useIncomingDecide` → `decideFinal` | `POST /qc/incoming/:slug/final-decisions` | `qc:incoming:release` + PO category `read` (unchanged) |
| Tindak Lanjut Hold, "Tolak seluruh lot" | `OpenDecisionDialog`, `DecisionLotForm`, `DecisionHoldPanel` → `useIncomingDecisionForm` → `decide` | `POST /qc/incoming/:slug/decisions` (`REJECT_LOT`) | unchanged (release key, BR36) |

The `PATCH` route and the 422 `QC_SUPPLIER_BATCH_REQUIRED` gate come from the be track. They are not on this branch. The service is
checked against `docs/modules/qc/final-decision/api.md:17-18`. Verify after merge: the route calls `requirePerm` with
`qc:incoming:receive` and checks the PO category `read` and `receive` keys (BR46, AB19); the gate refuses before any write (AB20).

## Checklist

### 1. Authorization (FS01)

- "Ubah Terima Fisik" shows only with `has(PERMISSIONS.qc.incomingReceive)`, the PO category `read` key, and the PO category `receive`
  key (`receiveAllowed`, `incoming-detail.tsx:89-92`), and only while a lot is open (`isLotBatchOpen`). These are the keys of
  `Terima Fisik`, from `PERMISSIONS` and `poPermission`. No raw key string.
- "Kirim Ulang" of the page notice needs the same keys (`IncomingBatchNotice`, `allowed`). The hidden-detail notice passes
  `allowed={false}`, so it offers no resend.
- "Lihat" in the dialog needs the PO category `read` key (`canPreview`), as in `Terima Fisik`.
- No new route, sidebar entry, or super-admin bypass. The page guard of `/qc/incoming/$slug` is unchanged.
- The UI layers are UX only. The server stays the boundary (verify after merge, above).

### 2. Tokens and session (FS02, FA07)

- No token, key, or entry goes to Web Storage, a URL, a log, or a query key. `useIncomingSupplierBatch` keeps no draft
  (`draftOf: () => null`). No server-side store write.

### 3. Transport and auth errors (FS07, FS08, FD03)

- The only new call is `apiFetch` in `incoming.service.ts` (`updateSupplierBatches`), with `isCurrent` and
  `throwOnUnknownOutcome`. No own `fetch`, no own refresh, no new retry.

### 4. Env and bundle (FS05)

- No `import.meta.env` or `VITE_*` value changed.

### 5. Rendering untrusted content (FS03)

- The batch, the account of a batch change, and the lot code render as React text (`incoming-count-history.tsx`,
  `incoming-lot-quantities.tsx`, `incoming-batch-dialog.tsx`, `supplier-batch-alert.tsx`). No `dangerouslySetInnerHTML`.
- No print builder changed. The `Penyerahan` print reads the batch through the existing builder that escapes every value.
- `setTimeout` takes a function only (focus of the `Alert`). No `eval`, no `new Function`, no new `href` or `target="_blank"`.

### 6. Redirects (FS04)

- No new `navigate`, `next`, or `window.location`. The dialog is page state, not a search param.

### 7. Errors (FS06)

- Refusals show the backend message at the field (`showQCApiError`, `applyQCIssues`) or a fixed Indonesian `Alert`. No stack, no
  object dump, no `console` call.

### 8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12)

- The request holds only `lots[]` with `lot_slug`, `expected_supplier_batch`, and `supplier_batch`, plus the key. The shared
  schema is strict (AB16): no quantity, box line, item, or Surat Jalan field goes out. Closed lots render as text and are not in
  the body (BR41, BR44).
- `expected_supplier_batch` is the batch that the dialog showed. It is a concurrency check, not an authority; the server compares it
  and answers 409 `STALE_VERSION` (AB18).
- The client check (`RequestCheckSchema.safeParse`) is UX only. The server validates the same schema (FF05).
- FS10: the key comes from the payload (`useCommandOutcome` → `commandKey.keyFor(payload)`). One payload keeps one key; a changed
  payload gets a new key; a confirmed change resets it. The page owns the attempt, so a closed dialog keeps its key and body.
- FS12: a lost answer keeps the attempt. The dialog reopens read-only with the sent batches (`valuesOf` with the attempt). "Kirim
  Ulang" resends the same key and body. Only `STALE_VERSION`, `QC_STATE_INVALID`, `QC_SUPPLIER_BATCH_DUPLICATE`, and
  `QC_SUPPLIER_BATCH_UNCHANGED` unlock the form (`ui.md:121`). The other writes of the page stay locked while it is uncertain
  (`locked`, `pending`).
- `QC_SUPPLIER_BATCH_REQUIRED` is a sure refusal of both decision commands. This is safe also if the server checks it before the
  replay: a committed first attempt had a batch, and a batch cannot be emptied (BR42), so a resend of it cannot get this code.
- The disabled "Simpan & Transfer", the disabled "Tolak seluruh lot", and the Enter guard are UX. The server gate refuses a direct
  request (AB20, verify after merge).
- FS11: no new search param or path segment.

### 9. Uploads and downloads

- No upload area in "Ubah Terima Fisik". "Lihat" uses `AttachmentPreviewDialog`, unchanged.

### 10. Dependencies

- No package changed. `bun run check:audit` is not needed.

## ui.md check (L230)

Every Elements row and permission matrix line of the change 2026-12-19 against the components.

| ui.md row | Component | Result |
|---|---|---|
| `ui.md:58` "Ubah Terima Fisik" button | `incoming-detail.tsx` `canEditBatch`, outline `Button` | match |
| `ui.md:59` "Lot / Batch" cell | `incoming-lot-quantities.tsx:72-73` | match |
| `ui.md:60` step box "Keputusan Akhir" | `incoming-lot-work.tsx` `finalBadge` | match; note 1 closed |
| `ui.md:61` "Riwayat" row | `incoming-count-history.tsx` (`slug` key, `from ?? "-"`) | match |
| `ui.md:115` Hint | `QCDialogHeader` description | match |
| `ui.md:116` Packing List, Surat Jalan | `StoredDocuments` and the Surat Jalan text, no upload area | match |
| `ui.md:117` Item | item group, "Tidak datang" | match; note 2 closed |
| `ui.md:118` Lot | `boxesText`, `LotPlace` | match |
| `ui.md:119` Batch supplier, open lot | `InputForm`, `changedLines`, schema messages, field mapping of refusals | match |
| `ui.md:120` Batch supplier, closed lot | text with "-" and `ClosedLotStatus` | match |
| `ui.md:121` Simpan | off while unchanged; 409 `Alert`; the four sure refusals | match |
| `ui.md:122` Batal | `useLotDialogGuard`, `LotDiscardDialog` | match |
| `ui.md:206` Alert, Keputusan Akhir | `SupplierBatchAlert` (warning) | match |
| `ui.md:207` Simpan & Transfer | `waiting || batchMissing`; Enter guard | match |
| `ui.md:208` Tindak Lanjut Hold | `rejectOff`, `notice`, `rejectBlocked` | match |
| `ui.md:209` 422 from the server | `batchRefused` / `batchRefusedAt`, `onRefused` reload | match |
| `ui.md:244` matrix: Ubah Terima Fisik | `receiveAllowed` | match |
| `ui.md:245` matrix: see the batch and "Riwayat" | the page read guard, unchanged | match |
| `ui.md:246` matrix: Keputusan Akhir, "Tolak seluruh lot" | release key gating of BR36, unchanged | match |

Notes for the CODE review (not security findings):

1. FE-N1, closed. `ui.md:47` says the step box shows "Batch supplier belum diisi" "in place of" "Menunggu keputusan rilis". The
   component kept the badge and added a note below it. Fix: the warning badge of a ready lot without a batch says "Batch supplier
   belum diisi" (`finalBadge`); the button stays (BR43). Test: `incoming-lot-status.test.tsx`, case "AC53 ... in place of Menunggu
   keputusan rilis, and keeps its button (ui.md:47)", red before the fix, green after it.
2. FE-N2, closed. `ui.md:117` says an item that did not come shows "only its name and 'Tidak datang'". The component also showed
   "Jumlah dikirim supplier" (or "Jumlah surat jalan") with the quantity. Fix: that item shows only its name and "Tidak datang".
   Test: `incoming-batch-dialog.test.tsx`, case "AC51 an item that did not come shows only its name and Tidak datang, without its
   quantity (ui.md:117)", red before the fix, green after it.
3. `incoming-detail.tsx` is 435 lines (F003 advisory warn; 417 lines before T15).

## Coverage (owasp.md)

- Idempotency: not found. One `idempotency_key` per payload, owned by the page, reset after a confirmed change (FS10). A disabled
  button is not the guard.
- Race conditions: not found. A lost answer keeps the key and the body; the other writes of the Incoming stay locked (FS12). A
  stale batch answers 409 `STALE_VERSION` (server).
- N+1: not found. One `PATCH` per save with all changed lots; no request per row (FD06). The service test asserts the exact call
  list (FQ07).
- A01 Access control / API1 / API5: not found. The button and the resend check the receive keys; the server stays the boundary
  (verify after merge).
- A02 Misconfiguration / API8: n/a, no change of env or headers.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. React text only; no HTML output changed.
- A06 Insecure design / API6: not found. The batch gate is in the server too (AB20, verify after merge).
- A07 Authentication / API2: not found. No token handling changed.
- A08 Data integrity: not found. The body has only the batch lines; the strict schema refuses other fields (AB16).
- A09 Logging and alerting: n/a. No `console` call.
- A10 Exceptional conditions: not found. A failed refresh after a save shows "Batch supplier tersimpan. Data terbaru gagal dimuat."
  with "Muat Ulang".
- API3 Object properties: not found. The response is parsed with the shared schema (`parseIncoming`).
- API4 Resource consumption: not found. The shared schema limits the batch to 100 characters and refuses NUL (AB22).
- API7 SSRF, API9 Inventory, API10 Third-party APIs: n/a.

## Checks run on ac92929ea

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`: exit 0.
- Affected tests, `vitest.ui.config.ts`: 7 files, 148 tests passed, exit 0.
- Affected tests, `vitest.logic.config.ts`: 4 files, 62 tests passed, exit 0.
- `bun run check:parity`: 0 error, 0 warn, exit 0.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: 0 error, 3 warn (F005, F003 ×2); 516 files, 5101 tests passed,
  exit 0.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: no hit, exit 0.

## Checks run after the FE-N1 and FE-N2 fixes

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: 0 error, 3 warn (F005, F003 ×2); 516 files, 5101 tests passed,
  exit 0.
- `vitest.ui.config.ts src/test/qc`: 44 files, 961 tests passed, exit 0.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: no hit, exit 0.
- `bun run check:parity`: 0 error, 0 warn, exit 0.

## Re-review of the CODE fix deltas (418217631..3040ec717)

Position: FE holder session (orchestrator), 2026-12-19. Skill: frontend-security-review, applied to the deltas of the CODE review loop.

- Deltas: the r1 fixes `418217631..92022a04c`, the sync merge `c7f11d6aa` (plan-branch user decisions; conflict resolutions only), the r2 fixes `c7f11d6aa..b97d3e698`, and the r3 fix `3040ec717`.
- The CODE reviews r2 and r3 (codex `gpt-6.3-astra`, `docs/reviews/2026-12-19-qc-supplier-batch-code-fe-r2.md` and the r3 record) each gave an OWASP coverage of the delta. r2 marked A06, A08, and A10 as found through F1–F3 (a closed lot that stays a field, an automatic dialog over an unknown save, a lost dialog after a refusal). The r2 fixes closed them, and r3 found none of those classes again.
- Checked again here: the permission gating is unchanged (`incomingReceive` and the PO category read and receive keys on the opener, the dialog, and the resend); the batch is rendered as text; the body still has only `lot_slug`, `expected_supplier_batch`, and `supplier_batch`; the key per open and the kept payload of an unknown attempt are unchanged (FS10, FS12); a 403 or 404 still hides the detail and the dialog (`hideDetail` wins over the batch `pending`); "Lihat" stays behind `canPreview`. No new storage, URL, redirect, raw HTML, or env read.
- Findings of this re-review: none.

Checks on 3040ec717: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (0 error, 3 warn: F005, F003 ×2; 5115 logic tests); `vitest.ui.config.ts src/test/qc` 44 files, 987 tests passed; `verify-greps.ts --include-ui` no hit.

## Re-review of the CODE branch fix deltas (966bbac73..464a6c578)

Position: FE holder session (orchestrator), 2026-12-19. Skill: frontend-security-review, applied to the deltas of the CODE branch reviews r1 to r4 and the QA browser check.

- Deltas: the branch r1 fixes `07564f1f2` (the batch Alert gets "Muat Ulang"), `7261cd71c` (the batch dialog reads again after `QC_STATE_INVALID` and shows a failed read), `1fb2acfaa` (the Penyerahan batch cell wraps), `cbaa438cf` (an errored batch field validates again on change), the branch r2 fixes `0c657b4ed` (the Keputusan Akhir Alert shows a failed read) and `c4073f6fb` (the hold Alert "Muat Ulang" runs the plan refresh cycle), the branch r3 fix `2f0b25664` (the failed read stays through a lot change), the QA browser fix `5ef5dc312` (the Label of an outcome option that is off dims), and the branch r4 fix `464a6c578` (a 422 refusal stays per lot through a lot change).
- A01: no gate changed. "Muat Ulang" runs the same `GET /qc/incoming/:slug` as the page, under the same keys; no new endpoint or write.
- A05: the batch stays React text; `whitespace-pre-wrap` changes only the layout. The new failure lines are constant text.
- A08, A10: a failed read never counts as an answer. The Alert keeps the gate closed and shows the failure until a read succeeds, also through a lot change (`2f0b25664`, `464a6c578`; CODE branch reviews r3 F1 and r4 F1). A lot refused with `QC_SUPPLIER_BATCH_REQUIRED` keeps "Simpan" off until a read succeeds, also when the detail still shows its old batch. The hold dialog keeps "Simpan" off until a read succeeds. The entries stay (L472). The request body, the key per open, and the kept payload of an unknown attempt are unchanged (FS10, FS12).
- No new storage, URL parameter, redirect, raw HTML, or env read.
- Findings of this re-review: none.

Checks on 2073efdaa (plan branch after the r2 merges): `bun scripts/check-parity.ts --strict` 0 errors, 0 warnings; web typecheck exit 0; `vitest.ui.config.ts src/test/qc` 44 files, 1001 tests passed. The worker ran the web gate on c4073f6fb: exit 0 (5127 logic tests).

Checks on 464a6c578 (branch -fe after the r4 fix): `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0; `vitest.ui.config.ts src/test/qc` 44 files, 1003 tests passed; `verify-greps.ts --include-ui` no hit. Logs `/tmp/qc-supplier-batch/fe/br4-*.txt`.
