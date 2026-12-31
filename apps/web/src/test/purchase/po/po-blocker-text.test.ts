import { describe, expect, it } from "vitest";
import { PURCHASE_ORDER_BLOCKER_ACTION, PURCHASE_ORDER_BLOCKER_CAUSE, PURCHASE_ORDER_BLOCKER_OWNER } from "@erp/shared/purchase/po/po.schema";
import { PO_BLOCKER_ACTION_TEXT, PO_BLOCKER_CAUSE_TEXT, PO_REVISION_LINE_MARKER, blockerCauseOfMissingKey, PO_BLOCKER_OWNER_LABELS, poBlockerCauseText, poBlockerOwnersText, recommendationRevisionLineSlugs } from "@/features/purchase/po/po-blocker-text";

describe("PO blocker texts (api.md → Blockers, BR10, BR11)", () => {
    it.each(PURCHASE_ORDER_BLOCKER_CAUSE)("cause %s has a text", (cause) => {
        expect(PO_BLOCKER_CAUSE_TEXT[cause].length).toBeGreaterThan(0);
    });
    it.each(PURCHASE_ORDER_BLOCKER_OWNER)("owner %s has a label", (owner) => {
        expect(PO_BLOCKER_OWNER_LABELS[owner].length).toBeGreaterThan(0);
    });
    it.each(PURCHASE_ORDER_BLOCKER_ACTION)("action %s has a text", (action) => {
        expect(PO_BLOCKER_ACTION_TEXT[action].length).toBeGreaterThan(0);
    });

    it("uses the exact texts of api.md → Blockers", () => {
        expect(PO_BLOCKER_CAUSE_TEXT).toEqual({
            SUPPLIER_INACTIVE: "Supplier tidak aktif",
            LINES_INCOMPLETE: "Belum ada baris, atau qty atau harga baris masih kosong",
            ITEM_INACTIVE: "Item baris tidak aktif",
            WO_QTY_NOTE_MISSING: "Qty melebihi kebutuhan WO tanpa catatan",
            EXCHANGE_RATE_INVALID: "Kurs tidak valid",
            ETA_MISSING: "ETA belum diisi",
            PAYMENT_TERMS_INVALID: "Termin pembayaran kosong atau tidak sama dengan total supplier",
            IN_APPROVAL: "PO sedang dalam proses Approval",
            // PU2 (draft-flexibility api.md → Blockers): the base text; the page adds the item, month, or count from `details`.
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
            // PU3 (transaction-control api.md → Blocker): the base text; the unit label comes from `details`.
            RECOMMENDATION_IN_REVISION: "Menunggu revisi PPIC",
            // draft-move-panel (api.md → Blockers): a warning, and a refusal.
            BELOW_MIN_ORDER_QUANTITY: "Qty di bawah MOQ supplier",
            NOTHING_LEFT_IN_ORIGIN: "Tidak ada qty yang tersisa di draft asal",
        });
        expect(PO_BLOCKER_OWNER_LABELS).toEqual({ PURCHASE_STAFF: "Staff Purchase", PO_APPROVER: "Approver PO", PPIC: "PPIC" });
        expect(PO_BLOCKER_ACTION_TEXT).toEqual({
            // The action of SUPPLIER_INACTIVE on the PO detail opens the panel "Ubah Supplier": one action code has one screen text.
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
            WAIT_PPIC_REVISION: "Tunggu persetujuan revisi Rekomendasi",
            CHECK_MIN_ORDER_QUANTITY: "Tambah qty, atau lanjutkan bila supplier setuju",
            KEEP_QUANTITY_IN_ORIGIN: "Kurangi qty pindah, atau gunakan Gabung Draft",
        });
    });

    it("AC35, BR22: a month conflict names Staff Purchase and PPIC, and the action text says PPIC decides the move", () => {
        expect(poBlockerOwnersText(["PURCHASE_STAFF", "PPIC"])).toBe("Staff Purchase dan PPIC");
        expect(PO_BLOCKER_ACTION_TEXT.PPIC_REVISION).toBe("Penggabungan kebutuhan ke bulan berikutnya diputuskan PPIC melalui revisi Rekomendasi");
        expect(PO_BLOCKER_CAUSE_TEXT.SAME_ITEM_OTHER_MONTH_WO).toBe("RM sama dari WO bulan berbeda");
    });

    it("BR5: the inactive supplier reads 'Pilih supplier aktif' in the panel and 'Ubah Supplier' on the PO detail", () => {
        expect(PO_BLOCKER_ACTION_TEXT.PICK_ACTIVE_SUPPLIER).toBe("Pilih supplier aktif");
        expect(PO_BLOCKER_ACTION_TEXT.CHANGE_SUPPLIER).toBe("Ubah Supplier");
    });

    it("joins two owners with 'dan'", () => {
        expect(poBlockerOwnersText(["PURCHASE_STAFF", "PO_APPROVER"])).toBe("Staff Purchase dan Approver PO");
        expect(poBlockerOwnersText(["PO_APPROVER"])).toBe("Approver PO");
    });
});

