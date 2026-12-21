import { describe, expect, test } from "bun:test";
import type { LegacyFg, LegacyRm } from "../../../../scripts/item-migration/identity-map.js";
import { collectBlockers, emptyMapping, resolveMapping, type LegacySnapshot, type SupplierRow } from "../../../../scripts/item-migration/blockers.js";
import type { MappingRow } from "../../../../scripts/item-migration/mapping-file.js";

const fg = (id: string, code: string, extra: Partial<LegacyFg> = {}): LegacyFg => ({ id, code, name: `FG ${code}`, status: "ACTIVE", deleted_at: null, ...extra });
const rm = (id: string, barcode: string | null, extra: Partial<LegacyRm> = {}): LegacyRm => ({ id, barcode, name: `RM ${barcode ?? "x"}`, paired_fg_id: null, deleted_at: null, ...extra });
const sup = (rm_id: string, supplier_code: string, is_preferred: boolean): SupplierRow => ({ rm_id, supplier_code, is_preferred, lead_time: null });
const snapshot = (extra: Partial<LegacySnapshot> = {}): LegacySnapshot => ({
    fgs: [], rms: [], supplier_rows: [], issuance_collisions: [], unknown_locations: [], key_collisions: [], incomplete_items: [],
    issuance_fractional: [], recipe_quantity_invalid: [], stock_fractional: [], stock_refused: [], category_names_too_long: [],
    history_line_collisions: [], history_qty_fractional: [], history_location_unknown: [], history_transfer_condition: [], history_condition_document_check: [], ...extra,
});
const row = (line: number, kind: MappingRow["kind"], source_type: "FG" | "RM", source_code: string, value: string): MappingRow => ({ line, kind, source_type, source_code, value });
const kinds = (snap: LegacySnapshot, mapping = emptyMapping()) => collectBlockers(snap, mapping).map((blocker) => blocker.kind);

describe("resolveMapping: rows of a paired FG and RM share one item (CODE review r1, s2-F1)", () => {
    const pair = (extra: Partial<LegacySnapshot> = {}) => snapshot({ fgs: [fg("f1", "A30-GOR")], rms: [rm("r1", "A30-GOR", { paired_fg_id: "f1" })], ...extra });

    test("two PREFERRED_SUPPLIER rows, one per source, are refused with both line numbers", () => {
        const snap = pair({ supplier_rows: [sup("r1", "S1", false), sup("r1", "S2", false)] });
        const { refusals } = resolveMapping([row(2, "PREFERRED_SUPPLIER", "FG", "A30-GOR", "S1"), row(3, "PREFERRED_SUPPLIER", "RM", "A30-GOR", "S2")], snap);

        expect(refusals).toHaveLength(1);
        expect(refusals[0]).toMatchObject({ line: 3 });
        expect(refusals[0]!.reason).toContain("baris 2");
    });

    test("two LEAD_TIME rows for the same item and supplier are refused; another supplier is not", () => {
        const snap = pair({ supplier_rows: [{ ...sup("r1", "S1", true), lead_time: 0 }, { ...sup("r1", "S2", false), lead_time: 0 }] });
        const { refusals } = resolveMapping([
            row(2, "LEAD_TIME", "FG", "A30-GOR", "S1:5"), row(3, "LEAD_TIME", "RM", "A30-GOR", "S1:7"), row(4, "LEAD_TIME", "RM", "A30-GOR", "S2:7"),
        ], snap);

        expect(refusals).toHaveLength(1);
        expect(refusals[0]).toMatchObject({ line: 3 });
        expect(refusals[0]!.reason).toContain("baris 2");
    });

    test("two DROP_SUPPLIER rows for the same supplier are refused; the first stays applied", () => {
        const rows = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11"];
        const snap = pair({ supplier_rows: rows.map((code, index) => sup("r1", code, index === 0)) });
        const { applied, refusals } = resolveMapping([row(2, "DROP_SUPPLIER", "FG", "A30-GOR", "S2"), row(3, "DROP_SUPPLIER", "RM", "A30-GOR", "S2")], snap);

        expect(refusals).toHaveLength(1);
        expect(refusals[0]).toMatchObject({ line: 3 });
        expect([...(applied.drop.get("FG:f1") ?? [])]).toEqual(["S2"]);
    });
});

