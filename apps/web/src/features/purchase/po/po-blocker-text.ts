import type {
    PurchaseOrderBlockerActionDTO,
    PurchaseOrderBlockerCauseDTO,
    PurchaseOrderBlockerOwnerDTO,
} from "@erp/shared/purchase/po/po.schema";

// The text of every PO blocker code (draft-po-management api.md → Blockers; BR10, BR11). The records are exhaustive over
// the `@erp/shared` code lists, so a new code fails to compile until it has its text.

export const PO_BLOCKER_CAUSE_TEXT: Record<PurchaseOrderBlockerCauseDTO, string> = {
    SUPPLIER_INACTIVE: "Supplier tidak aktif",
    LINES_INCOMPLETE: "Belum ada baris, atau qty atau harga baris masih kosong",
    ITEM_INACTIVE: "Item baris tidak aktif",
    WO_QTY_NOTE_MISSING: "Qty melebihi kebutuhan WO tanpa catatan",
    EXCHANGE_RATE_INVALID: "Kurs tidak valid",
    ETA_MISSING: "ETA belum diisi",
    PAYMENT_TERMS_INVALID: "Termin pembayaran kosong atau tidak sama dengan total supplier",
    IN_APPROVAL: "PO sedang dalam proses Approval",
};

/** "Approver PO" means a holder of the approve key of the category (receipt-flow BR11). */
export const PO_BLOCKER_OWNER_LABELS: Record<PurchaseOrderBlockerOwnerDTO, string> = {
    PURCHASE_STAFF: "Staff Purchase",
    PO_APPROVER: "Approver PO",
};

export const PO_BLOCKER_ACTION_TEXT: Record<PurchaseOrderBlockerActionDTO, string> = {
    CHANGE_SUPPLIER: "Hapus draft dan buat PO dengan supplier aktif",
    COMPLETE_LINES: "Lengkapi qty dan harga baris",
    REPLACE_ITEM: "Ganti item baris",
    FILL_WO_QTY_NOTE: "Isi catatan qty baris",
    UPDATE_RATE: "Perbarui kurs",
    FILL_ETA: "Isi ETA",
    SET_PAYMENT_TERMS: "Atur termin pembayaran",
    VIEW_APPROVAL: "Lihat persetujuan",
};

/** "Staff Purchase", "Staff Purchase dan Approver PO": one or two owners. */
export const poBlockerOwnersText = (owners: readonly PurchaseOrderBlockerOwnerDTO[]): string =>
    owners.map((owner) => PO_BLOCKER_OWNER_LABELS[owner]).join(" dan ");
