import { describe, expect, test } from "bun:test";
import { getAllPermissionKeys, isValidPermissionKey, PERMISSIONS } from "./permissions.ts";
import { purchaseCapabilityPermissions } from "./purchase-capabilities.ts";
import { PERMISSION_PREREQUISITES, permissionDependents, permissionPrerequisites } from "./permission-dependencies.ts";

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
        expect(permissionPrerequisites(PERMISSIONS.inventory.fgStockReverseReject)).toContain(PERMISSIONS.inventory.fgStockRead);
        expect(permissionPrerequisites(PERMISSIONS.warehouse.read)).toEqual([]);
    });

    test("a scope without a view key adds no read prerequisite", () => {
        expect(permissionPrerequisites(PERMISSIONS.system.roleManage)).toEqual([]);
        expect(permissionPrerequisites(PERMISSIONS.inventory.issuanceChannelManage)).toEqual([]);
        expect(permissionPrerequisites("forecast:settings")).toEqual([]);
        expect(permissionPrerequisites("forecast:rm:anchor-groups")).toEqual([]);
        expect(permissionPrerequisites("forecast:rm:buffer")).toEqual([]);
    });

    test("each PO write key needs its draft bundle", () => {
        for (const category of ["FRAGRANCE", "IMPORT", "LOCAL"] as const) {
            const [, write, ...rest] = purchaseCapabilityPermissions(category, "draft");
            const needs = permissionPrerequisites(write!);
            for (const key of [purchaseCapabilityPermissions(category, "read")[0]!, ...rest]) expect(needs).toContain(key);
        }
    });

    test("prodev:manage and prodev:finish need prodev:read; prodev:read needs nothing", () => {
        expect(permissionPrerequisites("prodev:read")).toEqual([]);
        expect(permissionPrerequisites("prodev:manage")).toEqual(["prodev:read"]);
        expect(permissionPrerequisites("prodev:finish")).toEqual(["prodev:read"]);
        expect(permissionDependents("prodev:read").sort()).toEqual(["prodev:finish", "prodev:manage"]);
    });

    test("dependents are the reverse of prerequisites", () => {
        expect(permissionDependents(PERMISSIONS.warehouse.read)).toContain(PERMISSIONS.purchase.localWrite);
        expect(permissionDependents(PERMISSIONS.warehouse.read)).toContain(PERMISSIONS.warehouse.delete);
        expect(permissionDependents(PERMISSIONS.purchase.localApprove)).toEqual([]);
    });
});

describe("sso:drp:access dependencies", () => {
    test("needs no prerequisite and no key lists it as a prerequisite", () => {
        expect(permissionPrerequisites("sso:drp:access")).toEqual([]);
        expect(permissionDependents("sso:drp:access")).toEqual([]);
    });
});

describe("drp satellite key dependencies (AC36)", () => {
    test("clean needs activity-log read and manage needs integration read", () => {
        expect(permissionPrerequisites("drp:activity-log:read")).toEqual([]);
        expect(permissionPrerequisites("drp:integration:read")).toEqual([]);
        expect(permissionPrerequisites("drp:activity-log:clean")).toEqual(["drp:activity-log:read"]);
        expect(permissionPrerequisites("drp:integration:manage")).toEqual(["drp:integration:read"]);
        expect(permissionDependents("drp:activity-log:read")).toEqual(["drp:activity-log:clean"]);
        expect(permissionDependents("drp:integration:read")).toEqual(["drp:integration:manage"]);
    });
});

describe("drp finished goods read dependencies (T21)", () => {
    test("needs no prerequisite and no key lists it as a prerequisite", () => {
        expect(permissionPrerequisites("drp:finished-goods:read")).toEqual([]);
        expect(permissionDependents("drp:finished-goods:read")).toEqual([]);
    });
});

describe("drp warehouse read dependencies", () => {
    test("needs no prerequisite and no key lists it as a prerequisite", () => {
        expect(permissionPrerequisites("drp:warehouse:read")).toEqual([]);
        expect(permissionDependents("drp:warehouse:read")).toEqual([]);
    });
});

describe("drp outlet read dependencies", () => {
    test("needs no prerequisite and no key lists it as a prerequisite", () => {
        expect(permissionPrerequisites("drp:outlet:read")).toEqual([]);
        expect(permissionDependents("drp:outlet:read")).toEqual([]);
    });
});

describe("drp FG grouping read dependencies", () => {
    test("needs no prerequisite and no key lists it as a prerequisite", () => {
        expect(permissionPrerequisites("drp:fg-grouping:read")).toEqual([]);
        expect(permissionDependents("drp:fg-grouping:read")).toEqual([]);
    });
});