describe("collectBlockers: CATEGORY_NAME_TOO_LONG (CODE review r1, s3-F2)", () => {
    test("a legacy category name over 100 characters is one blocker that the user fixes in the old system", () => {
        const blockers = collectBlockers(snapshot({ category_names_too_long: [{ source: "RM", name: "k".repeat(150), length: 150 }] }), emptyMapping());

        expect(blockers).toHaveLength(1);
        expect(blockers[0]).toMatchObject({ kind: "CATEGORY_NAME_TOO_LONG", resolvers: [] });
        expect(blockers[0]!.message).toContain("150");
    });
});

describe("collectBlockers: SKU", () => {
    test("AC4: a SKU used by an FG and an unpaired RM is one blocker with the listed text", () => {
        const blockers = collectBlockers(snapshot({ fgs: [fg("f1", "A10M-GOR")], rms: [rm("r1", "A10M-GOR")] }), emptyMapping());

        expect(blockers).toHaveLength(1);
        expect(blockers[0]).toMatchObject({ kind: "SKU_COLLISION", message: "SKU A10M-GOR dipakai FG dan RM" });
    });

    test("no blocker when SKUs differ, and none for a paired RM with the SKU of its FG", () => {
        const snap = snapshot({ fgs: [fg("f1", "A30-GOR")], rms: [rm("r1", "A30-GOR", { paired_fg_id: "f1" }), rm("r2", "BTL-30")] });

        expect(kinds(snap)).toEqual([]);
    });

    test("AC5: a SKU mapping on the RM resolves the collision", () => {
        const snap = snapshot({ fgs: [fg("f1", "A10M-GOR")], rms: [rm("r1", "A10M-GOR")] });
        const { applied, refusals } = resolveMapping([row(2, "SKU", "RM", "A10M-GOR", "A10M-GOR-AT")], snap);

        expect(refusals).toEqual([]);
        expect(collectBlockers(snap, applied)).toEqual([]);
    });

    test("AC6: an RM without a barcode is a blocker; an id: mapping row resolves it", () => {
        const snap = snapshot({ rms: [rm("0b6f", null, { name: "Botol lama" })] });

        const open = collectBlockers(snap, emptyMapping());
        expect(open).toHaveLength(1);
        expect(open[0]).toMatchObject({ kind: "SKU_MISSING" });
        expect(open[0]!.message).toBe("RM tanpa barcode Botol lama (id:0b6f)");

        const { applied, refusals } = resolveMapping([row(2, "SKU", "RM", "id:0b6f", "BTL-NEW")], snap);
        expect(refusals).toEqual([]);
        expect(collectBlockers(snap, applied)).toEqual([]);
    });

    test("a barcode of spaces counts as no barcode", () => {
        expect(kinds(snapshot({ rms: [rm("r1", "   ")] }))).toEqual(["SKU_MISSING"]);
    });

    test("a SKU that fails ItemSkuSchema is a blocker (Q18): formula prefix, too long", () => {
        const snap = snapshot({ fgs: [fg("f1", "=CMD"), fg("f2", "X".repeat(101)), fg("f3", "GOOD-1")] });

        const open = collectBlockers(snap, emptyMapping());

        expect(open.map((blocker) => blocker.kind)).toEqual(["SKU_INVALID", "SKU_INVALID"]);
    });

    test("a soft-deleted FG still holds its SKU", () => {
        const snap = snapshot({ fgs: [fg("f1", "OLD-1", { deleted_at: new Date() })], rms: [rm("r1", "OLD-1")] });

        expect(kinds(snap)).toEqual(["SKU_COLLISION"]);
    });
});