describe("RECOMMENDATION_IN_REVISION text from details (AC21, BR15)", () => {
    const blocker = (details: Record<string, unknown> | null | undefined) => ({
        cause: "RECOMMENDATION_IN_REVISION" as const,
        owners: ["PPIC" as const],
        action: "WAIT_PPIC_REVISION" as const,
        item_slugs: ["poi-1"],
        details: details as Record<string, never> | null | undefined,
    });

    it("AC21: the cause names the unit label of details", () => {
        expect(poBlockerCauseText(blocker({ unit_label: "RM Lokal Jan 2027", work_order_ids: [1, 2] }))).toBe("Menunggu revisi PPIC (RM Lokal Jan 2027)");
    });

    it.each([null, undefined, {}, { unit_label: "", work_order_ids: [1] }])("falls back to the base text for details %j", (details) => {
        expect(poBlockerCauseText(blocker(details))).toBe("Menunggu revisi PPIC");
    });

    it("another cause keeps its base text", () => {
        const eta = { cause: "ETA_MISSING" as const, owners: ["PURCHASE_STAFF" as const], action: "FILL_ETA" as const, item_slugs: [] };
        expect(poBlockerCauseText(eta)).toBe("ETA belum diisi");
    });

    it("AC21: the lines of every unit in revision are marked, and no other cause marks a line", () => {
        const lines = recommendationRevisionLineSlugs([
            blocker({ unit_label: "A", work_order_ids: [1] }),
            { ...blocker({ unit_label: "B", work_order_ids: [2] }), item_slugs: ["poi-2", "poi-1"] },
            { cause: "LINES_INCOMPLETE", owners: ["PURCHASE_STAFF"], action: "COMPLETE_LINES", item_slugs: ["poi-9"] },
        ]);
        expect([...lines].sort()).toEqual(["poi-1", "poi-2"]);
        expect(recommendationRevisionLineSlugs(undefined).size).toBe(0);
        expect(PO_REVISION_LINE_MARKER).toBe("Menunggu revisi PPIC");
    });
});

describe("missing key → blocker cause (api.md → Blockers, column 'Missing key of the gate')", () => {
    it.each([
        ["supplier", "SUPPLIER_INACTIVE"],
        ["items", "LINES_INCOMPLETE"],
        ["items[bahan-a].item", "ITEM_INACTIVE"],
        ["items[bahan-a].manual_reason", "WO_QTY_NOTE_MISSING"],
        ["exchange_rate", "EXCHANGE_RATE_INVALID"],
        ["expected_delivery_date", "ETA_MISSING"],
        ["payment_terms", "PAYMENT_TERMS_INVALID"],
    ] as const)("%s maps to %s", (key, cause) => {
        expect(blockerCauseOfMissingKey(key)).toBe(cause);
    });

    it.each(["vat", "charges", "items[bahan-a].override_reason", "unknown_key"])("%s has no blocker cause", (key) => {
        expect(blockerCauseOfMissingKey(key)).toBeNull();
    });
});
