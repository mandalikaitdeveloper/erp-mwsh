import { describe, expect, test } from "bun:test";
import { getAllPermissionKeys, isValidPermissionKey, PERMISSIONS } from "./permissions.ts";
import { purchaseCapabilityPermissions } from "./purchase-capabilities.ts";
import { PERMISSION_PREREQUISITES, isPrerequisiteMet, missingPrerequisites, permissionDependents, permissionPrerequisites } from "./permission-dependencies.ts";

// #111 BR3: one explicit map of the keys each key needs.
describe("permission dependencies", () => {
    test("covers every registry key and names only registry keys", () => {
        expect(Object.keys(PERMISSION_PREREQUISITES).sort()).toEqual([...getAllPermissionKeys()].sort());
        for (const needs of Object.values(PERMISSION_PREREQUISITES)) {
            for (const key of needs) expect(isValidPermissionKey(key)).toBe(true);
        }
    });

    test("has no cycle and no self dependency", () => {
        const state = new Map<string, "visiting" | "done">();
        const visit = (key: string): void => {
            if (state.get(key) === "done") return;
            expect(state.get(key)).not.toBe("visiting");
            state.set(key, "visiting");
            for (const next of permissionPrerequisites(key)) {
                expect(next).not.toBe(key);
                visit(next);
            }
            state.set(key, "done");
        };
        for (const key of getAllPermissionKeys()) visit(key);
    });

    test("a non-read key needs the read key of its own scope", () => {
        expect(permissionPrerequisites(PERMISSIONS.warehouse.delete)).toContain(PERMISSIONS.warehouse.read);
        expect(permissionPrerequisites(PERMISSIONS.item.fgDelete)).toContain(PERMISSIONS.item.fgRead);
        expect(permissionPrerequisites(PERMISSIONS.warehouse.read)).toEqual([]);
    });

    test("a scope without a view key adds no read prerequisite", () => {
        expect(permissionPrerequisites(PERMISSIONS.system.roleManage)).toEqual([]);
        expect(permissionPrerequisites(PERMISSIONS.inventory.issuanceChannelManage)).toEqual([]);
        expect(permissionPrerequisites("forecast:settings")).toEqual([]);
        expect(permissionPrerequisites("forecast:rm:anchor-groups")).toEqual([]);
        expect(permissionPrerequisites("forecast:rm:buffer")).toEqual([]);
    });

    test("the Estimasi Pembelian read key needs forecast:rm:read (purchase-estimate api.md → Keys)", () => {
        expect(permissionPrerequisites("forecast:rm:purchase-estimate:read")).toEqual(["forecast:rm:read"]);
        expect(permissionDependents("forecast:rm:read")).toContain("forecast:rm:purchase-estimate:read");
    });

    test("each PO write key needs its draft bundle", () => {
        for (const category of ["FRAGRANCE", "IMPORT", "LOCAL"] as const) {
            const [, write, ...rest] = purchaseCapabilityPermissions(category, "draft");
            const needs = permissionPrerequisites(write!);
            for (const key of [purchaseCapabilityPermissions(category, "read")[0]!, ...rest]) expect(needs).toContain(key);
        }
    });

    // receipt-flow BR17, rbac BR3: a PO has no destination Warehouse, so no PO write key needs warehouse:read.
    test("no PO write key needs warehouse:read (BR17)", () => {
        for (const key of [PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.localWrite]) {
            expect(permissionPrerequisites(key)).not.toContain(PERMISSIONS.warehouse.read);
        }
    });

    test("production:recipe:write needs production:recipe:read; read needs nothing (BR12)", () => {
        expect(permissionPrerequisites("production:recipe:read")).toEqual([]);
        expect(permissionPrerequisites("production:recipe:write")).toEqual(["production:recipe:read"]);
        expect(missingPrerequisites("production:recipe:write", ["production:recipe:write"])).toEqual(["production:recipe:read"]);
    });

    test("prodev:manage and prodev:finish need prodev:read; prodev:read needs nothing", () => {
        expect(permissionPrerequisites("prodev:read")).toEqual([]);
        expect(permissionPrerequisites("prodev:manage")).toEqual(["prodev:read"]);
        expect(permissionPrerequisites("prodev:finish")).toEqual(["prodev:read"]);
        expect(permissionDependents("prodev:read").sort()).toEqual(["prodev:finish", "prodev:manage"]);
    });

    test("dependents are the reverse of prerequisites", () => {
        expect(permissionDependents(PERMISSIONS.warehouse.read)).not.toContain(PERMISSIONS.purchase.localWrite);
        expect(permissionDependents(PERMISSIONS.warehouse.read)).toContain(PERMISSIONS.warehouse.delete);
        expect(permissionDependents(PERMISSIONS.purchase.localApprove)).toEqual([]);
    });
});

