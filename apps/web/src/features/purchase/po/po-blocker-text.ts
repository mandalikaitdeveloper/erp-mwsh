import {
    PoRecommendationInRevisionDetailsSchema,
    type PurchaseOrderBlockerActionDTO,
    type PurchaseOrderBlockerCauseDTO,
    type PurchaseOrderBlockerOwnerDTO,
    type ResponsePurchaseOrderDTO,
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
    // draft-flexibility (api.md → Blockers): the base text of each cause. The page adds the item, the months, or the count
    // that the blocker names in `item_slugs` and `details`.
    SUPPLIER_NOT_LINKED: "Supplier tidak mendukung RM",
    SUPPLIER_PRICE_MISSING: "Harga supplier belum tersedia",
    CURRENCY_ADJUSTMENT_NEEDED: "Currency membutuhkan penyesuaian",
    INCOMPATIBLE_SUPPLIER: "Incompatible Supplier",
    CURRENCY_MISMATCH: "Draft PO tidak dapat digabung",
    PAID_TERM: "Draft memiliki termin yang sudah dibayar",
    LEGACY_LINE: "Draft memiliki baris RM lama",
    RESULT_OVER_LIMIT: "Hasil lebih dari 100 baris",
    SAME_ITEM_OTHER_MONTH_WO: "RM sama dari WO bulan berbeda",
    SAME_ITEM_OTHER_WO: "RM sama dari WO berbeda",
    UNALLOCATED_QUANTITY: "Unallocated Quantity",
    QUANTITY_MISMATCH: "Quantity Mismatch",
    NOT_MIXED_PRIORITY: "Draft bukan Mixed Priority",
    ONE_ACTIVE_PO_PER_MONTH: "Satu item hanya di satu PO aktif per bulan",
    // transaction-control (api.md → Blocker): the base text; `poBlockerCauseText` adds the unit label from `details`.
    RECOMMENDATION_IN_REVISION: "Menunggu revisi PPIC",
    // draft-move-panel (api.md → Blockers): the MOQ warning gets its item and quantities from `details`.
    BELOW_MIN_ORDER_QUANTITY: "Qty di bawah MOQ supplier",
    NOTHING_LEFT_IN_ORIGIN: "Tidak ada qty yang tersisa di draft asal",
};

/** The marker on each draft line that a unit in revision holds (transaction-control ui.md, AC21). */
export const PO_REVISION_LINE_MARKER = "Menunggu revisi PPIC";

type PoBlocker = NonNullable<ResponsePurchaseOrderDTO["blockers"]>[number];

/** The cause text of a blocker. `RECOMMENDATION_IN_REVISION` names its unit from `details` (api.md → Blocker); bad details keep the base text. */
export function poBlockerCauseText(blocker: Pick<PoBlocker, "cause" | "details">): string {
    const base = PO_BLOCKER_CAUSE_TEXT[blocker.cause];
    if (blocker.cause !== "RECOMMENDATION_IN_REVISION") return base;
    const details = PoRecommendationInRevisionDetailsSchema.safeParse(blocker.details);
    return details.success ? `${base} (${details.data.unit_label})` : base;
}

/** BR10: the count of submit causes of a draft. IN_APPROVAL is no submit cause. The detail and the editor share it (BB74). */
export function submitBlockerCount(blockers: ResponsePurchaseOrderDTO["blockers"]): number {
    return (blockers ?? []).filter((blocker) => blocker.cause !== "IN_APPROVAL").length;
}

/** The slugs of the draft lines that hold a WO of a unit in revision (BR15). */
export function recommendationRevisionLineSlugs(blockers: ResponsePurchaseOrderDTO["blockers"]): ReadonlySet<string> {
    return new Set((blockers ?? []).filter((blocker) => blocker.cause === "RECOMMENDATION_IN_REVISION").flatMap((blocker) => blocker.item_slugs));
}

