# Notification (bell) — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/me/notification/`, next to
`packages/shared/src/me/address/`) and `apps/api/src/modules/application/me/notification/notification.route.ts`,
mounted in `me.route.ts` like `/addresses` (`apps/api/src/modules/application/me/me.route.ts:49-52`). Base path
`/api/app/me/notifications`. Error envelope: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose (consumer) | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/` | Own notifications, newest first, page and take (popover list) | none: self-service (S01); own rows and readable categories (BR32) | 200 | 401; 400 or 422 query (`withListWindow`, `zListTake`) | implemented |
| GET | `/unread-count` | Own unread count (bell badge) | same | 200 | 401 | implemented |
| POST | `/:slug/read` | Mark one notification read (row click) | same; `forbidActAs` | 200, the notification | 401; 403 `ACT_AS_BLOCKED`; 404 unknown slug, another account's row, or a category the token cannot read (AB4, AB6) | implemented |

The account is the token account (`getAccountId`, `apps/api/src/modules/application/me/me.controller.ts:9-10`). In
act-as the two GET routes stay allowed and return the target account's rows, as the other `me` reads do; only the POST
route is refused (`forbidActAs`, 403 `ACT_AS_BLOCKED`), so an act-as session never changes the target's read state
(AC45). No route takes an account id.

## Scope filter (BR32)

Every query has `account_id = <token account>` and `category IN <readable categories>`. Readable categories are the
PO categories whose read key the token holds (`purchase:po:fragrance:read`, `purchase:po:import:read`,
`purchase:po:local:read`, from `PERMISSIONS` in `packages/shared/src/rbac/permissions.ts`). A system position reads
every category, as `purchaseOrderCategoriesForAction` does (`purchase/internal/purchase-order.shared.ts:147-152`). With
no readable category, the list is empty and the count is 0 (no 403: the bell is self-service).

The `me` service maps keys to categories from `@erp/shared` only. It does not import `purchase/internal`.

## List query

| Param | Values | Default |
|---|---|---|
| `page` | ≥ 1, inside `MAX_LIST_WINDOW` (`packages/shared/src/lib/boundary.ts:90`) | 1 |
| `take` | `zListTake`, 1–500 (ADR 0026) | 50 (the bell asks 50) |

Order: `created_at` DESC, then `id` DESC (stable paging).

## Response

| Field | Source |
|---|---|
| `slug`, `type`, `created_at`, `read_at` | `notifications` columns |
| `message` | fixed text per `type` (`NOTIFICATION_MESSAGE` in `@erp/shared`, not stored): `PO_PAYMENT_RECORDED` → "Pembayaran tercatat, cek PO Tracking produksi"; `QC_COUNT_DIFFERENCE` → "Selisih hitung QC"; `QC_RECEIVE_DIFFERENCE` → "Selisih terima fisik QC" |
| `po.slug`, `po.po_number` | `purchase_orders` through `po_id` |
| `payment.amount`, `payment.currency` | `purchase_order_payments.amount` through `payment_id`; `purchase_orders.currency`. Null for the QC types |
| `count_difference` | the count through `count_id`: transport, shipment reference, item, unit, and the Selisih (lot-inspection BR34). Null for the other types |
| `receive_difference` | the QC receipt through `receipt_id`: shipment slug, transport, shipment reference, and per differing item the name, unit, reference, received quantity, difference, and `is_absent` ([receive-quantity-difference](../qc/receive-quantity-difference/README.md) BR4, BR8). Null for the other types; optional in the schema, so a response from an older API still parses |

Each row carries exactly the source of its `type`; the response schema refines this (`ResponseNotificationSchema`), and the database CHECK `notifications_source_check` backs it.

The list response uses the standard paged shape: `items`, `total`, `page`, `take`. The count response is `{ unread_count }`.
Mark read answers the row with `read_at` set. A repeat answers the same row with its first `read_at` (idempotent, no key).

## Write path

No endpoint creates a notification. Three services write them through `notifyAccounts` (`apps/api/src/lib/notification.ts`): the payment record (`flow.md#fan-out`), the QC count with a Selisih (lot-inspection BR34), and the QC `Terima Fisik` with a difference ([receive-quantity-difference](../qc/receive-quantity-difference/README.md) BR4). The two QC writers share the recipients of [receive-quantity-difference](../qc/receive-quantity-difference/README.md) BR5 (`qcDifferenceRecipients`).

## Activity log

Mark read is a self-service write. The `me` writes log activity (`address.controller.ts:24`, `:33`), and every POST
handler logs (AGENTS.md → Backend rules). The handler calls `logActivity(c, "UPDATE", "Notifikasi dibaca")` only when
the row changed from unread to read; a repeat logs nothing.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-11 | New query, param, and response schemas under `packages/shared/src/me/notification/`; enum `NotificationType` in `packages/shared/src/enums.ts` | no (new endpoints) | termin-tracking S4 plan |
| 2026-12-16 | `NotificationType` + `QC_COUNT_DIFFERENCE`; response field `count_difference`; `payment` nullable | additive for the reader | lot-inspection plan |
| 2026-12-21 | `NotificationType` + `QC_RECEIVE_DIFFERENCE`; optional response field `receive_difference` | no (additive, optional) | [2026-12-21-qc-receive-quantity-difference](../../plans/2026-12-21-qc-receive-quantity-difference.md) |
| 2026-12-28 (planned) | `NotificationType` + `PO_PAYMENT_TERM_REMINDER`; optional response field `payment_term_reminder` (PU5) | no (additive, optional), as the 2026-12-21 change | [2026-12-28-purchase-payment](../../plans/2026-12-28-purchase-payment.md) |

## Delta — payment term reminders (PU5)

Status: planned (`docs/plans/2026-12-28-purchase-payment.md`). Rules: [purchase/payment](../purchase/payment/README.md) BR12–BR15, BR21.

| Item | Change | Status |
|---|---|---|
| Scope filter (BR32) | reminder rows also need `purchase:payment:read`: without the key (and not a system position), the `where` adds `type: { not: "PO_PAYMENT_TERM_REMINDER" }`. The list, the count, and mark read use the same filter, so mark read of such a row answers 404 (payment AB4) | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| `message` | `PO_PAYMENT_TERM_REMINDER` → "Pengingat jatuh tempo pembayaran" (`NOTIFICATION_MESSAGE`) | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| `payment_term_reminder` | `{ term_slug, term_number, due_date, offset_days, remaining_amount, currency, missing_invoice }` from `purchase_order_payment_reminders` through `reminder_id` (snapshot at job time, payment BR21). `null` for the other types; optional in the schema, so a response from an older API still parses. The `superRefine` adds: set ⇔ `type === "PO_PAYMENT_TERM_REMINDER"` | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| Write path | a fourth writer: the daily reminder job (`purchase/payment/reminder/payment-reminder.service.ts`) through the new batch helper `notifyAccountsBatch` in `src/lib/notification.ts` ([payment flow.md](../purchase/payment/flow.md) → Daily reminder job) | planned (`docs/plans/2026-12-28-purchase-payment.md`) |

## Postman

Folder `Me / Notifications` in `apps/api/docs/postman/erp-flamboyan.postman_collection.json`: list, unread count, mark read.
