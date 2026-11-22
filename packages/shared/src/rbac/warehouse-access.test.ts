import { describe, expect, test } from "bun:test";
import {
    WAREHOUSE_ACCESS_REQUIRED_KEYS,
    holdsMasterKeyWithoutWarehouseRead,
    warehouseAccessChoiceOf,
    warehouseAccessKeys,
    warehouseScopeOf,
} from "./warehouse-access.ts";

// README BR16–BR18, AC32, AC33, AC35, AC36.
describe("warehouseAccessKeys (BR16)", () => {
    test("Tidak ada akses holds no warehouse key", () => {
        expect(warehouseAccessKeys({ scope: "none", level: "view", slugs: [] })).toEqual([]);
        expect(warehouseAccessKeys({ scope: "none", level: "master", slugs: ["gfg-sby"] })).toEqual([]);
    });

    test("Semua gudang + Lihat data is warehouse:read only", () => {
        expect(warehouseAccessKeys({ scope: "all", level: "view", slugs: [] })).toEqual(["warehouse:read"]);
    });

    test("Semua gudang + Lihat data + stok adds warehouse:stock:read", () => {
        expect(warehouseAccessKeys({ scope: "all", level: "stock", slugs: [] })).toEqual([
            "warehouse:read",
            "warehouse:stock:read",
        ]);
    });

    test("Semua gudang + Kelola master adds the four master keys (AC33)", () => {
        expect(warehouseAccessKeys({ scope: "all", level: "master", slugs: [] })).toEqual([
            "warehouse:read",
            "warehouse:stock:read",
            "warehouse:create",
            "warehouse:update",
            "warehouse:delete",
            "warehouse:restore",
        ]);
    });

    test("Gudang tertentu + Lihat data + stok is the scoped key and the stock key (AC32)", () => {
        expect(warehouseAccessKeys({ scope: "specific", level: "stock", slugs: ["gfg-sby"] })).toEqual([
            "warehouse:read:gfg-sby",
            "warehouse:stock:read",
        ]);
    });

    test("Gudang tertentu + Lihat data holds one scoped key per slug, once each", () => {
        expect(warehouseAccessKeys({ scope: "specific", level: "view", slugs: ["gfg-sby", "grm-prd", "gfg-sby"] })).toEqual([
            "warehouse:read:gfg-sby",
            "warehouse:read:grm-prd",
        ]);
    });

    test("Semua gudang ignores the slugs", () => {
        expect(warehouseAccessKeys({ scope: "all", level: "view", slugs: ["gfg-sby"] })).toEqual(["warehouse:read"]);
    });

    test("Gudang tertentu + Kelola master is refused (BR17)", () => {
        expect(() => warehouseAccessKeys({ scope: "specific", level: "master", slugs: ["gfg-sby"] })).toThrow();
    });

    test("a malformed slug is refused", () => {
        expect(() => warehouseAccessKeys({ scope: "specific", level: "view", slugs: ["*"] })).toThrow();
    });
});

