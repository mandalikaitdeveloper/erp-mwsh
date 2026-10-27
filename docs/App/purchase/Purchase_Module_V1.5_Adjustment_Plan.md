# Purchase Module V1.5 — Adjustment & Production-Grade Lite Plan

**Status:** Working Baseline
**Date:** 22 September 2026
**Scope:** Internal ERP Purchase Module
**Reference:** Current `PRD.md`, `business-flow.md`, dan `Purchase_Module_v2_Working_Specification.pdf`

---

## 1. Objective

Dokumen ini mendefinisikan penyesuaian **Purchase Module V1.5** dengan tujuan meningkatkan kontrol, auditability, data integrity, dan kesiapan production tanpa mengambil seluruh kompleksitas Purchase Module v2.

Pendekatan utama:

- mempertahankan business invariant dan flow Purchase yang sudah berjalan;
- menambah internal approval sebelum PO menjadi commitment;
- menambah correction loop yang auditable;
- menetapkan satu destination warehouse per PO;
- tetap mempertahankan Work Order dan Manual Order;
- memperkuat audit, payment correction, discrepancy visibility, permission, concurrency, dan error contract;
- menunda fitur yang belum sesuai flow perusahaan.

ERP bersifat **pure internal system**. Tidak ada supplier portal, supplier acknowledgement, external approval, atau external PO tracking pada scope ini.

---

## 2. Confirmed Business Decisions

### D-01 — Internal system only

PO hanya mempunyai arti di dalam ERP.

`ORDERED` berarti:

> PO telah mendapat approval internal final dan resmi menjadi commitment pembelian dalam ERP.

Tidak ada state:

- SENT_TO_SUPPLIER
- SUPPLIER_ACCEPTED
- SUPPLIER_REJECTED
- EXTERNAL_PENDING

### D-02 — One PO, one destination warehouse

Satu Purchase Order hanya boleh mempunyai **satu destination warehouse**.

Warehouse:

- dipilih ketika PO masih `DRAFT`;
- wajib tersedia sebelum PO diajukan approval;
- terkunci ketika `PENDING_APPROVAL`;
- immutable setelah `ORDERED`.

Semua Receipt terhadap PO otomatis menggunakan warehouse milik PO.

### D-03 — Approval responsibility

Flow approval:

- **Staff Purchase** membuat dan mengajukan PO.
- **Kepala Purchasing** melakukan review.
- Kepala Purchasing dapat:
  - `APPROVE`
  - `REQUEST_CORRECTION`

Nomor PO hanya diterbitkan ketika approval berhasil.

### D-04 — Correction returns PO to Draft

Correction bukan lifecycle akhir.

Jika Kepala Purchasing meminta correction:

```text
PENDING_APPROVAL
        |
        | REQUEST_CORRECTION
        v
      DRAFT
```

Staff Purchase dapat memperbaiki PO lalu mengajukan kembali.

Tidak diperlukan status PO:

- REJECTED
- CORRECTION_REQUESTED

Fakta rejection/correction disimpan pada **Approval History**.

### D-05 — Correction is advisory, not direct mutation

Approver tidak mengubah PO secara langsung.

Correction dapat berisi:

- reason wajib;
- structured suggestion opsional.

Contoh:

```text
Item: RM-A
Field: ordered_qty
Previous: 500
Suggested: 450
Reason: kebutuhan aktual lebih rendah.
```

Staff Purchase tetap menjadi pihak yang mengubah Draft.

Staff boleh mengubah menjadi nilai berbeda dari suggested value dan mengajukan kembali. Final decision tetap berada di Kepala Purchasing.

### D-06 — Manual Order remains supported

Manual Order tetap dipertahankan karena pembelian di luar Work Order tetap dapat terjadi untuk kebutuhan jarang/emergency.

Formula existing tetap dipertahankan:

```text
ordered_qty = manual_qty + sum(work_order_allocations)
```

Source:

- `MANUAL`
- `FORECAST_WORK_ORDER`
- `MIXED`

Tambahan rule:

```text
manual_qty > 0
=> manual_reason wajib
```

Manual Order mengikuti approval flow yang sama dengan PO dari Work Order.

### D-07 — Quotation deferred

Supplier quotation / RFQ / quotation evidence belum masuk scope V1.5.

---

