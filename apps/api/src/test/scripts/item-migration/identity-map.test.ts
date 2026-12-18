import { describe, expect, test } from "bun:test";
import { buildIdentityMap, type LegacyFg, type LegacyRm } from "../../../../scripts/item-migration/identity-map.js";

const fg = (id: string, code: string, extra: Partial<LegacyFg> = {}): LegacyFg => ({ id, code, name: `FG ${code}`, status: "ACTIVE", deleted_at: null, ...extra });
const rm = (id: string, barcode: string | null, extra: Partial<LegacyRm> = {}): LegacyRm => ({ id, barcode, name: `RM ${barcode ?? "x"}`, paired_fg_id: null, deleted_at: null, ...extra });
const NONE = { sku: new Map<string, string>(), status: new Map<string, "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE">() };

describe("buildIdentityMap", () => {
    test("AC1: one item per FG and per RM, SKU = FG code or RM barcode", () => {
        const map = buildIdentityMap({ fgs: [fg("f1", "GOR-30")], rms: [rm("r1", "BTL-30")] }, NONE);

        expect(map.items.map((item) => [item.type, item.sku])).toEqual([["FG", "GOR-30"], ["RM", "BTL-30"]]);
        expect(map.itemOfFg("f1").ref).not.toBe(map.itemOfRm("r1").ref);
    });

    test("AC2: a soft-deleted RM keeps its deleted_at on the item", () => {
        const deletedAt = new Date("2026-10-01T00:00:00.000Z");

        const map = buildIdentityMap({ fgs: [], rms: [rm("r1", "LBL-OLD", { deleted_at: deletedAt })] }, NONE);

        expect(map.itemOfRm("r1").deleted_at).toEqual(deletedAt);
    });

    test("AC3, BR2: a paired RM gets no item and maps to the item of its FG", () => {
        const map = buildIdentityMap({ fgs: [fg("f1", "A30-GOR")], rms: [rm("r1", "A30-GOR", { paired_fg_id: "f1" })] }, NONE);

        expect(map.items).toHaveLength(1);
        expect(map.itemOfRm("r1")).toBe(map.itemOfFg("f1"));
        expect(map.itemOfRm("r1").sku).toBe("A30-GOR");
        expect(map.itemOfFg("f1").type).toBe("FG");
    });

    test("a paired RM maps to its FG even when its barcode differs", () => {
        const map = buildIdentityMap({ fgs: [fg("f1", "A30-GOR")], rms: [rm("r1", "OTHER", { paired_fg_id: "f1" })] }, NONE);

        expect(map.items.map((item) => item.sku)).toEqual(["A30-GOR"]);
    });

    test("BR4: FG status map; FAVOURITE becomes ACTIVE and PENDING stays open", () => {
        const map = buildIdentityMap({
            fgs: [
                fg("a", "A", { status: "ACTIVE" }), fg("n", "N", { status: "NEW_LAUNCHING" }), fg("d", "D", { status: "DISCONTINUE" }),
                fg("f", "FAV-50", { status: "FAVOURITE" }), fg("p", "NEW-50", { status: "PENDING" }),
            ],
            rms: [rm("r", "R")],
        }, NONE);

        expect(map.items.map((item) => item.status)).toEqual(["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE", "ACTIVE", null, "ACTIVE"]);
    });

    test("a STATUS override resolves PENDING; a SKU override replaces the legacy SKU (AC5)", () => {
        const map = buildIdentityMap(
            { fgs: [fg("p", "NEW-50", { status: "PENDING" }), fg("f1", "A10M-GOR")], rms: [rm("r1", "A10M-GOR")] },
            { sku: new Map([["RM:r1", "A10M-GOR-AT"]]), status: new Map([["p", "NEW_LAUNCHING" as const]]) },
        );

        expect(map.itemOfFg("p").status).toBe("NEW_LAUNCHING");
        expect(map.items.map((item) => item.sku)).toEqual(["NEW-50", "A10M-GOR", "A10M-GOR-AT"]);
    });

    test("an RM without a barcode has no SKU; a blank barcode too; SKUs are trimmed", () => {
        const map = buildIdentityMap({ fgs: [fg("f1", " GOR-1 ")], rms: [rm("r1", null), rm("r2", "   ")] }, NONE);

        expect(map.itemOfFg("f1").sku).toBe("GOR-1");
        expect(map.itemOfRm("r1").sku).toBeNull();
        expect(map.itemOfRm("r2").sku).toBeNull();
    });

    test("a paired RM never takes a SKU override", () => {
        const map = buildIdentityMap(
            { fgs: [fg("f1", "A30-GOR")], rms: [rm("r1", "A30-GOR", { paired_fg_id: "f1" })] },
            { sku: new Map([["RM:r1", "OTHER"]]), status: new Map() },
        );

        expect(map.itemOfRm("r1").sku).toBe("A30-GOR");
    });

    test("every source row gets exactly one target: the counts of AC23 (FG + unpaired RM)", () => {
        const fgs = [fg("f1", "A"), fg("f2", "B")];
        const rms = [rm("r1", "A", { paired_fg_id: "f1" }), rm("r2", "C"), rm("r3", "D")];

        const map = buildIdentityMap({ fgs, rms }, NONE);

        expect(map.items).toHaveLength(4);
        expect(map.items.filter((item) => item.type === "RM")).toHaveLength(2);
    });
});