describe("collectBlockers: FG status", () => {
    test("AC9: PENDING is a blocker that names the FG; a STATUS mapping resolves it", () => {
        const snap = snapshot({ fgs: [fg("f1", "NEW-50", { status: "PENDING" })] });

        const open = collectBlockers(snap, emptyMapping());
        expect(open).toHaveLength(1);
        expect(open[0]!.kind).toBe("FG_STATUS_PENDING");
        expect(open[0]!.message).toContain("NEW-50");

        const { applied } = resolveMapping([row(2, "STATUS", "FG", "NEW-50", "NEW_LAUNCHING")], snap);
        expect(collectBlockers(snap, applied)).toEqual([]);
    });

    test("FAVOURITE and the other statuses are no blocker (AC8 maps them)", () => {
        const snap = snapshot({ fgs: [fg("f1", "FAV-50", { status: "FAVOURITE" }), fg("f2", "D", { status: "DISCONTINUE" })] });

        expect(kinds(snap)).toEqual([]);
    });
});

describe("collectBlockers: suppliers", () => {
    test("AC7: supplier rows and none preferred is a blocker that names the item", () => {
        const snap = snapshot({ rms: [rm("r1", "ALK-96")], supplier_rows: [sup("r1", "SUP-1", false), sup("r1", "SUP-2", false)] });

        const open = collectBlockers(snap, emptyMapping());

        expect(open).toHaveLength(1);
        expect(open[0]!.kind).toBe("SUPPLIER_NO_PREFERRED");
        expect(open[0]!.message).toContain("ALK-96");
    });

    test("a preferred row, or no supplier row at all, is no blocker", () => {
        const snap = snapshot({ rms: [rm("r1", "A"), rm("r2", "B")], supplier_rows: [sup("r1", "SUP-1", true), sup("r1", "SUP-2", false)] });

        expect(kinds(snap)).toEqual([]);
    });

    test("a PREFERRED_SUPPLIER mapping resolves it", () => {
        const snap = snapshot({ rms: [rm("r1", "ALK-96")], supplier_rows: [sup("r1", "SUP-1", false), sup("r1", "SUP-2", false)] });

        const { applied, refusals } = resolveMapping([row(2, "PREFERRED_SUPPLIER", "RM", "ALK-96", "SUP-2")], snap);

        expect(refusals).toEqual([]);
        expect(collectBlockers(snap, applied)).toEqual([]);
    });

    test("more than 5 suppliers is a blocker; DROP_SUPPLIER rows resolve it only when enough are dropped", () => {
        const rows = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"].map((code) => sup("r1", code, code === "S1"));
        const snap = snapshot({ rms: [rm("r1", "BIG-1")], supplier_rows: rows });

        expect(kinds(snap)).toEqual(["SUPPLIER_TOO_MANY"]);

        const one = resolveMapping([row(2, "DROP_SUPPLIER", "RM", "BIG-1", "S7")], snap);
        expect(kinds(snap, one.applied)).toEqual(["SUPPLIER_TOO_MANY"]);

        const two = resolveMapping([row(2, "DROP_SUPPLIER", "RM", "BIG-1", "S7"), row(3, "DROP_SUPPLIER", "RM", "BIG-1", "S6")], snap);
        expect(two.refusals).toEqual([]);
        expect(kinds(snap, two.applied)).toEqual([]);
    });

    test("exactly 5 suppliers is no blocker", () => {
        const rows = ["S1", "S2", "S3", "S4", "S5"].map((code) => sup("r1", code, code === "S1"));

        expect(kinds(snapshot({ rms: [rm("r1", "FIVE")], supplier_rows: rows }))).toEqual([]);
    });

    test("dropping the preferred supplier leaves the item with no preferred row", () => {
        const rows = ["S1", "S2", "S3", "S4", "S5", "S6"].map((code) => sup("r1", code, code === "S1"));
        const snap = snapshot({ rms: [rm("r1", "BIG-1")], supplier_rows: rows });

        const { applied } = resolveMapping([row(2, "DROP_SUPPLIER", "RM", "BIG-1", "S1")], snap);

        expect(kinds(snap, applied)).toEqual(["SUPPLIER_NO_PREFERRED"]);
    });

    test("the supplier rows of a paired RM count for the FG item", () => {
        const snap = snapshot({
            fgs: [fg("f1", "A30-GOR")], rms: [rm("r1", "A30-GOR", { paired_fg_id: "f1" })],
            supplier_rows: [sup("r1", "SUP-1", false)],
        });

        const open = collectBlockers(snap, emptyMapping());

        expect(open.map((blocker) => blocker.kind)).toEqual(["SUPPLIER_NO_PREFERRED"]);
        expect(open[0]!.message).toContain("A30-GOR");
    });

    test("the same supplier twice on one item is a duplicate blocker; different suppliers are not", () => {
        const dup = snapshot({ rms: [rm("r1", "X")], supplier_rows: [sup("r1", "SUP-1", true), sup("r1", "SUP-1", false)] });

        expect(kinds(dup)).toEqual(["SUPPLIER_DUPLICATE"]);
    });
});