## 3. Target Purchase Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT

    DRAFT --> PENDING_APPROVAL: submit
    PENDING_APPROVAL --> DRAFT: request correction
    PENDING_APPROVAL --> ORDERED: approve + issue PO number

    ORDERED --> PARTIALLY_RECEIVED: receipt
    ORDERED --> RECEIVED: full receipt
    ORDERED --> CANCELLED: cancel all remaining before receipt

    PARTIALLY_RECEIVED --> PARTIALLY_RECEIVED: partial receipt / reversal / amend
    PARTIALLY_RECEIVED --> RECEIVED: outstanding = 0

    RECEIVED --> PARTIALLY_RECEIVED: reversal

    DRAFT --> [*]: delete draft
    CANCELLED --> [*]
```

### State behavior

| Status | Editable | Submit | Approval | Receipt | Delete |
|---|---:|---:|---:|---:|---:|
| DRAFT | Yes | Yes | No | No | Yes |
| PENDING_APPROVAL | No | No | Yes | No | No |
| ORDERED | Limited | No | No | Yes | No |
| PARTIALLY_RECEIVED | Limited | No | No | Yes | No |
| RECEIVED | No | No | No | No | No |
| CANCELLED | No | No | No | No | No |

`Limited` mengikuti existing Amend / Cancel rules.

---

## 4. Approval & Correction Model

### 4.1 Approval attempt

Setiap submit membentuk satu approval attempt baru.

Contoh:

```text
Submission #1
PO Version 4
Staff Purchase submits
        |
        v
Correction Requested

Staff edits PO
        |
        v
Submission #2
PO Version 6
        |
        v
Approved
```

Approval history tidak boleh dihapus atau ditulis ulang.

### 4.2 Proposed conceptual entity

#### PurchaseApproval

```text
id
purchase_order_id
submission_no
po_version

submitted_by
submitted_at

decision
- PENDING
- APPROVED
- CORRECTION_REQUESTED

decided_by?
decided_at?
reason?

created_at
```

### 4.3 PurchaseApprovalCorrection

```text
id
purchase_approval_id

scope
target_id?
field?

previous_value?
suggested_value?
reason?

status
- OPEN
- ADDRESSED

addressed_at?
```

Suggested value bersifat advisory.

### 4.4 Correction scope

Initial correction scopes:

```text
PO_HEADER
PO_ITEM
PAYMENT_TERM
CHARGE
```

Structured correction **optional**.

Jika:

```text
decision = CORRECTION_REQUESTED
```

maka:

```text
reason wajib
```

### 4.5 Correction lifecycle

```text
OPEN
  |
  | Staff memperbaiki dan resubmit PO
  v
ADDRESSED
```

`ADDRESSED` tidak berarti approver menyetujui perubahannya.

Approver tetap dapat meminta correction lagi pada submission berikutnya.

---

## 5. Destination Warehouse Rule

### Draft

Staff dapat memilih dan mengganti warehouse.

### Submit

Submit ditolak jika warehouse belum dipilih atau warehouse tidak valid untuk Raw Material.

### Pending Approval

Warehouse read-only.

### Ordered

Warehouse immutable.

### Receipt

Receipt tidak menerima warehouse bebas dari client.

Conceptual request:

```json
{
  "expected_version": 8,
  "idempotency_key": "...",
  "receipt_date": "2026-09-22",
  "items": []
}
```

Warehouse diambil dari:

```text
purchase_order.destination_warehouse_id
```

---

## 6. Manual Order Rule

Manual Order tetap menjadi bagian dari PO.

### Required rule

```text
manual_qty > 0
=> manual_reason required
```

Contoh:

```text
WO Allocation = 400
Manual Qty    = 100
Ordered Qty   = 500
Source        = MIXED

Manual Reason:
"Emergency requirement akibat kerusakan material."
```

Candidate Workspace tetap hanya berasal dari approved Work Order.

Manual purchase dilakukan melalui Create/Edit Draft, bukan Candidate.

---

## 7. Permission Adjustment

Existing permissions dipertahankan:

```text
read
write
delete
order
receive
reverse
pay
```

Tambahkan:

```text
approve
```

### Permission responsibilities

#### `write`

- create draft;
- replace draft;
- edit draft financial component;
- select warehouse;
- add manual quantity/reason.

#### `delete`

- delete DRAFT.

#### `order`

- submit DRAFT untuk approval;
- amend ORDERED/PARTIALLY_RECEIVED;
- cancel remaining quantity.

#### `approve`

- approve PENDING_APPROVAL;
- request correction.

#### `receive`

- post receipt.

#### `reverse`

- reverse receipt item.

#### `pay`

- pay payment term;
- unpay payment term.

---

## 8. Production Hardening Included in V1.5

### 8.1 Payment Term Unpay

Tambahkan inverse operation dari Pay.

```text
PAID
 |
 | unpay(reason)
 v