describe("warehouseAccessChoiceOf (BR18)", () => {
    test("no warehouse key is Tidak ada akses, not adjusted", () => {
        expect(warehouseAccessChoiceOf([])).toEqual({ scope: "none", level: "view", slugs: [], adjusted: false, removed: [] });
        expect(warehouseAccessChoiceOf(["outlet:read", "drp:warehouse:read"])).toEqual({
            scope: "none",
            level: "view",
            slugs: [],
            adjusted: false,
            removed: [],
        });
    });

    test("only warehouse:read is Semua gudang, Lihat data, not adjusted (AC36)", () => {
        expect(warehouseAccessChoiceOf(["warehouse:read", "drp:warehouse:read", "outlet:read"])).toEqual({
            scope: "all",
            level: "view",
            slugs: [],
            adjusted: false,
            removed: [],
        });
    });

    test("read and the four master keys without stock:read is Lihat data, adjusted, removes the four (AC35)", () => {
        const result = warehouseAccessChoiceOf([
            "warehouse:read",
            "warehouse:create",
            "warehouse:update",
            "warehouse:delete",
            "warehouse:restore",
        ]);
        expect(result.scope).toBe("all");
        expect(result.level).toBe("view");
        expect(result.adjusted).toBe(true);
        expect(result.removed).toEqual(["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"]);
    });

    test("the keys of each choice map back to the same choice, not adjusted", () => {
        const choices = [
            { scope: "all", level: "view", slugs: [] },
            { scope: "all", level: "stock", slugs: [] },
            { scope: "all", level: "master", slugs: [] },
            { scope: "specific", level: "view", slugs: ["gfg-sby", "grm-prd"] },
            { scope: "specific", level: "stock", slugs: ["gfg-sby"] },
        ] as const;
        for (const choice of choices) {
            expect(warehouseAccessChoiceOf(warehouseAccessKeys(choice))).toEqual({ ...choice, slugs: [...choice.slugs], adjusted: false, removed: [] });
        }
    });

    test("only Warehouse keys is Gudang tertentu with its slugs", () => {
        const result = warehouseAccessChoiceOf(["warehouse:read:gfg-sby", "warehouse:read:grm-prd", "warehouse:stock:read"]);
        expect(result).toEqual({ scope: "specific", level: "stock", slugs: ["gfg-sby", "grm-prd"], adjusted: false, removed: [] });
    });

    test("Gudang tertentu with master keys is Lihat data and removes them", () => {
        const result = warehouseAccessChoiceOf(["warehouse:read:gfg-sby", "warehouse:update", "warehouse:delete"]);
        expect(result.scope).toBe("specific");
        expect(result.level).toBe("view");
        expect(result.adjusted).toBe(true);
        expect(result.removed).toEqual(["warehouse:update", "warehouse:delete"]);
    });

    test("a partial master set with stock is Lihat data + stok and removes the master keys", () => {
        const result = warehouseAccessChoiceOf(["warehouse:read", "warehouse:stock:read", "warehouse:update"]);
        expect(result.level).toBe("stock");
        expect(result.adjusted).toBe(true);
        expect(result.removed).toEqual(["warehouse:update"]);
    });

    test("warehouse:read held with a scoped key is Semua gudang and removes the scoped key", () => {
        const result = warehouseAccessChoiceOf(["warehouse:read", "warehouse:read:gfg-sby"]);
        expect(result.scope).toBe("all");
        expect(result.adjusted).toBe(true);
        expect(result.removed).toEqual(["warehouse:read:gfg-sby"]);
    });

    test("warehouse keys with no read access are Tidak ada akses and removed", () => {
        const result = warehouseAccessChoiceOf(["warehouse:stock:read", "warehouse:update"]);
        expect(result.scope).toBe("none");
        expect(result.adjusted).toBe(true);
        expect(result.removed).toEqual(["warehouse:stock:read", "warehouse:update"]);
    });

    test("drp:warehouse:read is not a Warehouse key and is never removed", () => {
        const result = warehouseAccessChoiceOf(["drp:warehouse:read", "warehouse:read:gfg-sby"]);
        expect(result.removed).toEqual([]);
        expect(result.adjusted).toBe(false);
    });
});

describe("holdsMasterKeyWithoutWarehouseRead (BR17)", () => {
    test("true for a master key without warehouse:read", () => {
        for (const key of ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"]) {
            expect(holdsMasterKeyWithoutWarehouseRead([key])).toBe(true);
        }
    });

    test("true also when a Warehouse key is present", () => {
        expect(holdsMasterKeyWithoutWarehouseRead(["warehouse:read:gfg-sby", "warehouse:update"])).toBe(true);
    });

    test("false with warehouse:read", () => {
        expect(holdsMasterKeyWithoutWarehouseRead(["warehouse:read", "warehouse:update"])).toBe(false);
    });

    test("false without a master key", () => {
        expect(holdsMasterKeyWithoutWarehouseRead([])).toBe(false);
        expect(holdsMasterKeyWithoutWarehouseRead(["warehouse:read:gfg-sby", "warehouse:stock:read"])).toBe(false);
        expect(holdsMasterKeyWithoutWarehouseRead(["drp:warehouse:read"])).toBe(false);
    });
});