describe("warehouse:stock:read dependencies", () => {
    test("needs warehouse:read, and the existing warehouse entries do not change", () => {
        expect(permissionPrerequisites("warehouse:stock:read")).toEqual(["warehouse:read"]);
        expect(permissionDependents("warehouse:read")).toContain("warehouse:stock:read");
        expect(permissionPrerequisites("warehouse:read")).toEqual([]);
        expect(permissionPrerequisites("warehouse:update")).toEqual(["warehouse:read"]);
        expect(permissionDependents("warehouse:stock:read")).toEqual([]);
    });
});

// README BR14, AC23, AC24: a scoped Warehouse key meets the warehouse:read prerequisite.
describe("prerequisite resolver", () => {
    test("a static key meets its own prerequisite (AC24: warehouse:update alone does not)", () => {
        expect(isPrerequisiteMet("warehouse:read", ["warehouse:read"])).toBe(true);
        expect(isPrerequisiteMet("warehouse:read", [])).toBe(false);
        expect(isPrerequisiteMet("warehouse:read", ["warehouse:update"])).toBe(false);
    });

    test("a scoped Warehouse key meets the warehouse:read prerequisite (AC23)", () => {
        expect(isPrerequisiteMet("warehouse:read", ["warehouse:read:gfg-sby"])).toBe(true);
        expect(isPrerequisiteMet("warehouse:read", new Set(["warehouse:read:grm-prd", "x"]))).toBe(true);
    });

    test("an invalid scoped key meets nothing (AC21, AC22)", () => {
        expect(isPrerequisiteMet("warehouse:read", ["warehouse:read:*"])).toBe(false);
        expect(isPrerequisiteMet("warehouse:read", ["warehouse:read:"])).toBe(false);
    });

    test("a scoped key does not meet an unrelated prerequisite", () => {
        expect(isPrerequisiteMet("outlet:read", ["warehouse:read:gfg-sby"])).toBe(false);
        expect(isPrerequisiteMet("warehouse:update", ["warehouse:read:gfg-sby"])).toBe(false);
    });

    // README BR14 revised (2026-11-21), AC23, AC24: a Warehouse key never meets the prerequisite of a master key.
    test("a Warehouse key does not meet warehouse:read for the four master keys", () => {
        for (const key of ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"]) {
            expect(missingPrerequisites(key, ["warehouse:read:gfg-sby"])).toEqual(["warehouse:read"]);
            expect(missingPrerequisites(key, ["warehouse:read"])).toEqual([]);
        }
    });

    test("a Warehouse key still meets warehouse:read for warehouse:stock:read (AC23)", () => {
        expect(missingPrerequisites("warehouse:stock:read", ["warehouse:read:gfg-sby"])).toEqual([]);
    });

    test("a PO write key never lists warehouse:read, with or without a warehouse key (BR17)", () => {
        expect(missingPrerequisites("purchase:po:local:write", [])).not.toContain("warehouse:read");
        expect(missingPrerequisites("purchase:po:local:write", ["warehouse:read:gfg-sby"])).not.toContain("warehouse:read");
    });

    test("missingPrerequisites lists the unmet direct prerequisites of a key", () => {
        expect(missingPrerequisites("warehouse:update", [])).toEqual(["warehouse:read"]);
        expect(missingPrerequisites("warehouse:update", ["warehouse:read"])).toEqual([]);
        expect(missingPrerequisites("warehouse:stock:read", ["warehouse:read:gfg-sby"])).toEqual([]);
        expect(missingPrerequisites("warehouse:stock:read", ["warehouse:update"])).toEqual(["warehouse:read"]);
        expect(missingPrerequisites("warehouse:read", [])).toEqual([]);
    });

    test("a PO write key still needs its other prerequisites", () => {
        const missing = missingPrerequisites("purchase:po:local:write", []);
        expect(missing).toContain("purchase:po:local:read");
    });
});


// AC51: the dependencies of the DRP keys now live in the app catalog (depends_on), not in the static map.
describe("no satellite key in the static dependency map (AC51)", () => {
    test("the map names no sso: or drp: key as a key or as a prerequisite", () => {
        const names = Object.entries(PERMISSION_PREREQUISITES).flatMap(([key, needs]) => [key, ...needs]);
        expect(names.filter((key) => key.startsWith("sso:") || key.startsWith("drp:"))).toEqual([]);
    });
});