UNPAID
```

Rules:

- permission `pay`;
- payment term harus sedang `PAID`;
- reason wajib;
- clear paid_at dan paid_by;
- recalculate PO payment status;
- increment PO version;
- write immutable audit timeline.

### 8.2 Delivery Discrepancy Report

Tambahkan read-only view/report untuk kondisi:

```text
net_missing > 0
```

Minimal output:

```text
Supplier
PO Number
PO Item
Raw Material
Ordered Qty
Received Qty
Missing Qty
Missing Value IDR
Receipt Date
Destination Warehouse
```

Belum ada Supplier Claim workflow.

### 8.3 Deleted Draft Audit

DRAFT tetap boleh dihapus dari operational data.

Sebelum delete, tulis immutable audit record:

```text
action = DRAFT_DELETED
purchase_order_id
actor_id
snapshot
reason?
created_at
```

Tidak perlu soft-delete PO.

### 8.4 Normalize stale-version error

Satukan error optimistic concurrency menjadi satu contract:

```text
STALE_PURCHASE_ORDER_VERSION
```

Gunakan pada seluruh Purchase mutation yang memerlukan `expected_version`.

### 8.5 Preserve concurrency & idempotency

Existing safeguards wajib tetap dipertahankan:

- optimistic locking;
- deterministic pessimistic lock ordering;
- receipt/reversal idempotency;
- supplier serialization untuk candidate-to-draft;
- server-authoritative monetary calculation;
- document sequencing.

---

## 9. Explicitly Out of Scope

Fitur berikut **tidak masuk V1.5**:

- Purchase Request;
- generic Purchase Demand;
- supplier quotation;
- RFQ;
- supplier portal;
- external PO acknowledgement;
- generic multi-step approval engine;
- approval threshold engine;
- formal PO Revision workflow;
- Supplier Claim workflow;
- Accounts Payable / 3-way matching;
- global tax engine;
- automated supplier settlement.

Fitur dapat dievaluasi kembali setelah Purchase V1.5 stabil dan ada kebutuhan bisnis nyata.

---

# 10. Implementation Phases

## Phase 0 — Contract Freeze & Impact Analysis

**Goal:** memastikan existing behavior yang harus dipertahankan sebelum schema/API berubah.

### Tasks

- finalisasi target state machine;
- inventarisasi current PO mutation;
- mapping permission existing → V1.5;
- mapping API yang terkena perubahan;
- mapping schema impact;
- normalisasi error contract;
- definisikan backward compatibility yang dibutuhkan FE;
- siapkan migration strategy;
- buat test matrix business invariant.

### Exit Criteria

- business rule V1.5 disetujui;
- state transition tidak ambigu;
- daftar schema/API impact selesai;
- tidak ada unresolved blocker untuk Phase 1.

---

## Phase 1 — Core Approval, Correction & Warehouse

**Priority:** Highest

### Backend / Domain

- tambah `PENDING_APPROVAL`;
- tambah `destination_warehouse_id` pada PO;
- tambah permission `approve`;
- implement `submit`;
- implement `approve`;
- implement `request correction`;
- implement approval attempt history;
- implement structured correction optional;
- lock mutation saat PENDING_APPROVAL;
- issue PO number hanya ketika approve;
- implement resubmit setelah correction;
- enforce warehouse required before submit;
- warehouse immutable setelah ORDERED;
- receipt derive warehouse from PO;
- tambahkan `manual_reason` untuk manual quantity.

### Frontend

- warehouse selector pada Draft;
- Submit for Approval action;
- approval queue Kepala Purchasing;
- Approve action;
- Request Correction form;
- Correction reason;
- optional structured suggested changes;
- correction history;
- resubmit action;
- read-only state saat PENDING_APPROVAL;
- source + manual reason visibility.

### Exit Criteria

- Staff Purchase dapat create → submit;
- Kepala Purchasing dapat approve;
- correction mengembalikan PO ke DRAFT;
- Staff dapat edit dan resubmit;
- semua submission attempt tertracking;
- nomor PO hanya muncul setelah approval;
- warehouse tidak dapat berubah setelah ORDERED.

---

## Phase 2 — Operational Hardening

### Tasks

- implement payment term unpay;
- reason mandatory untuk unpay;
- payment status recalculation;
- discrepancy report;
- deleted draft audit snapshot;
- normalize stale-version error;
- review permission guards;
- review activity/timeline duplication;
- harden error payload consistency.

### Exit Criteria

- salah payment mark tidak membutuhkan direct DB edit;
- missing delivery dapat ditemukan melalui report;
- deleted draft tetap auditable;
- concurrency error konsisten.

---

## Phase 3 — API & Frontend Consolidation

### Tasks

- update DTO/API contract;
- remove warehouse input dari receipt payload;
- update FE state machine;
- approval/correction UI;
- timeline UI;
- permission-based action visibility;
- stale version recovery UX;
- confirmation dialogs untuk destructive actions;
- manual reason validation;
- discrepancy report UI.

### Exit Criteria

- FE tidak mempunyai jalan untuk melakukan invalid transition;
- API dan FE menggunakan status/permission contract yang sama;
- stale state menghasilkan recovery UX yang jelas.

---

## Phase 4 — Testing & Production Validation

### Unit Tests

- state transition;
- approval;
- correction;
- resubmit;
- manual reason;
- warehouse immutability;
- payment unpay;
- discrepancy calculation;
- error normalization.

### Integration Tests

- concurrent submit;
- concurrent approval;
- stale version;
- candidate-to-draft concurrency;
- receipt idempotency;
- reversal;
- approve + document number sequencing;
- correction history consistency.

### Business Scenario Tests

1. WO → Draft → Approve → Receipt.
2. WO → Draft → Correction → Edit → Resubmit → Approve.
3. Manual Draft → Approve.
4. Mixed WO + Manual → Approve.
5. Partial receipt.
6. Missing qty.
7. Reversal.
8. Cancel remaining.
9. Pay → Unpay → Pay.
10. Draft delete with audit.

### Exit Criteria

- all critical scenarios passing;
- no direct DB workaround required untuk supported flow;
- no invalid state transition ditemukan;
- concurrency tests passing.

---

## Phase 5 — Documentation & Rollout

### Tasks

- update Purchase PRD;
- update Business Flow;
- update ERD;
- update API documentation;
- update permission matrix;
- update error catalog;
- prepare release notes;
- migration/runbook;
- production smoke checklist.

### Exit Criteria

- documentation sesuai production behavior;
- rollback/recovery path tersedia;
- Purchase V1.5 dapat dijadikan baseline baru.

---

# 11. Recommended Execution Order

Urutan implementasi yang direkomendasikan:

```text
Phase 0
Contract Freeze
   |
   v