describe("collectBlockers: collisions found by the database reads", () => {
    test("an issuance collision of an FG and its paired RM is a blocker without a resolver (Q20)", () => {
        const snap = snapshot({ issuance_collisions: [{ sku: "A30-GOR", channel_code: "ONLINE", year: 2026, month: 11 }] });

        const open = collectBlockers(snap, emptyMapping());

        expect(open).toHaveLength(1);
        expect(open[0]).toMatchObject({ kind: "ISSUANCE_COLLISION", resolvers: [] });
        expect(open[0]!.message).toContain("A30-GOR");
        expect(open[0]!.message).toContain("2026-11");
    });

    test("an unknown stock location is a blocker", () => {
        const snap = snapshot({ unknown_locations: [{ sku: "BTL-30", location_id: "nowhere", stock_condition: "GOOD" }] });

        const open = collectBlockers(snap, emptyMapping());

        expect(open.map((blocker) => blocker.kind)).toEqual(["STOCK_LOCATION_UNKNOWN"]);
        expect(open[0]!.message).toContain("nowhere");
    });

    test("no collision rows, no blocker", () => {
        expect(kinds(snapshot())).toEqual([]);
    });
});

describe("resolveMapping: tampered file (AB3)", () => {
    const collision = snapshot({ fgs: [fg("f1", "A10M-GOR")], rms: [rm("r1", "A10M-GOR")] });

    test("a code that is not a blocker is refused with its line", () => {
        const snap = snapshot({ fgs: [fg("f1", "GOR-30")], rms: [rm("r1", "BTL-30")] });

        const { refusals } = resolveMapping([row(7, "SKU", "RM", "BTL-30", "BTL-NEW")], snap);

        expect(refusals).toEqual([{ line: 7, reason: expect.stringContaining("blocker") }]);
    });

    test("a SKU that another item already uses is refused", () => {
        const { refusals } = resolveMapping([row(4, "SKU", "RM", "A10M-GOR", "A10M-GOR")], collision);

        expect(refusals).toEqual([{ line: 4, reason: expect.stringContaining("dipakai") }]);
    });

    test("a SKU with a formula prefix or one that fails the SKU schema is refused", () => {
        const { refusals } = resolveMapping([row(2, "SKU", "RM", "A10M-GOR", "=1+1")], collision);

        expect(refusals.map((refusal) => refusal.line)).toEqual([2]);
    });

    test("two rows that give the same new SKU: the second is refused", () => {
        const snap = snapshot({ fgs: [fg("f1", "A"), fg("f2", "B")], rms: [rm("r1", "A"), rm("r2", "B")] });

        const { refusals } = resolveMapping([row(2, "SKU", "RM", "A", "NEW-1"), row(3, "SKU", "RM", "B", "NEW-1")], snap);

        expect(refusals).toEqual([{ line: 3, reason: expect.stringContaining("baris lain") }]);
    });

    test("an unknown source is refused", () => {
        const { refusals } = resolveMapping([row(2, "SKU", "FG", "NOPE", "X")], collision);

        expect(refusals).toEqual([{ line: 2, reason: expect.stringContaining("tidak ditemukan") }]);
    });

    test("a row for a paired RM is refused: it has no item of its own", () => {
        const snap = snapshot({ fgs: [fg("f1", "A30-GOR")], rms: [rm("r1", "A30-GOR", { paired_fg_id: "f1" })] });

        const { refusals } = resolveMapping([row(2, "SKU", "RM", "A30-GOR", "OTHER")], snap);

        expect(refusals).toHaveLength(1);
    });

    test("a supplier that the item does not have is refused for PREFERRED_SUPPLIER and DROP_SUPPLIER", () => {
        const snap = snapshot({ rms: [rm("r1", "ALK-96")], supplier_rows: [sup("r1", "SUP-1", false)] });

        const { refusals } = resolveMapping([row(2, "PREFERRED_SUPPLIER", "RM", "ALK-96", "SUP-9")], snap);

        expect(refusals).toEqual([{ line: 2, reason: expect.stringContaining("SUP-9") }]);
    });

    test("STATUS for an FG whose status is not PENDING is refused", () => {
        const snap = snapshot({ fgs: [fg("f1", "GOR-30")] });

        const { refusals } = resolveMapping([row(2, "STATUS", "FG", "GOR-30", "ACTIVE")], snap);

        expect(refusals).toHaveLength(1);
    });

    test("a valid row stays applied while a bad row is refused", () => {
        const { applied, refusals } = resolveMapping(
            [row(2, "SKU", "RM", "A10M-GOR", "A10M-GOR-AT"), row(3, "SKU", "FG", "NOPE", "X")], collision,
        );

        expect(refusals.map((refusal) => refusal.line)).toEqual([3]);
        expect(applied.sku.get("RM:r1")).toBe("A10M-GOR-AT");
    });
});

