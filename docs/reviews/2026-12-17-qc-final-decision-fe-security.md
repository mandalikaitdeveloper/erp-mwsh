# Security review: fe track of the QC final decision (T6–T9)

Date: 2026-12-17
Branch: feature/qc-receiving-final-decision
Plan: docs/plans/2026-12-17-qc-final-decision.md
Position: FE

Scope: apps/web/src/features/qc, apps/web/src/lib/draft-store.ts
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: `bun run check:security` on the merge base with `origin/main` (result in the plan ledger, row T10).
Status: PASS

## Entry points reviewed

| Screen | Hook → service | Backend route | Keys |
|---|---|---|---|
| Cek Kuantitas | `useIncomingCount` → `count` | `POST /qc/incoming/:slug/counts` | `qc:incoming:count` + category `read`, `receive` |
| Cek Kualitas | `useIncomingDecide` → `decide` | `POST /qc/incoming/:slug/decisions` | `qc:incoming:decide` + category `read` |
| Keputusan Akhir | `useIncomingDecide` → `decideFinal` | `POST /qc/incoming/:slug/final-decisions` | the same; samples also `qc:issue:write` |
| Unggah BA Kuantitas | `useBaUpload` → `upload` | `POST /qc/attachment/COUNT/:slug` | `qc:incoming:count` + category `receive` |
| Laporan and BA Kuantitas | `useActionLotPrint` | the detail that the page has already | `qc:incoming:read` + category `read` |

## Entries on the device (BR21)

`lib/draft-store.ts` keeps the entries in IndexedDB. A draft has quantities, reasons, and the photo copies of one form. It has no token, no
idempotency key, and no permission (FS02). The key holds the account id, so the screens show a draft to its own account only. A person with
access to the browser profile of a shared device can still read it. A draft ends with a save, with "Mulai dari awal", or after 7 days.

### Coverage (owasp.md)

- Idempotency: not found. Each save keeps one key and one body per attempt, owned by the page (FS10, FS12). A draft never holds the key.
- Race conditions: not found. While a save is uncertain, the draft waits, and the other writes of the Incoming are closed.
- N+1: not found. No request per row.
- A01 Access control / API1 / API5: not found. The buttons check the keys above. The server stays the boundary.
- A02 Misconfiguration / API8: n/a, no change of env or headers.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. No `dangerouslySetInnerHTML`. The new prints use `renderDocumentPrintHtml`, which escapes every value.
- A06 Insecure design / API6: not found. The form stops a save while the lines differ from Total Reject, and the server refuses it too.
- A07 Authentication / API2: not found. No token storage changed.
- A08 Data integrity: not found. The form sends no GOOD, total, warehouse, recommendation, or BA number (FS09).
- A09 Logging and alerting: n/a. No `console` call.
- A10 Exceptional conditions: not found. A browser that refuses storage keeps the old question "Buang perubahan?".
- API3 Object properties: not found. A draft holds the photo copy without the place data of the phone.
- API4 Resource consumption: not found. The limits of the shared schemas apply.
- API7 SSRF, API9 Inventory, API10 Third-party APIs: n/a.

## Delta: Terima Fisik with boxes (T14)

- The dialog uses the same hook, service, idempotency key, and uncertain state as before. A resend keeps its key and payload (FS12).
- `received_qty` is the total of the typed boxes. The server checks it against the lines again (FF05, S10).
- Cek Kuantitas reads the boxes from the Incoming detail. No new storage, route, permission, or HTML output.

## Delta: boxes as text, documents of Terima Fisik (T17)

- The receive keeps its idempotency key and payload while the outcome is uncertain (FS12). `QC_PACKING_LIST_REQUIRED` unlocks the form, because nothing is saved then.
- The opened boxes are computed in the form, and the server checks the minimum again (FF05).
- No new storage, route, permission, HTML output, or dependency.

## Delta: the release key (BR36)

- FS01: "Keputusan Akhir", "Putuskan", "Tolak seluruh lot", and the Release of a held lot show only with `qc:incoming:release`. The server checks the key again.
- FS04, FS11: the link of "Putuskan" holds the lot slug and a step from a fixed list. `parseIncomingWorkSearch` drops every other value.
- No new storage, HTML output, or dependency.

## Delta: the receipt by the warehouse (BR37–BR40)

- FS01: "Terima" shows only with `qc:penyerahan:receive` and `can_receive` of the server. The server checks both again.
- FS10, FS12: the detail page owns the key and the payload. A lost answer locks the values, and "Kirim Ulang" sends the same request.
- FF05, FS09: the request has the typed quantities and the reason only. The difference on the screen is for display.
- FS03: the receiver and the reason go to the print through the builder that escapes every value.
- FS11: the URL holds the tab, the search, and the page. No new storage or dependency.
