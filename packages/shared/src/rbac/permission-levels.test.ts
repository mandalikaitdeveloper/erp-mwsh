import { describe, expect, test } from "bun:test";
import { getAllPermissionKeys } from "./permissions.ts";
import { PERMISSION_LEVELS, PERMISSION_LEVEL_OVERRIDES, defaultPermissionLevel, permissionLevel } from "./permission-levels.ts";

// #111 BR1: every registry key has exactly one access level, as data.
describe("permission levels", () => {
    test("every registry key appears exactly once, and no unknown key appears", () => {
        const registry = getAllPermissionKeys();
        expect(Object.keys(PERMISSION_LEVELS).sort()).toEqual([...registry].sort());
    });

    test("each level equals the default by the last segment unless an override with a reason says otherwise", () => {
        for (const [key, level] of Object.entries(PERMISSION_LEVELS)) {
            const override = PERMISSION_LEVEL_OVERRIDES[key as keyof typeof PERMISSION_LEVEL_OVERRIDES];
            expect(level).toBe(override?.level ?? defaultPermissionLevel(key));
        }
        for (const [key, override] of Object.entries(PERMISSION_LEVEL_OVERRIDES)) {
            expect(override.reason.trim().length).toBeGreaterThan(10);
            expect(override.level).not.toBe(defaultPermissionLevel(key));
        }
    });

    test("the default maps read keys to view, daily writes to manage, and the rest to full", () => {
        expect(defaultPermissionLevel("warehouse:read")).toBe("view");
        expect(defaultPermissionLevel("supplier:fragrance:read")).toBe("view");
        expect(defaultPermissionLevel("purchase:po:local:write")).toBe("manage");
        expect(defaultPermissionLevel("forecast:rm:workorder-write")).toBe("manage");
        expect(defaultPermissionLevel("master:exchange_rate:refresh")).toBe("manage");
        expect(defaultPermissionLevel("purchase:po:local:approve")).toBe("full");
        expect(defaultPermissionLevel("inventory:fg-stock:reverse-reject")).toBe("full");
        expect(permissionLevel("qc:handover:print")).toBe("view");
    });

    test("prodev:read is view, prodev:manage is manage by an override, prodev:finish is full", () => {
        expect(permissionLevel("prodev:read")).toBe("view");
        expect(permissionLevel("prodev:manage")).toBe("manage");
        expect(permissionLevel("prodev:finish")).toBe("full");
        expect(defaultPermissionLevel("prodev:manage")).toBe("full");
        expect(PERMISSION_LEVEL_OVERRIDES["prodev:manage"]?.level).toBe("manage");
    });
});

describe("warehouse:stock:read level", () => {
    test("is view by the default rule and has an explicit entry", () => {
        expect(defaultPermissionLevel("warehouse:stock:read")).toBe("view");
        expect(permissionLevel("warehouse:stock:read")).toBe("view");
        expect(PERMISSION_LEVELS["warehouse:stock:read"]).toBe("view");
    });

    test("a scoped Warehouse key has no registry level and falls to the default rule", () => {
        expect(Object.keys(PERMISSION_LEVELS)).not.toContain("warehouse:read:gfg-sby");
    });
});

describe("sso:drp:access level", () => {
    test("is view by an override with a reason, though the default by its last segment is full", () => {
        expect(defaultPermissionLevel("sso:drp:access")).toBe("full");
        expect(permissionLevel("sso:drp:access")).toBe("view");
        expect(PERMISSION_LEVEL_OVERRIDES["sso:drp:access"]?.level).toBe("view");
        expect(PERMISSION_LEVEL_OVERRIDES["sso:drp:access"]?.reason.trim().length).toBeGreaterThan(10);
    });
});

describe("drp satellite key levels (AC36)", () => {
    test("read keys are view and clean and manage keys are full, all by default rule", () => {
        expect(permissionLevel("drp:activity-log:read")).toBe("view");
        expect(permissionLevel("drp:integration:read")).toBe("view");
        expect(permissionLevel("drp:activity-log:clean")).toBe("full");
        expect(permissionLevel("drp:integration:manage")).toBe("full");
        expect(PERMISSION_LEVELS["drp:activity-log:read"]).toBe("view");
        expect(PERMISSION_LEVELS["drp:integration:manage"]).toBe("full");
    });
});

describe("drp finished goods read level (T21)", () => {
    test("is view by the default rule, with no override", () => {
        expect(permissionLevel("drp:finished-goods:read")).toBe("view");
        expect(defaultPermissionLevel("drp:finished-goods:read")).toBe("view");
        expect(PERMISSION_LEVELS["drp:finished-goods:read"]).toBe("view");
        expect(PERMISSION_LEVEL_OVERRIDES["drp:finished-goods:read"]).toBeUndefined();
    });
});

describe("drp warehouse read level", () => {
    test("is view by the default rule, with no override", () => {
        expect(permissionLevel("drp:warehouse:read")).toBe("view");
        expect(defaultPermissionLevel("drp:warehouse:read")).toBe("view");
        expect(PERMISSION_LEVELS["drp:warehouse:read"]).toBe("view");
        expect(PERMISSION_LEVEL_OVERRIDES["drp:warehouse:read"]).toBeUndefined();
    });
});

describe("drp outlet read level", () => {
    test("is view by the default rule, with no override", () => {
        expect(permissionLevel("drp:outlet:read")).toBe("view");
        expect(defaultPermissionLevel("drp:outlet:read")).toBe("view");
        expect(PERMISSION_LEVELS["drp:outlet:read"]).toBe("view");
        expect(PERMISSION_LEVEL_OVERRIDES["drp:outlet:read"]).toBeUndefined();
    });
});

describe("drp FG grouping read level", () => {
    test("is view by the default rule, with no override", () => {
        expect(permissionLevel("drp:fg-grouping:read")).toBe("view");
        expect(defaultPermissionLevel("drp:fg-grouping:read")).toBe("view");
        expect(PERMISSION_LEVELS["drp:fg-grouping:read"]).toBe("view");
        expect(PERMISSION_LEVEL_OVERRIDES["drp:fg-grouping:read"]).toBeUndefined();
    });
});
