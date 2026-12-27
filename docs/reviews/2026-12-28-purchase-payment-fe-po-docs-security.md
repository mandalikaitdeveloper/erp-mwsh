# Frontend security review: Purchase Payment, fe-po-docs track (T37)

Plan: `docs/plans/2026-12-28-purchase-payment.md`, task T37 (self-review FE). Branch
`feature/purchase-payment-fe-po-docs`. Scan range: the fe-po-docs commits `207bbd2262..HEAD` (T34 `ec63fa97e1`,
T35 `86c842708d`, T36 `a9faa89204`). The reviewer is the builder (self-review, FE holder): a self-review never closes
the CODE gate; T38 hands the track to the cross-family CODE review.

Scope: apps/web/src/features/purchase/po (term documents, payment dialog document step, po.service upload) and their tests in apps/web/src/test/purchase/po
Skill: frontend-security-review

## Entry points reviewed: 5 production files and 1 deleted file

| Screen or action | Component → hook → service | Backend route and permission key |
| --- | --- | --- |
| Side panel `Tambah Dokumen` (PO detail) | `TermDocumentPanel` → `useActionPurchaseOrderTermDocument().upload` → `po.service.uploadTermDocument` | `POST /purchase/po/:slug/payment-terms/:term_slug/documents` (multipart), `purchase:po:<category>:document`. Route side: verify after merge (be track) |
| Panel trigger "Tambah dokumen" | `POPaymentTermRow` (`<Can perm={documentPermission}>`, `documentActionsEnabled`) → `onAddDocument` → `po-detail.tsx` | UX layer only; the route is the boundary |
| Payment dialog, step Dokumen | `RecordPaymentDialog` → `PaymentDocumentFields` (`<Can perm={documentPermission}>`) → same upload hook and service, after the payment save | same route; the first term comes from `recorded_payment.first_term_slug` of the server response |
| Form schema | `TermDocumentFormSchema`, `toTermDocumentRequest` (UX validation and body builder) | the server validates again (`RequestPurchaseOrderTermDocumentSchema`, BR11) |
| Removed dialog | `term-document-upload-dialog.tsx` deleted; no import remains | – |

## Checklist

1. Authorization (FS01): this track adds no route and no screen. The trigger keeps both UI layers (`documentActionsEnabled`
   and `<Can perm={documentPermission}>`). The payment dialog step keeps `<Can>` too. All keys come from `poPermission(...)`;
   no raw string, no new super-admin logic. The backend `requirePerm` is the boundary. Route side: verify after merge.
2. Tokens and session (FS02, FA07): no added line matches `localStorage`, `sessionStorage`, `console.`, `import.meta.env`,
   or `fetch(` (grep on the added lines of the range). Nothing goes to a URL, a log, or a query key.
3. Transport (FS07, FS08, FD03, FA02): the upload goes through `po.service.uploadTermDocument` and `apiFetch` with
   `formData`; the 413 mapping is unchanged. No new `fetch`, no refresh logic, no 401, 403, or 429 change.
4. Env and bundle (FS05): no new `VITE_*` value.
5. Rendering (FS03): no `dangerouslySetInnerHTML`, `innerHTML`, `href`, or `eval` added. The file name, title, invoice
   number, and server messages render as React text nodes (escaped).
6. Redirects (FS04): none added.
7. Errors (FS06): no `error.stack`. The panel shows form field messages, the 409 conflict text, or `error.message` of an
   `ApiClientError`; an unknown error shows the generic text "Unggahan gagal. Coba lagi.".
8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12):
   - The request carries `document_type`, `title`, `idempotency_key`, `file`, and `invoice_number` and `invoice_date`
     only for `SUPPLIER_INVOICE` (service and `toTermDocumentRequest`, tested). No owner, status, uploader, or total is
     sent. The schema checks (BR11, date not after today in Asia/Jakarta) are UX; the server answers 422 (AC28).
   - The panel body mounts per open: one `crypto.randomUUID()` key per open (FS10, tested). `Kirim Ulang` after a lost
     answer sends the same attempt (same file, body, and key) and the form stays read-only while uncertain (FS12, tested).
     A new open gets a new key (tested). The key is reset by the unmount after a success.
   - See findings F1 and F2: the key does not change when the user edits the payload after a confirmed failure.
   - A disabled button is not the guard: the server key check is. The panel also blocks the close while the request runs.
   - No personal data in a URL (FS11): none added.
9. Uploads (DS-N03): the file input stays hidden behind a `Button` in `TermDocumentDropzone` (unchanged). The browser
   checks size and MIME as UX (`validateTermDocumentFile`); the file name is used only as the default title text, never as
   a path or a storage key. The server checks size, MIME, and magic bytes.
10. Dependencies: none added.

## Coverage (owasp.md)

