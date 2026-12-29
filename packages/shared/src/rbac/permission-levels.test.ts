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
        expect(defaultPermissionLevel("warehouse:item-stock:fg:reverse-reject")).toBe("full");
    });

    test("production:recipe:read is view and production:recipe:write is manage (BR12)", () => {
        expect((PERMISSION_LEVELS as Record<string, string>)["production:recipe:read"]).toBe("view");
        expect((PERMISSION_LEVELS as Record<string, string>)["production:recipe:write"]).toBe("manage");
        expect(permissionLevel("production:recipe:read")).toBe("view");
        expect(permissionLevel("production:recipe:write")).toBe("manage");
        expect(defaultPermissionLevel("production:recipe:write")).toBe("manage");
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

    test("forecast:rm:purchase-estimate:read is view by the default rule and has an explicit entry (BR10)", () => {
        expect(defaultPermissionLevel("forecast:rm:purchase-estimate:read")).toBe("view");
        expect(permissionLevel("forecast:rm:purchase-estimate:read")).toBe("view");
        expect((PERMISSION_LEVELS as Record<string, string>)["forecast:rm:purchase-estimate:read"]).toBe("view");
    });

    test("a scoped Warehouse key has no registry level and falls to the default rule", () => {
        expect(Object.keys(PERMISSION_LEVELS)).not.toContain("warehouse:read:gfg-sby");
    });
});

// AC51: the levels of the DRP keys now live in the app catalog, not in the static tables.
describe("no satellite key in the static level tables (AC51)", () => {
    test("the level map and the override map name no sso: or drp: key", () => {
        const names = [...Object.keys(PERMISSION_LEVELS), ...Object.keys(PERMISSION_LEVEL_OVERRIDES)];
        expect(names.filter((key) => key.startsWith("sso:") || key.startsWith("drp:"))).toEqual([]);
    });
});

// BR26: the four stock opname keys.
describe("warehouse:opname:* levels", () => {
    test("read is view, write is manage, approve and tolerance are full", () => {
        expect(permissionLevel("warehouse:opname:read")).toBe("view");
        expect(permissionLevel("warehouse:opname:write")).toBe("manage");
        expect(permissionLevel("warehouse:opname:approve")).toBe("full");
        expect(permissionLevel("warehouse:opname:tolerance")).toBe("full");
    });

    test("each key has an entry in the static table", () => {
        for (const key of ["read", "write", "approve", "tolerance"]) {
            expect(Object.keys(PERMISSION_LEVELS)).toContain(`warehouse:opname:${key}`);
        }
    });
});

// Warehouse transfer: read is view; the daily staff entries are manage; every decision is full.
describe("warehouse transfer levels", () => {
    test("each key has the level of the transfer design", () => {
        expect(permissionLevel("warehouse:transfer:read")).toBe("view");
        expect(permissionLevel("warehouse:transfer:write")).toBe("manage");
        expect(permissionLevel("warehouse:transfer:prepare")).toBe("manage");
        expect(permissionLevel("warehouse:transfer:send")).toBe("manage");
        expect(permissionLevel("warehouse:transfer:receive")).toBe("manage");
        expect(permissionLevel("warehouse:transfer:approve-send")).toBe("full");
        expect(permissionLevel("warehouse:transfer:approve-receive")).toBe("full");
        expect(permissionLevel("warehouse:transfer:approve-loss")).toBe("full");
    });

    test("prepare and send differ from the default and each override has a reason", () => {
        for (const key of ["warehouse:transfer:prepare", "warehouse:transfer:send"] as const) {
            expect(defaultPermissionLevel(key)).toBe("full");
            expect(PERMISSION_LEVEL_OVERRIDES[key]?.level).toBe("manage");
            expect(PERMISSION_LEVEL_OVERRIDES[key]?.reason.trim().length).toBeGreaterThan(10);
        }
    });
});

// Item stock (docs/modules/warehouse/item-stock/README.md → A3): six keys, levels view, manage, full, full, view, manage.
describe("warehouse item stock key levels (A3)", () => {
    const expected = {
        "warehouse:item-stock:fg:read": "view",
        "warehouse:item-stock:fg:write": "manage",
        "warehouse:item-stock:fg:reject": "full",
        "warehouse:item-stock:fg:reverse-reject": "full",
        "warehouse:item-stock:rm:read": "view",
        "warehouse:item-stock:rm:write": "manage",
    } as const;

    test("each of the six keys has an explicit level that equals the default by the last segment", () => {
        for (const [key, level] of Object.entries(expected)) {
            expect(PERMISSION_LEVELS[key as keyof typeof PERMISSION_LEVELS]).toBe(level);
            expect(permissionLevel(key)).toBe(level);
            expect(defaultPermissionLevel(key)).toBe(level);
            expect(PERMISSION_LEVEL_OVERRIDES[key as keyof typeof PERMISSION_LEVEL_OVERRIDES]).toBeUndefined();
        }
    });

    test("each item stock key keeps the level of its removed inventory key (ADR 0031 Key map)", () => {
        const levels: Array<[string, "view" | "manage" | "full"]> = [
            ["warehouse:item-stock:fg:read", "view"],
            ["warehouse:item-stock:fg:write", "manage"],
            ["warehouse:item-stock:fg:reject", "full"],
            ["warehouse:item-stock:fg:reverse-reject", "full"],
            ["warehouse:item-stock:rm:read", "view"],
            ["warehouse:item-stock:rm:write", "manage"],
        ];
        for (const [key, level] of levels) expect(permissionLevel(key)).toBe(level);
    });
});