describe("collectBlockers: item keys and item fields (T8)", () => {
    test("AC19: a collision on a mirror unique key is one blocker with the table and the item; the mapping file cannot resolve it", () => {
        const snap = snapshot({
            fgs: [fg("f1", "A30-GOR")],
            key_collisions: [{ table: "rm_forecasts", sku: "A30-GOR", key: "2027-1" }],
        });

        const blockers = collectBlockers(snap, emptyMapping());

        expect(blockers).toEqual([{
            kind: "KEY_COLLISION", resolvers: [],
            message: "Bentrok kunci unik setelah peta item: rm_forecasts A30-GOR (2027-1) (perbaiki di sistem lama)",
        }]);
    });

    test("an FG or RM that lacks a required column is one blocker that names the missing columns", () => {
        const snap = snapshot({
            incomplete_items: [
                { type: "FG", label: "GOR-30", missing: ["kategori", "size"] },
                { type: "RM", label: "BTL-30", missing: ["unit"] },
            ],
        });

        const blockers = collectBlockers(snap, emptyMapping());

        expect(blockers.map((blocker) => [blocker.kind, blocker.message, blocker.resolvers])).toEqual([
            ["ITEM_INCOMPLETE", "FG GOR-30 belum lengkap untuk menjadi item: tanpa kategori, size", []],
            ["ITEM_INCOMPLETE", "RM BTL-30 belum lengkap untuk menjadi item: tanpa unit", []],
        ]);
    });
});

describe("collectBlockers: an RM without a barcode has a stable label in every text (QA Q4)", () => {
    const label = (id: string, name: string) => `RM tanpa barcode ${name} (id:${id})`;

    test.each([[null], [""], ["   "]])("a barcode of %p names the RM by name and id in each supplier blocker", (barcode) => {
        const rows = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11"].map((code) => sup("r1", code, false));
        const snap = snapshot({
            rms: [rm("r1", barcode, { name: "Botol lama" })],
            supplier_rows: [...rows, { ...sup("r1", "S1", false), lead_time: 0 }],
        });

        const messages = collectBlockers(snap, emptyMapping()).filter((blocker) => blocker.kind.startsWith("SUPPLIER")).map((blocker) => blocker.message);

        expect(messages.length).toBeGreaterThan(3);
        for (const message of messages) {
            expect(message).toContain(label("r1", "Botol lama"));
        }
    });

    test("a mapped SKU is the label once the mapping file gives one", () => {
        const snap = snapshot({ rms: [rm("r1", null, { name: "Botol lama" })], supplier_rows: [sup("r1", "S1", false)] });
        const { applied } = resolveMapping([row(2, "SKU", "RM", "id:r1", "BTL-NEW")], snap);

        const messages = collectBlockers(snap, applied).map((blocker) => blocker.message);

        expect(messages).toEqual(["Supplier utama belum dipilih: BTL-NEW"]);
    });
});
