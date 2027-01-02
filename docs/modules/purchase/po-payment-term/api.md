# Payment per term — API

Status: implemented ([plan](../../../plans/2027-01-02-po-payment-term.md))
Delta on two existing endpoints and on the PO detail read. No new endpoint, no new permission key.

| Method | Path | Permission | Change | Rule |
|---|---|---|---|---|
| POST | `/api/app/purchase/po/:slug/payments` | `purchase:po:<category>:pay` (route: any category pay key; service: the PO category) | The request adds `term_slug`, `remainder_choice`, and `new_term_due_date` | BR1, BR2, BR5, BR6, BR7 |
| POST | `/api/app/purchase/po/:slug/payments/:payment_slug/cancel` | same | The replay removes every created term that no active payment fills | BR8 |
| GET | `/api/app/purchase/po/:slug` | `purchase:po:<category>:read` | `payment_terms[]` adds `created_by_payment_slug`; `payments[]` adds `remainder_choice` | BR6, BR7, BR8 |

Both write endpoints return the PO detail (existing). The consumer is the PO detail, its `Catat Pembayaran` dialog, its
terms card, and its `Batalkan Pembayaran` dialog (`ui.md`).

## Contract changes

All in `packages/shared/src/purchase/po/po.schema.ts`.

### Request `RequestPurchaseOrderPaymentCreateSchema` (`:457`)

| Field | Type | Meaning | Rule |
|---|---|---|---|
| `term_slug` | string, 1–255, required | The target term that the dialog named. It must be the earliest open term | BR1, BR2 |
| `remainder_choice` | `"KEEP" \| "MOVE"`, optional | The remainder choice. The server reads an absent value as `KEEP` | BR5 |
| `new_term_due_date` | `zDate`, optional | The due date of the new term. Required when `MOVE` needs a new term (BR6) | BR6 |

`term_slug` is required: the web app and the API release together, and the request names its target (BR2). The strict
schema keeps refusing unknown fields (400).

### Response fields (additive, H06, L212)

| Field | Type | Meaning | Rule |
|---|---|---|---|
| `payment_terms[].created_by_payment_slug` | string, nullable, optional | The slug of the payment that created the term; `null` for a planned term | BR6, BR8 |
| `payments[].remainder_choice` | `"KEEP" \| "MOVE"`, nullable, optional | The stored choice; `null` for a payment recorded before the release and for a LEGACY payment | BR7, BR10 |

The choice values come from one exported schema, `PurchaseOrderPaymentRemainderChoiceEnumSchema`. It mirrors the Prisma enum
`PurchaseOrderPaymentRemainderChoice`, so `check:parity --strict` compares them.

### Shared allocation (`packages/shared/src/purchase/po/payment/payment-allocation.ts`)

| Input or output | Change | Rule |
|---|---|---|
| `AllocationTermInput.created_by_payment_key` | New, optional, nullable: the `id` (server) or `slug` (preview) of the payment that created the term | BR6, BR8 |
| `AllocationPaymentInput.remainder_choice` | New, optional, nullable: `KEEP`, `MOVE`, or `null` (the rule before the release) | BR5, BR10 |
| `AllocationResult.new_term` | New: `{ payment_key, amount, amount_idr }` or `null`. Money that a `MOVE` on the last open term sends to a term that does not exist yet | BR6 |
| `AllocatedTerm.amount` of a created term | `0.00` when no active payment moves money into it | BR8 |

`flow.md` → Allocation holds the steps.

## Request hash and replay (S11)

The request hash adds `term_slug`, `remainder_choice` (after the `KEEP` default), and `new_term_due_date` (or `null`) to
`{ amount, paid_on, note }`. A resend with the same key and the same values replays the first answer. Another value under the
key answers 409 `IDEMPOTENCY_CONFLICT` (existing). A resend across the release with a key of an old request hash also answers
409. The dialog keeps one key per open, so the user opens the dialog again.

## Error cases

The checks run in this order, inside the transaction, after the PO row lock. The existing checks keep their place.

| # | Condition | Status | Code or field | Message | Rule |
|---|---|---|---|---|---|
| 1 | Stored key, same hash | 200 | – | The replay | S11 |
| 2 | PO status not payable (existing) | 422 | – | `Termin Purchase Order tidak dapat dibayar pada status ini` | termin-tracking |
| 3 | `expected_version` stale (existing) | 409 | `STALE_PURCHASE_ORDER_VERSION` | existing | D14 |
| 4 | `paid_on` after today or before the PO creation day (existing) | 422 | `paid_on` | existing | termin-tracking |
| 5 | `amount` above the PO remaining (existing) | 422 | `amount` | `Nominal melebihi sisa pembayaran PO (<money>)` | BR3 |
| 6 | `term_slug` is not a term of the PO | 422 | `PAYMENT_TERM_NOT_PAYABLE` | `Termin tidak ditemukan` | BR2 |
| 7 | `term_slug` is a closed term | 422 | `PAYMENT_TERM_NOT_PAYABLE` | `Termin <n> sudah lunas` | BR2 |
| 8 | `term_slug` is a later term than the earliest open term | 422 | `PAYMENT_TERM_NOT_PAYABLE` | `Lunasi Termin <n> dulu` (`<n>` is the earliest open term) | BR2 |
| 9 | `MOVE` needs a new term and `new_term_due_date` is absent | 422 | `new_term_due_date` | `Jatuh tempo termin baru wajib diisi` | BR6 |
| 10 | `MOVE` needs a new term and the PO already has `PURCHASE_ORDER_PAYMENT_TERM_LIMIT` (20) terms | 422 | `remainder_choice` | `Maksimal 20 termin pembayaran; pilih Tetap di termin ini` | BR6; the 20-term limit of the PO and `Ubah PO` (S22) |
| 11 | `new_term_due_date` is before `paid_on` | 422 | `new_term_due_date` | `Jatuh tempo termin baru tidak boleh sebelum tanggal bayar` | A2 |
| 12 | A cancel removes a created term that has an active document | 400 | `PAYMENT_TERM_HAS_DOCUMENTS` | `Termin <n> masih memiliki dokumen; hapus dokumennya terlebih dahulu` | BR8 |

`<n>` is the 1-based position of the term in `sort_order`. Rows 6–8 store nothing. `new_term_due_date` is ignored when no new
term is needed; it is still part of the request hash. Row 11 reuses the message, code, and status of the amend check (`amend.service.ts:777-789`, `BadRequestError`).