// BR26: write, approve, and tolerance need warehouse:opname:read, and every opname key needs warehouse:read.
describe("warehouse:opname:* dependencies", () => {
    test("read needs warehouse:read only", () => {
        expect(permissionPrerequisites("warehouse:opname:read")).toEqual(["warehouse:read"]);
    });

    test("write, approve, and tolerance need warehouse:read and warehouse:opname:read", () => {
        for (const key of ["warehouse:opname:write", "warehouse:opname:approve", "warehouse:opname:tolerance"] as const) {
            expect([...permissionPrerequisites(key)].sort()).toEqual(["warehouse:opname:read", "warehouse:read"]);
        }
    });

    test("dependents: warehouse:read and opname:read list the opname keys; the existing entries do not change", () => {
        expect(permissionDependents("warehouse:read")).toEqual(expect.arrayContaining(["warehouse:opname:read", "warehouse:opname:write"]));
        expect([...permissionDependents("warehouse:opname:read")].sort()).toEqual([
            "warehouse:opname:approve",
            "warehouse:opname:tolerance",
            "warehouse:opname:write",
        ]);
        expect(permissionPrerequisites("warehouse:update")).toEqual(["warehouse:read"]);
    });

    test("a scoped Warehouse key meets warehouse:read for the opname keys", () => {
        expect(isPrerequisiteMet("warehouse:read", ["warehouse:read:gfg-sby"])).toBe(true);
    });
});

// Warehouse transfer: the read key is the prerequisite of every other transfer key.
describe("warehouse transfer dependencies", () => {
    const others = [
        "warehouse:transfer:write",
        "warehouse:transfer:prepare",
        "warehouse:transfer:approve-send",
        "warehouse:transfer:send",
        "warehouse:transfer:receive",
        "warehouse:transfer:approve-receive",
        "warehouse:transfer:approve-loss",
    ] as const;

    test("every other transfer key needs warehouse:transfer:read and warehouse:read (BR32)", () => {
        for (const key of others) {
            expect([...permissionPrerequisites(key)].sort()).toEqual(["warehouse:read", "warehouse:transfer:read"]);
        }
    });

    test("the read key needs warehouse:read (BR32)", () => {
        expect(permissionPrerequisites("warehouse:transfer:read")).toEqual(["warehouse:read"]);
    });

    test("the dependents of the transfer read key are the seven other transfer keys", () => {
        expect(permissionDependents("warehouse:transfer:read").sort()).toEqual([...others].sort());
    });

    test("every transfer key is a dependent of warehouse:read", () => {
        const dependents = permissionDependents("warehouse:read");
        for (const key of [...others, "warehouse:transfer:read"]) expect(dependents).toContain(key);
    });

    test("one warehouse:read:<slug> key meets the prerequisite; a wildcard does not (BR32)", () => {
        expect(missingPrerequisites("warehouse:transfer:send", ["warehouse:transfer:read", "warehouse:read:gfg-sby"])).toEqual([]);
        expect(missingPrerequisites("warehouse:transfer:send", ["warehouse:transfer:read", "warehouse:read:*"])).toEqual(["warehouse:read"]);
        expect(missingPrerequisites("warehouse:transfer:read", [])).toEqual(["warehouse:read"]);
    });
});

// Item stock: each write, reject, and reverse-reject key needs the read key of its own type (A3, L339).
describe("warehouse item stock dependencies", () => {
    test("the two read keys need nothing", () => {
        expect(permissionPrerequisites("warehouse:item-stock:fg:read")).toEqual([]);
        expect(permissionPrerequisites("warehouse:item-stock:rm:read")).toEqual([]);
    });

    test("every FG write key needs the FG read key and no RM key", () => {
        for (const key of ["warehouse:item-stock:fg:write", "warehouse:item-stock:fg:reject", "warehouse:item-stock:fg:reverse-reject"] as const) {
            expect(permissionPrerequisites(key)).toEqual(["warehouse:item-stock:fg:read"]);
        }
    });

    test("the RM write key needs the RM read key and no FG key", () => {
        expect(permissionPrerequisites("warehouse:item-stock:rm:write")).toEqual(["warehouse:item-stock:rm:read"]);
    });

    test("the dependents of each read key are the keys of its own type", () => {
        expect(permissionDependents("warehouse:item-stock:fg:read").sort()).toEqual([
            "warehouse:item-stock:fg:approve-dispose", "warehouse:item-stock:fg:dispose", "warehouse:item-stock:fg:outlet-return",
            "warehouse:item-stock:fg:reject", "warehouse:item-stock:fg:return", "warehouse:item-stock:fg:reverse-reject",
            "warehouse:item-stock:fg:write",
        ]);
        // S4-2c T4 (BR47): the RM disposal keys depend on the RM read key.
        expect(permissionDependents("warehouse:item-stock:rm:read").sort()).toEqual([
            "warehouse:item-stock:rm:approve-dispose", "warehouse:item-stock:rm:dispose", "warehouse:item-stock:rm:write",
        ]);
    });

    test("a role with a write key and no read key of its type misses exactly that read key", () => {
        expect(missingPrerequisites("warehouse:item-stock:fg:write", ["warehouse:item-stock:rm:read"])).toEqual(["warehouse:item-stock:fg:read"]);
        expect(missingPrerequisites("warehouse:item-stock:rm:write", ["warehouse:item-stock:rm:read"])).toEqual([]);
    });
});
