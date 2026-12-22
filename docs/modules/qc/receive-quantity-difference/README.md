# QC receive with a quantity difference, and its notification

Status: implemented ([plan](../../../plans/2026-12-21-qc-receive-quantity-difference.md))
Owner modules: backend `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/lib/notification.ts`; contract `packages/shared/src/qc/incoming/`, `packages/shared/src/me/notification/`; frontend `apps/web/src/features/qc/incoming/`, `apps/web/src/features/me/notification/`
Base path: `/api/app/qc`, `/api/app/me/notifications`
Plans: [2026-12-21-qc-receive-quantity-difference](../../../plans/2026-12-21-qc-receive-quantity-difference.md)

Design: [UI](ui.md), [API](api.md), [data](data.md), [flow](flow.md).

## Purpose

A supplier can deliver more or less than the shipment quantity. `Terima Fisik` must record the actual
quantity, also above 110% of the shipment. For a receipt with at least one difference, Purchasing and
the Manager Supply Chain each get one bell notification. It lists each item that differs.

This change builds on [lot-inspection](../lot-inspection/README.md) and the [notification](../../notification/README.md)
module. Their rules stay, except the rows of "Rules that this change replaces".

## Problem and impact

- Problem: `Terima Fisik` refuses a quantity above 110% of the shipment quantity
  (lot-inspection BR26, `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:234`). The warehouse
  cannot record goods that physically arrived.
- Problem: nobody is told when `Terima Fisik` differs from the shipment. Only a count with a Selisih notifies
  (lot-inspection BR34), and only accounts with `purchase:tracking:write`.
- Who: RM warehouse staff at `Terima Fisik` (lot-inspection → Actors); Purchasing and the Manager Supply Chain, who follow up with the supplier.
- Outcome: every physical receipt is recorded with its actual quantity. The recipients see each difference in the bell.
- Success signal: AC1–AC28 pass.
- Non-goals: a configurable tolerance per item or supplier; a hard upper limit; email or push; a new permission key;
  a notification for a payment change; a notification for a receive correction (Koreksi Terima Fisik).
- Affected data: `qc_incoming_items` gets the reference snapshot of the receive; the `notifications` table gets a third source type.

## Codebase findings

- Exists: `classifyOverReceipt` returns `WITHIN` at or below the reference, `REASON_REQUIRED` or `OVER_WITH_REASON` above it,
  and `OVER_TOLERANCE` above 110% (`apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts:56-63`).
- Exists: the receive compares each item with its own shipment quantity, or with its allocation when the Incoming has no
  shipment (`incoming.receive.service.ts:224-235`).
- Exists: a shortage at `Terima Fisik` is not refused and needs no reason (`purchase.coverage.utils.ts:60`). The user
  assumed it was refused; the code shows it is not.
- Exists: the receive form repeats the 110% check as a field error "Paling banyak … (110% dari jumlah kiriman)"
  (`apps/web/src/features/qc/incoming/incoming-forms.ts:115-124`).
- Exists: the form already shows "Kurang/Lebih … dari jumlah dikirim" per item (`incoming-forms.ts:131-134`).
- Reuse: the count confirmation above 110% (lot-inspection BR25): flag `confirm_over_tolerance`
  (`packages/shared/src/qc/incoming/incoming-count.schema.ts:59-60`), error with both quantities
  (`apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:65-67`, `:218`), and
  `isAboveTolerance` / `toleranceLimit` (`packages/shared/src/qc/incoming/count-calculation.ts:255-259`).
- Reuse: the fan-out helper `notifyAccounts` writes one row per active account whose role holds every required key, inside
  the caller's transaction (`apps/api/src/lib/notification.ts:28-53`).
- Reuse: `notifyCountDifference` sends the count notification with the keys `purchase:tracking:write`,
  `purchase:tracking:read`, and the PO category read key, and excludes the actor and the act-as person
  (`incoming-count-posting.shared.ts:179-194`).
- Exists: the count Selisih is Hasil hitung − Jumlah diterima (`count-calculation.ts:209`). The receive difference is
  Jumlah diterima − Dikirim. They are two different differences, so two notifications do not repeat each other.