Phase 1
Approval + Correction + Warehouse
   |
   v
Phase 2
Operational Hardening
   |
   v
Phase 3
API + Frontend Consolidation
   |
   v
Phase 4
Testing & Production Validation
   |
   v
Phase 5
Documentation & Rollout
```

Jangan implement Phase 2–5 dengan mengubah core flow sebelum Phase 1 stabil.

---

# 12. Definition of Done — Purchase V1.5

Purchase V1.5 dianggap selesai ketika:

- [ ] PO mempunyai satu destination warehouse.
- [ ] Staff Purchase tidak dapat menerbitkan PO sendiri.
- [ ] PO harus melewati Kepala Purchasing.
- [ ] PO number hanya terbit setelah approval.
- [ ] correction dapat diminta dengan reason.
- [ ] structured correction suggestion tersedia tetapi optional.
- [ ] correction kembali ke Draft.
- [ ] Staff dapat memperbaiki dan resubmit.
- [ ] approval attempt/history immutable.
- [ ] PENDING_APPROVAL read-only.
- [ ] manual purchase tetap tersedia.
- [ ] manual quantity wajib memiliki reason.
- [ ] Receipt selalu menggunakan PO warehouse.
- [ ] Payment term dapat di-unpay dengan audit.
- [ ] Delivery discrepancy dapat dilaporkan. Superseded 2026-10-27: removed from Purchase; QC owns it ([purchase simplify](../../modules/purchase/simplify/README.md)).
- [ ] Deleted Draft meninggalkan audit record.
- [ ] optimistic lock error konsisten.
- [ ] receipt idempotency tetap berfungsi.
- [ ] concurrency rules tetap aman.
- [ ] test matrix critical flow lulus.
- [ ] PRD, Business Flow, ERD, API docs telah diperbarui.

---

# 13. Future Evaluation

Setelah V1.5 stabil, evaluasi berdasarkan kebutuhan nyata:

```text
Purchase Request
Formal PO Revision
Supplier Quotation
Supplier Claim
Accounts Payable
RFQ
Multi-step Approval Policy
Tax / Landed Cost
```

Tidak ada fitur di atas yang perlu dimasukkan hanya untuk mengejar kelengkapan ERP.

Prinsip desain selanjutnya tetap:

> tambah kompleksitas hanya jika ada business case yang nyata, bukan karena domain Purchase secara teoritis dapat mendukungnya.