const HEADER_KEY_CAUSE: Readonly<Record<string, PurchaseOrderBlockerCauseDTO>> = {
    supplier: "SUPPLIER_INACTIVE",
    items: "LINES_INCOMPLETE",
    exchange_rate: "EXCHANGE_RATE_INVALID",
    expected_delivery_date: "ETA_MISSING",
    payment_terms: "PAYMENT_TERMS_INVALID",
};
const ITEM_KEY_CAUSE: Readonly<Record<string, PurchaseOrderBlockerCauseDTO>> = {
    item: "ITEM_INACTIVE",
    manual_reason: "WO_QTY_NOTE_MISSING",
};
const ITEM_KEY = /^items\[[^\]]+\]\.(\w+)$/;

/**
 * The blocker cause of a submit gate key (api.md → Blockers, column "Missing key of the gate").
 * Optional keys (`charges`, `vat`, `override_reason`) and unknown keys are never a cause: null.
 */
export function blockerCauseOfMissingKey(key: string): PurchaseOrderBlockerCauseDTO | null {
    const field = ITEM_KEY.exec(key)?.[1];
    return (field === undefined ? HEADER_KEY_CAUSE[key] : ITEM_KEY_CAUSE[field]) ?? null;
}

/** "Approver PO" means a holder of the approve key of the category (receipt-flow BR11). "PPIC" decides a Recommendation revision (BR22). */
export const PO_BLOCKER_OWNER_LABELS: Record<PurchaseOrderBlockerOwnerDTO, string> = {
    PURCHASE_STAFF: "Staff Purchase",
    PO_APPROVER: "Approver PO",
    PPIC: "PPIC",
};

export const PO_BLOCKER_ACTION_TEXT: Record<PurchaseOrderBlockerActionDTO, string> = {
    // The PO detail shows this action as the button that opens the panel "Ubah Supplier"; one action code has one screen text.
    CHANGE_SUPPLIER: "Ubah Supplier",
    COMPLETE_LINES: "Lengkapi qty dan harga baris",
    REPLACE_ITEM: "Ganti item baris",
    FILL_WO_QTY_NOTE: "Isi catatan qty baris",
    UPDATE_RATE: "Perbarui kurs",
    FILL_ETA: "Isi ETA",
    SET_PAYMENT_TERMS: "Atur termin pembayaran",
    VIEW_APPROVAL: "Lihat persetujuan",
    PICK_ACTIVE_SUPPLIER: "Pilih supplier aktif",
    ADD_SUPPLIER_LINK: "Tambahkan supplier di master item",
    FILL_PRICE: "Isi harga sebelum diajukan",
    FILL_PRICE_IN_DRAFT_CURRENCY: "Isi harga dalam currency draft",
    PICK_SAME_SUPPLIER: "Pilih draft dari satu supplier",
    PICK_SAME_CURRENCY: "Pilih draft dengan currency sama",
    REMOVE_DRAFT_FROM_SELECTION: "Keluarkan draft ini",
    REDUCE_DRAFTS: "Kurangi draft",
    PPIC_REVISION: "Penggabungan kebutuhan ke bulan berikutnya diputuskan PPIC melalui revisi Rekomendasi",
    SPLIT_PER_WO: "Pisahkan draft per WO",
    ALLOCATE_ALL_QUANTITY: "Bagi seluruh qty",
    MATCH_ORIGINAL_QUANTITY: "Samakan total dengan qty awal",
    USE_LINE_SPLIT: "Gunakan Ubah Supplier",
    MOVE_MANUAL_LINES: "Pindahkan seluruh baris",
    // Plain text, no link (ui.md → PO detail, AC21).
    WAIT_PPIC_REVISION: "Tunggu persetujuan revisi Rekomendasi",
    CHECK_MIN_ORDER_QUANTITY: "Tambah qty, atau lanjutkan bila supplier setuju",
    KEEP_QUANTITY_IN_ORIGIN: "Kurangi qty pindah, atau gunakan Gabung Draft",
};

/** "Staff Purchase", "Staff Purchase dan Approver PO": one or two owners. */
export const poBlockerOwnersText = (owners: readonly PurchaseOrderBlockerOwnerDTO[]): string =>
    owners.map((owner) => PO_BLOCKER_OWNER_LABELS[owner]).join(" dan ");