- Affected: the `notifications` table has one source column per type (`payment_id`, `count_id`) and a SQL check that a row
  has exactly the source of its type (`apps/api/prisma/schema.prisma:4310-4344`). A receive source needs a schema change.
- Affected: the bell opens the PO Delivery detail for `QC_COUNT_DIFFERENCE`
  (`apps/web/src/features/me/notification/components/notification-bell.tsx:39-42`).
- Exists: a receive request with a known idempotency key returns the stored result and writes nothing
  (`incoming.receive.service.ts:147-148`). The request hash lists its item fields; optional fields join it only when
  sent, so an old key keeps its hash (`incoming.receive.service.ts:89-99`).
- Affected: the receive sets `allocated_qty` to 0 on every Incoming item (`incoming.receive.service.ts:309-318`). The
  reference of an Incoming without a shipment is lost after the receive, so the notification read needs a snapshot.
- Affected: the bell shows only for `purchase:tracking:write` holders
  (`apps/web/src/features/me/notification/components/notification-bell.tsx:18-22`).
- Affected: `POST /me/notifications/:slug/read` answers the same `ResponseNotificationDTO` as the list
  (`apps/api/src/modules/application/me/notification/notification.service.ts:102-109`).
- Affected: the receive form lists the codes that the server raises after its replay check
  (`apps/web/src/features/qc/incoming/use.incoming.ts:93-104`). A resend answered with an unlisted code stays uncertain.
- Exists: the count notification skips Cek ulang, Hold, and a correction with the same Selisih
  (`incoming-count-posting.shared.ts:184`, `:199-201`).
- Exists: `qc_incomings` binds its receipt with the composite FK `(receipt_id, po_id)` (`apps/api/prisma/schema.prisma:3331`).
- Exists: Koreksi Terima Fisik reverses one lot (`apps/api/src/modules/application/qc/incoming/internal/incoming-receive-correction.shared.ts:15-24`).
  When every lot is corrected, the Incoming becomes `CANCELLED` (`apps/api/src/modules/application/qc/internal/qc.shared.ts:403-408`).
  The receive accepts only `AWAITING_RECEIPT` (`incoming.receive.service.ts:161`), so a correction never reopens the Incoming.
