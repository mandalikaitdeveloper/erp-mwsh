import { describe, expect, it } from "vitest";
import { PURCHASE_ORDER_BLOCKER_ACTION, PURCHASE_ORDER_BLOCKER_CAUSE, PURCHASE_ORDER_BLOCKER_OWNER } from "@erp/shared/purchase/po/po.schema";
import { PO_BLOCKER_ACTION_TEXT, PO_BLOCKER_CAUSE_TEXT, blockerCauseOfMissingKey, PO_BLOCKER_OWNER_LABELS, poBlockerOwnersText } from "@/features/purchase/po/po-blocker-text";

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
        });
        expect(PO_BLOCKER_OWNER_LABELS).toEqual({ PURCHASE_STAFF: "Staff Purchase", PO_APPROVER: "Approver PO" });
        expect(PO_BLOCKER_ACTION_TEXT).toEqual({
            CHANGE_SUPPLIER: "Hapus draft dan buat PO dengan supplier aktif",
            COMPLETE_LINES: "Lengkapi qty dan harga baris",
            REPLACE_ITEM: "Ganti item baris",
            FILL_WO_QTY_NOTE: "Isi catatan qty baris",
            UPDATE_RATE: "Perbarui kurs",
            FILL_ETA: "Isi ETA",
            SET_PAYMENT_TERMS: "Atur termin pembayaran",
            VIEW_APPROVAL: "Lihat persetujuan",
        });
    });

    it("joins two owners with 'dan'", () => {
        expect(poBlockerOwnersText(["PURCHASE_STAFF", "PO_APPROVER"])).toBe("Staff Purchase dan Approver PO");
        expect(poBlockerOwnersText(["PO_APPROVER"])).toBe("Approver PO");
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