- Broken access control: UI layers present; boundary is the backend `…:document` key (verify after merge).
- Injection and XSS: no HTML sink; text nodes only.
- Idempotency and race conditions: one key per panel open and per payment dialog open; lost-answer path keeps key and
  payload (panel). Double submit is not guarded by the disabled button alone. Findings F1 and F2 cover the key after an edit.
- N+1: no API call per row or in a loop; one upload per submit (exact call assertions in the tests).
- Sensitive data and logging: none added.

## Findings

Severity follows real impact. Both findings need a server answer to decide whether they bite; the fix is small.

1. **F1 — `record-payment-dialog.tsx` (`uploadDocument`, `uploadKey`) and `payment-document-fields.tsx`: the key stays
   after the user edits the document draft (FS10). Should fix.**
   After the payment is saved (`saved` state) the document fields are enabled again (`disabled={readOnly && !saved}`).
   A failed upload then lets the user change the file, type, title, invoice number, or date and press `Coba unggah lagi`.
   The retry sends the new payload with the first key. If the first request committed with a lost answer, the server
   answers 409 `IDEMPOTENCY_CONFLICT`; if it did not commit, the server may still hold the key (verify after merge).
   The pattern comes from T8; T36 adds the invoice fields to the payload, so more edits can trigger it.
   Risk: a confusing 409 on a retry, not a duplicate or a data leak (the server stores one row per key).
   Proposed fix: derive the key from the payload (the `keyFor(JSON.stringify(...))` pattern of `request-correction-dialog.tsx`),
   or keep the draft read-only after the first send of the upload. Add a test: an edited draft sends a new key; an
   unchanged retry sends the same key.
2. **F2 — `term-document-panel.tsx` (`uploadKey`, `send`): the key stays after a confirmed failure and an edit (FS10).
   Should fix, or accept as designed.**
   After a 422, the user fixes a field and submits again with the same panel-open key. `ui.md` says "one per panel open;
   `Kirim Ulang` keeps it", and the 409 text tells the user to close the panel. A 422 stores nothing, so the server
   normally has no key row to conflict with (verify after merge). Risk: the same 409 as F1 if the server records a key on a
   rejected request.
   Proposed fix: rotate the key when the attempt payload differs from the last sent attempt (compare file, `body`),
   keep it for `Kirim Ulang`. Add a test next to the key test of `term-document-panel.test.tsx`.
   **Disposition (F1, F2): accepted and fixed in `28ee92e257`.** A new hook `use-payload-idempotency-key.ts`
   (`usePayloadIdempotencyKey`, `termDocumentPayloadId`) gives one key per mounted component and renews it when the payload
   (term, file name, size, type, `lastModified`, request body) changes. The panel and the payment dialog call it at send time.
   A resend of the same payload keeps the key (`Kirim Ulang`, `Coba unggah lagi`, a retry after a confirmed failure).
   Tests: `term-document-panel.test.tsx` "F2: after a confirmed failure a changed payload gets a new key; an unchanged retry
   keeps the key" and `record-payment-dialog.test.tsx` "F1: an edited draft sends a new key; an unchanged retry keeps the
   key" (both failed first: `expected … not to be …`, then passed). The existing key tests stay green.
3. **F3 — `term-document-panel.tsx` close of an uncertain panel. Nit, no fix needed.** The text "Periksa daftar dokumen termin
   sebelum mengunggah lagi agar tidak ganda." is not in `ui.md`; the spec only names DS-M07. The wording does not affect
   security.

## Checked, no issue

- Authorization: trigger `<Can>` and `documentActionsEnabled`, payment step `<Can>`; keys from `poPermission`.
- Tokens: no Web Storage, no env, no log.
- Integrity: invoice fields only for `SUPPLIER_INVOICE`; no authority field; key lifecycle per open; lost-answer resend.
- Rendering: no HTML sink; no redirect; no personal data in a URL.

Section result: F1 and F2 fixed in `28ee92e257`; F3 accepted (wording of a DS-M07 close question that `ui.md` leaves open; no code change); no Must-fix finding.
Remediation: F1 and F2 use `usePayloadIdempotencyKey` (above); F3 none needed.
Findings: F1 (FS10, record-payment-dialog.tsx), F2 (FS10, term-document-panel.tsx), F3 (nit, accepted).
Re-review: after `28ee92e257` and the CODE review r1 fix `1f1b29717d` (the payload id uses the identity of the selected File object, not its metadata, so a replaced file with equal name, size, type, and lastModified gets a new key; test `use-payload-idempotency-key.test.ts`, RED then GREEN): web gate exit 0 (632 files, 7813 tests), `test:ui src/test/purchase/po/components` exit 0 (62 files, 858 tests), `verify-greps --include-ui` no hit, and `bun run check:security -- --base 6649d73614 --head HEAD`: `security-quality: PASS (53 changed files, 1 security scope(s))`.
Status: PASS