// BR26, plan N4: the Gudang matcher ignores the stock opname keys, so a save keeps them.
describe("stock opname keys in warehouseAccessChoiceOf (BR26)", () => {
    const opnameKeys = ["warehouse:opname:read", "warehouse:opname:write", "warehouse:opname:approve", "warehouse:opname:tolerance"];

    test("the four opname keys alone are Tidak ada akses, not adjusted, nothing removed", () => {
        expect(warehouseAccessChoiceOf(opnameKeys)).toEqual({ scope: "none", level: "view", slugs: [], adjusted: false, removed: [] });
    });

    test("the opname keys do not change the choice of the Warehouse keys", () => {
        const choice = { scope: "all", level: "stock", slugs: [] } as const;
        expect(warehouseAccessChoiceOf([...warehouseAccessKeys(choice), ...opnameKeys])).toEqual({
            ...choice,
            slugs: [],
            adjusted: false,
            removed: [],
        });
        expect(warehouseAccessChoiceOf(["warehouse:read:gfg-sby", ...opnameKeys])).toEqual({
            scope: "specific",
            level: "view",
            slugs: ["gfg-sby"],
            adjusted: false,
            removed: [],
        });
    });

    test("an opname key is not a master key", () => {
        expect(holdsMasterKeyWithoutWarehouseRead(opnameKeys)).toBe(false);
        expect(warehouseAccessKeys({ scope: "all", level: "master", slugs: [] })).not.toContain("warehouse:opname:read");
    });
});

// Transfer revision 2026-11-22 (BR28, BR32) and stock opname BR26 (AC36): the keys that need Warehouse access.
describe("WAREHOUSE_ACCESS_REQUIRED_KEYS (transfer BR32, opname BR26)", () => {
    test("lists the eight transfer keys and the four opname keys", () => {
        expect(WAREHOUSE_ACCESS_REQUIRED_KEYS).toHaveLength(12);
        expect([...WAREHOUSE_ACCESS_REQUIRED_KEYS].sort()).toEqual([
            "warehouse:opname:approve",
            "warehouse:opname:read",
            "warehouse:opname:tolerance",
            "warehouse:opname:write",
            "warehouse:transfer:approve-loss",
            "warehouse:transfer:approve-receive",
            "warehouse:transfer:approve-send",
            "warehouse:transfer:prepare",
            "warehouse:transfer:read",
            "warehouse:transfer:receive",
            "warehouse:transfer:send",
            "warehouse:transfer:write",
        ]);
    });
});

describe("warehouseScopeOf (BR28)", () => {
    test("a system position and a holder of warehouse:read get all Warehouses", () => {
        expect(warehouseScopeOf([], true)).toEqual({ all: true });
        expect(warehouseScopeOf(["warehouse:read"], false)).toEqual({ all: true });
        expect(warehouseScopeOf(["warehouse:read", "warehouse:read:gfg-sby"], false)).toEqual({ all: true });
    });

    test("scoped keys give their slugs once each, in key order", () => {
        expect(warehouseScopeOf(["warehouse:read:b", "warehouse:read:a", "warehouse:read:b"], false)).toEqual({
            all: false,
            slugs: ["b", "a"],
        });
    });

    test("no Warehouse key, a wildcard, and a transfer key alone give no slug", () => {
        expect(warehouseScopeOf([], false)).toEqual({ all: false, slugs: [] });
        expect(warehouseScopeOf(["warehouse:read:*"], false)).toEqual({ all: false, slugs: [] });
        expect(warehouseScopeOf(["warehouse:transfer:read", "drp:warehouse:read"], false)).toEqual({ all: false, slugs: [] });
    });
});
