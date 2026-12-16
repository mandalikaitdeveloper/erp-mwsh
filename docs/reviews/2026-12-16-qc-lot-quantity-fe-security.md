# Security review: fe track of the QC lot quantity plan (T20–T28)

Date: 2026-12-16
Branch: feature/qc-lot-inspection
Plan: docs/plans/2026-12-16-qc-lot-quantity.md
Position: FE
Checkpoint: T30

Scope: apps/web (apps/web/src/features/qc/incoming count, count correction, Terima Fisik, Riwayat; apps/web/src/features/purchase/tracking flags and shipment table; apps/web/src/features/me/notification bell row; shared form wrappers)
Skill: frontend-security-review
Findings: 2. Severity count: High 0, Medium 0, Low 2. See "Findings".
Remediation: both fixed in the commit of T30, each with a test.
Re-review: 153 tests of the Incoming page, its dialogs, and the attachments pass after the fixes. `bun run check:security` result: plan ledger, row T30.
Status: PASS

## Findings

1. Low, FS01 — `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`: "Terima Fisik" showed without the PO category `read` key.
   The server asks for `qc:incoming:receive` and the category `read` and `receive` keys (`qc.shared.ts`, `assertPurchaseCategory`).
   Risk: none for the data, because the server refuses with 403. A user without `read` saw a button that always fails.
   Disposition: accepted and fixed. Test: `incoming-detail.test.tsx` → "hides Terima Fisik without receive key".
2. Low, FS12 — same file: "Tambah Lampiran" and "Hapus" of a file stayed active while the result of a count is unknown.
   `ui.md` → Uncertain save says that the other writes of the Incoming wait.
   Risk: a file write can change the version that "Kirim Ulang" holds, so the user enters the count again. No double count.
   Disposition: accepted and fixed. Test: `incoming-count-to-decision.test.tsx` → "disables the attachment upload".

## After the CODE review (commits `dc0c011eb` and `7c09ae843`)

The author walked the changed files again. No new finding.

- Exceptional conditions: the dialog now shows each refusal of the server. An error of a whole list goes to the form message.
- Idempotency: a refusal that asks for a reason leads to a new key and a new body. A save that waits offline is not sent for another account. Both have a test.
- No request body, permission key, route, or storage changed.

## Scope of the walk

| Entry point | Hook → service | Backend route | Keys |
|---|---|---|---|
| Hitung Kuantitas | `useIncomingCountCommand` → `incoming-count.service.ts` `count` | `POST /qc/incoming/:slug/counts` | `qc:incoming:count` + category `read` and `receive` |
| Koreksi Hitung | the same hook → `correctCount` | `POST /qc/incoming/:slug/corrections` | `qc:incoming:count` + category `read` and `receive`, checked in the service |
| Terima Fisik | `useIncomingReceive` → `incoming.service.ts` `receive` | `POST /qc/incoming/:slug/receive` | `qc:incoming:receive` + category `read` and `receive` |
| Flags, shipment table, sheet hint | the existing tracking reads | `GET /purchase/tracking…` | `purchase:tracking:read` + category `read` |
| Bell row | the existing notification read | `GET /me/notifications` | the token account only |

No route, menu item, permission key, dependency, or `VITE_*` value is new.

### Coverage (owasp.md)

- Idempotency: not found. One key per attempt. The page owns the attempt, so the key and the body outlive the dialog. "Kirim Ulang" sends the same key and body (FS10, FS12).
- Race conditions: not found. The count and the correction share one attempt, so the page never sends two writes of one quantity. The body holds the versions of the lot and the Incoming.
- N+1: not found. One request per save. The flags and the count results come with the lists (FD06).
- A01 Access control / API1 / API5: findings 1 and 2, fixed. The server stays the boundary.
- A02 Misconfiguration / API8: n/a, no change of env or headers.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. No `dangerouslySetInnerHTML`. React escapes the notes and the typed reasons. No print builder changed.
- A06 Insecure design / API6: not found. A count above 110% needs its own confirmation, and the server asks for it too.
- A07 Authentication / API2: not found. No token storage changed. A resend reads the session again and stops after an account change.
- A08 Data integrity: not found. The form sends the boxes, reasons, versions, and key. It sends no counted quantity, difference, or minimum, so the server computes them (FS09).
- A09 Logging and alerting: n/a. No `console` call.
- A10 Exceptional conditions: not found. A lost answer is an unknown result, not a failure (DS-M07). A failed refresh after a save says so.
- API3 Object properties: not found. Purchasing reads the note and the reasons of a count, as BR32 says, and no name of the person who counted.
- API4 Resource consumption: not found. The form stops at the limits of the shared schema.
- API7 SSRF, API9 Inventory, API10 Third-party APIs: n/a.

## Element rows of this slice (L230)

Checked against the components: Incoming detail (Hitung Kuantitas, lot table, count line, Koreksi), Terima Fisik, Hitung Kuantitas,
Koreksi Hitung, PO Delivery detail and list, PO Tracking Riwayat, and the bell. Each row has its component and its key.

- The rows of the decision, HOLD, documents, and samples belong to the quality plan.
- The tables of PO Delivery and Riwayat have no card view. They scroll in their container, so the flag has one place (L533).

Open: the visual check of T29 waits for the yes of the user (FQ06).