- Not found: a "Manager Supply Chain" role, position, or key in code or seed. Roles are data in the RBAC tables.
- Practice: Oracle sets an over-receipt action per tolerance: None, Warning (a message, the receipt is saved), or Reject
  ([Oracle receiving parameters](https://docs.oracle.com/en/cloud/saas/supply-chain-and-manufacturing/25a/faims/general-receiving-parameter-options.html),
  [Oracle EBS receiving controls](https://docs.oracle.com/cd/A60725_05/html/comnls/us/po/tporcvr.htm)).
- Practice: Oracle Fusion has two limits per line, Warning % and Error %
  ([Oracle 24B tolerances](https://docs.oracle.com/en/cloud/saas/readiness/logistics/24b/wms24b/24B-wms-wn-f32938.htm)).
- Practice: SAP stores an under- and an overdelivery tolerance per PO item and checks it at goods receipt
  ([SAP tolerances](https://help.sap.com/doc/saphelp_afs65/6.5/en-US/7d/e3c741d4d011d3bc0d00a0c92f0691/content.htm)).
- Practice: Dynamics 365 has "Accept over delivery" and "Accept under delivery"; an underdelivery has no follow-up document
  ([D365 over/under delivery](https://learn.microsoft.com/en-us/training/modules/process-purchase-orders-dyn365-supply-chain-mgmt/5-over-under-delivery),
  [D365 over/under transactions](https://learn.microsoft.com/en-us/dynamics365/supply-chain/landed-cost/over-under-transactions)).
- Practice: Oracle's Warning alerts only the receiver. A notice to the buyer needs a custom workflow
  ([MOSC thread](https://community.oracle.com/mosc/discussion/4166546/over-receipt-tolerance-wokflow)) `[Likely]`.
- Recommendation: replace Reject with Warning at `Terima Fisik` through the confirmation of lot-inspection BR25. Notify
  at the receive save, and keep the count notification.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| RM warehouse staff | `Terima Fisik` with any received quantity (reason and confirmation per BR2, BR3) | `qc:incoming:receive` and the PO category `read` and `receive` keys (unchanged) | PO categories of the role | implemented |
| Purchasing, Manager Supply Chain (recipients) | Receive the receive and count notifications; see the bell | role holds `purchase:tracking:read` and the read key of the PO category | PO category of the Incoming | implemented |

No new permission key. An admin gives `purchase:tracking:read` and the PO category read key to the Manager Supply Chain role.
A system position is not a recipient for being a system position (notification README → Actors).

## Scope

In scope:
- Remove the refusal above 110% at `Terima Fisik`; add the reason and confirmation rules.
- A bell notification for a `Terima Fisik` difference, over or under.
- New recipients for both QC notifications (receive and count), and the bell for `purchase:tracking:read` holders.

Out of scope:
- A tolerance per item, supplier, or PO. The 110% stays fixed in code.
- A shortage reason. A shortage needs no reason (user 2026-12-21).
- The payment notification. Its recipients stay (termin-tracking BR31).
- The purchase tracking flags (lot-inspection BR28–BR33). They are unchanged.

## Rules that this change replaces

| Old rule | Change |
|---|---|
| lot-inspection BR26, clause "Above 110% of it: refused" | Replaced by BR1 and BR3 |
| lot-inspection BR34, recipients (termin-tracking BR31) | Replaced by BR5 for the count notification |
| notification ui, bell shown to `purchase:tracking:write` holders | Replaced by BR9 |

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | `Terima Fisik` saves a received quantity of any size relative to its reference. The reference is the shipment quantity, or the allocation when the Incoming has no shipment. The form shows the difference, the warning, and the confirmation against this one reference, labeled "dikirim" or "dialokasikan". The quantity, precision, and unit rules of the schema stay | user 2026-12-21 ("boleh tetap input terima … dengan jumlah aktual"); `incoming.receive.service.ts:218-228`; `apps/web/src/features/qc/incoming/incoming-forms.ts:84-85` | service, form | implemented |
| BR2 | At or below the reference, an item needs no reason. Above it, an item needs a typed reason | lot-inspection BR26 (unchanged); user 2026-12-21 (shortage: no reason) | service, form | implemented |
| BR3 | When the total of a PO item (all its batches) is above 110% of the reference, the save also needs a confirmation that shows the reference and the received total. Every batch row of that item carries the confirmation | user 2026-12-21 (Q: above 110% → "Alasan + konfirmasi"); lot-inspection BR25; the reason rule of BR26 (`incoming.receive.service.ts:231`) | service, form | implemented |
| BR4 | A saved `Terima Fisik` with an item whose received total differs from its reference creates one unread notification per recipient. The notification holds the PO, the shipment (when the Incoming has one), and every differing item with its reference, its received total, and the difference. The bell row shows every differing item | user 2026-12-21 ("berikan notifikasi … lebih atau kurang"; Q: both notifications) | service, page | implemented |
| BR5 | The recipients of the receive and count notifications are active accounts whose role holds `purchase:tracking:read` and the read key of the PO category. The actor and the act-as person never receive | user 2026-12-21 (Q: recipients → "tracking:read, kedua notif") | lib helper call, service | implemented |
| BR6 | A replayed `Terima Fisik` request creates no new notification | S11; `incoming.receive.service.ts:147-148` | service | implemented |
| BR7 | The count notification (lot-inspection BR34) keeps its trigger: a saved Release count with a Selisih of Hasil hitung − Jumlah diterima. Cek ulang, Hold, and a correction with the same Selisih send none. The receive notification reports Jumlah diterima − Dikirim | user 2026-12-21 (Q: both notifications); `incoming-count-posting.shared.ts:184`, `:199-201` | service | implemented |
| BR8 | An item of the Incoming that the save does not receive (the mark "Item ini tidak datang") is a difference of BR4. The notification names it "Tidak datang" with its Dikirim | user 2026-12-21 (Q: "Item ini tidak datang" → "Ya, kurang penuh"); final-decision BR22 | service, page | implemented |
| BR9 | The bell shows for holders of `purchase:tracking:read` (UX only; the list API filters own rows and readable categories) | follows BR5; notification BR32 | page | implemented |

## Acceptance criteria

Fixture: PO `PO-L-01` of category LOCAL, shipment SH-01 (transport Darat) with item A (Dikirim 100 kg) and item B
(Dikirim 50 kg). Each AC starts with a stored SJ number, SJ date, SJ file, and Packing List file. Item B is received
50 kg in boxes unless the AC says otherwise. Account R1 holds `purchase:tracking:read` and the LOCAL PO read key, not
`purchase:tracking:write`. Account R2 holds `purchase:tracking:read` only. RM warehouse staff W1 holds
`qc:incoming:read`, `qc:incoming:receive`, the LOCAL `read` and `receive` keys, and `purchase:tracking:read`, so W1 meets
every recipient key and only the actor rule excludes it (AC9).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR3 | Given SH-01, when W1 receives item A 125 kg with the reason "Supplier kirim lebih" and confirms, then the receipt is saved and the lot holds 125 kg HOLD in Gudang QC | `/qc/incoming/$slug` → `Terima Fisik` | route test + QA black box |
| AC2 | BR2 | Given SH-01, when W1 receives item A 105 kg without a reason, then the request is refused with "Alasan kelebihan terima wajib diisi untuk item PO …" and no receipt exists | same | route test + logic test |
| AC3 | BR2 | Given SH-01, when W1 receives item A 80 kg without a reason, then the receipt is saved with 80 kg | same | route test + QA black box |
| AC4 | BR3 | Given SH-01, when W1 sends item A 125 kg with a reason and no confirmation to the API, then it answers 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` with reference 100 and received 125, and no receipt exists | - | route test |
| AC5 | BR3 | Given SH-01, when W1 receives item A 110 kg with a reason and no confirmation, then the receipt is saved (110 kg is exactly 110%) | same | route test |
| AC6 | BR4 | Given SH-01, when W1 receives item A 125 kg with the reason "Supplier kirim lebih" (confirmed) and item B 50 kg, then R1 gets one unread notification that holds `PO-L-01`, the slug, transport, and reference of SH-01, and item A with reference 100, received 125, difference +25 kg; item B is not in it | bell | service test + QA black box |
| AC7 | BR4 | Given SH-01, when W1 receives item A 80 kg and item B 50 kg, then R1 gets one notification with item A Kurang 20 kg | bell | service test |
| AC8 | BR4 | Given SH-01, when W1 receives item A 100 kg and item B 50 kg, then no notification exists | - | service test |
| AC9 | BR5 | Given AC6, then R2 (no PO category read key) and W1 (the actor) get no notification, and a suspended account with both keys gets none | - | service test |
| AC10 | BR5, BR7 | Given a lot of item A received 100 kg, when QC saves a Release count of 92 kg, then R1 gets the count notification, also without `purchase:tracking:write` | bell | service test |
| AC11 | BR5 | Given `PO-L-01`, when Purchasing records a payment, then R1 gets no payment notification (termin-tracking BR31 unchanged) | - | service test |
| AC12 | BR6 | Given AC6 saved, when the same request is sent again with the same idempotency key, then it returns the same receipt and R1 still has one notification | - | route test |
| AC13 | BR7 | Given item A received 125 kg (AC6), when QC saves a count of 125 kg, then no count notification exists | - | service test |
| AC14 | BR4 | Given AC6, when R1 clicks the notification, then the PO Delivery detail of `PO-L-01` opens | bell → `/purchase/delivery/$poSlug` | UI test + QA black box |
| AC15 | BR8 | Given SH-01, when W1 marks item A "Item ini tidak datang" and receives item B 50 kg, then R1 gets one notification whose bell row shows "<item A> tidak datang (dikirim 100 kg)" | bell | service test + UI test + QA black box |
| AC16 | BR3 | Given the `Terima Fisik` dialog with item A at 125 kg and a reason, when W1 clicks "Terima ke Gudang QC", then the dialog "Simpan jumlah di atas 110%?" lists item A with Dikirim 100 kg and Diterima 125 kg before any request; "Batal" keeps the entries | `/qc/incoming/$slug` → `Terima Fisik` | UI test + QA black box |
| AC17 | BR3 | Given item A in two batches of 60 kg and 65 kg with reasons, when only the first batch carries the confirmation, then the API answers 422 `QC_RECEIVE_CONFIRMATION_REQUIRED`; with the confirmation on both batches, the receipt is saved | - | route test |
| AC18 | BR6 | Given AC6 saved with key K, when a request with key K sends item A without the confirmation, then it answers 409 `IDEMPOTENCY_CONFLICT` and nothing changes | - | route test |
| AC19 | BR3 | Given a receive whose first answer was lost, when the resend is answered 422 `QC_RECEIVE_CONFIRMATION_REQUIRED`, then the form unlocks and shows the confirmation dialog | `/qc/incoming/$slug` → `Terima Fisik` | logic test |
| AC20 | BR1, BR4 | Given an Incoming without a shipment with item A allocated 100 kg, when W1 receives item A 80 kg, then R1 gets one notification with reference 100, received 80, difference −20 kg, also after the receive set the allocation to 0 | bell | service test |
| AC21 | BR9 | Given AC6 saved, when R1 (no `purchase:tracking:write`) opens any page of the application shell, then the bell shows the unread count 1; with no unread notification the bell shows without a count; an account without `purchase:tracking:read` sees no bell | topbar | UI test |
| AC22 | BR7 | Given a lot of item A received 100 kg, when QC saves a count of 92 kg with the outcome Cek ulang or Hold, then no count notification exists | - | service test |
| AC23 | BR4 | Given AC6, when R1 marks the notification read twice, then each answer holds the same `receive_difference` with item A | - | route test |
| AC24 | BR1 | Given SH-01 for an FG item, when W1 receives 12,5 Pcs, then the API refuses the fraction as today; and a quantity above 1.000.000.000 is refused by the schema | - | route test |
| AC25 | BR1, BR8 | Given an Incoming without a shipment with item A allocated 100 kg and item B allocated 50 kg, when W1 marks item A "Item ini tidak datang" and receives item B 50 kg, then R1 gets one notification with item A absent and reference 100, also after the receive set both allocations to 0 | bell | service test |
| AC26 | BR4 | Given an Incoming without a shipment with four items that each differ from their allocation, when W1 saves `Terima Fisik`, then the bell row shows all four items | bell | UI test + QA black box |
| AC27 | BR3 | Given SH-01, when W1 enters item A 125 kg and item B 60 kg with reasons, then the dialog lists both items before the request, and an API request without confirmations answers one 422 that lists both | `/qc/incoming/$slug` → `Terima Fisik` | UI test + route test |
| AC28 | BR1 | Given an Incoming without a shipment with item A of SJ quantity 150 kg and allocation 100 kg, when W1 enters 125 kg, then the form shows "Jumlah diterima 125 kg dari 100 kg", "Lebih 25 kg dari jumlah dialokasikan", and the warning above 110% | `/qc/incoming/$slug` → `Terima Fisik` | UI test |

QA scope: report needed: black box AC1–AC28, white box BR1–BR9.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double submit | The same receive request sent twice, or in parallel | One receipt and one notification per recipient | S11 | route test | implemented |
| AB2 | Confirmation without reason | The client sends the confirmation flag above 110% and no reason | Refused: the reason stays required | S10 | route test | implemented |
| AB3 | Typo quantity | QC types 1000 instead of 100 | The confirmation dialog shows 100 and 1000 before the save; the schema maximum still applies | S10 | logic test | implemented |
| AB4 | Cross-scope read | An account without the PO category read key opens the notification list | The receive notification is not created for it and is not listed | S09 | service test | implemented |
| AB5 | Cross-PO source | A notification row names the receipt of another PO | Refused by the composite FK `(receipt_id, po_id)` | D13, S09 | migration test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Notifications stay; composite FK `(receipt_id, po_id)` → `purchase_receipts(id, po_id)` `Restrict` | Same as the count source; a posted receipt is never deleted (S13) |
| D13 | The composite FK keeps the receipt of a notification on the PO of the notification (AB5) | Precedent `qc_incomings_receipt_po_id_fkey` (`schema.prisma:3331`) |
| S11 | The notification is written in the receive transaction after the replay check. `confirm_over_tolerance` joins the request hash only when true, so an old key keeps its hash and a changed confirmation is a 409 (AC18) | A replay writes nothing (BR6, AB1) |
| S13 | The receive stores its reference per Incoming item (`receive_reference_qty`); the read derives the difference from it and the posted receipt | The receive sets `allocated_qty` to 0, so the read cannot use it (`incoming.receive.service.ts:309-318`) |
| H06 | Breaking: a receive above 110% now answers 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` instead of 400 `QC_QUANTITY_MISMATCH`, and above 110% with a confirmation it saves. The other fields are additive | The web client is the only consumer and ships in the same change; no integration client calls the receive |
| D09 | The bell read loads the receipt rows in one nested select | No query per notification row |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-21 request |
| C2 | Actors, permissions, scope | Clear | user 2026-12-21 (Q: recipients); `notification.ts:28-38` |
| C3 | Scope and non-goals | Clear | user 2026-12-21; this README → Scope |
| C4 | Rules and examples | Clear | BR1–BR9 with AC1–AC28; user 2026-12-21 |
| C5 | Data, lifecycle, delete strategy | Clear | notifications are never deleted (notification README → Non-goals); the new source follows the table check |
| C6 | States and transitions | N/A | no new status; the receive keeps its states |
| C7 | UX flow and list mode | Clear | existing receive form and bell; no new list screen |
| C8 | Edge, failure, and abuse cases | Clear | Abuse cases AB1–AB5; replay `incoming.receive.service.ts:147` |
| C9 | Integrations and background work | N/A | the notification is written in the receive transaction; no job |
| C10 | Non-functional, privacy, compliance | Clear | audit through the receive audit events (unchanged); chunked insert `notification.ts:48-53` |
| C11 | Impact on modules and the contract | Clear | Codebase findings → Affected |
| C12 | Terminology | Clear | `docs/product-context.md` (Terima Fisik, Jumlah diterima, Dikirim, Selisih) |
| C13 | Completion signal | Clear | AC1–AC28 |

## Clarifications

### Session 2026-12-21

- Q: Run shape? → A: Inline; another model family reviews (user)
- Q: How does the system know the Manager Supply Chain? → A: Use an existing key (user). Follow-up: `purchase:tracking:read` (user)
- Q: Above 110% at `Terima Fisik`? → A: The user asked for the practice. Then: reason + confirmation, no upper limit (user)
- Q: When to notify? → A: The user asked whether only at `Terima Fisik`. The agent showed that the count Selisih is another
  difference. Then: both, the receive notification is new and the count notification stays (user)
- Q: Recipients? → A: `purchase:tracking:read` + PO category read key for both QC notifications (user)
- Q: A shortage at `Terima Fisik` needs a reason? → A: No, the notification only (user)
- Q: An item with the mark "Item ini tidak datang" is a full shortage in the notification? → A: Yes, "Tidak datang (Dikirim …)" (user)
- Q: Roster? → A: Inline; doc reviewer and code reviewer `codex` at effort `high` (one combined DESIGN+PLAN review, then CODE);
  review cap 3; finish: stop before push; GitHub tracking: no (user)
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga (team mode; confirmed at the Ready stop)
- ASSUMPTION: Koreksi Terima Fisik sends no notification. It never reopens the Incoming; when every lot is corrected the
  Incoming is `CANCELLED`. A later shipment is a new Incoming, and its receive notifies by BR4.
- Design review round 2 (2026-12-21, codex): BR1 and BR4 sharpened (one reference in the form; every item in the bell
  row), AC25–AC28 added.
- Design review round 1 (2026-12-21, codex): BR1, BR3, BR4, BR7 sharpened, BR9 and AC16–AC24 added. These refine the
  user answers; the start bundle shows them for approval.

## Ready

Ready: 2026-12-21, user ("ya jalankan") — the Definition of Ready holds (`feature-discovery` step 7). Base: `main` at `ed062d6ff`.

SA hand-off (2026-12-21): part A passed. Every answer of `Clarifications` is in the docs; one ASSUMPTION (Koreksi Terima Fisik);
every AC is a test or a QA black-box case; `ui.md` has the screen flow, an `Elements` table per changed screen, and no empty
permission cell. Open for `ARC`: none. ARC part B passed in the same session (one holder for SA and ARC).

Next: ARC (plan).

## Open questions

None.
