import { describe, expect, test } from "vitest";
import { isRmIssuanceKey, permissionDiff, pinRmIssuanceKeys, replacePermissionSelection, togglePermissionScope } from "@/features/rbac/role/permission-selection";

describe("RM Issuance keys while the scope is hidden (BR4)", () => {
    test("isRmIssuanceKey matches only the inventory:rm-issuance: and item:rm-issuance: prefixes", () => {
        expect(isRmIssuanceKey("inventory:rm-issuance:write")).toBe(true);
        expect(isRmIssuanceKey("inventory:rm-issuance:lock")).toBe(true);
        expect(isRmIssuanceKey("item:rm-issuance:write")).toBe(true);
        expect(isRmIssuanceKey("item:rm-issuance:import")).toBe(true);
        expect(isRmIssuanceKey("item:fg-issuance:read")).toBe(false);
        expect(isRmIssuanceKey("item:rm:read")).toBe(false);
        expect(isRmIssuanceKey("item:rm-issuance")).toBe(false);
        expect(isRmIssuanceKey("inventory:fg-issuance:read")).toBe(false);
        expect(isRmIssuanceKey("inventory:rm:read")).toBe(false);
        expect(isRmIssuanceKey("inventory:rm-issuance")).toBe(false);
    });

    test("pinRmIssuanceKeys keeps the loaded RM Issuance keys and drops every other RM Issuance key", () => {
        const loaded = new Set(["a", "inventory:rm-issuance:read", "inventory:rm-issuance:write"]);
        const selected = new Set(["a", "b", "inventory:rm-issuance:read", "inventory:rm-issuance:lock"]);
        expect([...pinRmIssuanceKeys(selected, loaded)].sort()).toEqual(["a", "b", "inventory:rm-issuance:read", "inventory:rm-issuance:write"]);
    });

    test("pinRmIssuanceKeys keeps the loaded keys of both prefixes and drops the submitted keys of both (BR6)", () => {
        const loaded = new Set(["a", "inventory:rm-issuance:write", "item:rm-issuance:read"]);
        const selected = new Set(["b", "inventory:rm-issuance:lock", "item:rm-issuance:write"]);
        expect([...pinRmIssuanceKeys(selected, loaded)].sort()).toEqual(["b", "inventory:rm-issuance:write", "item:rm-issuance:read"]);
    });

    test("pinRmIssuanceKeys takes no non-RM key from the loaded set and does not change its inputs", () => {
        const loaded = new Set(["a", "inventory:rm-issuance:read"]);
        const selected = new Set(["b"]);
        expect([...pinRmIssuanceKeys(selected, loaded)].sort()).toEqual(["b", "inventory:rm-issuance:read"]);
        expect([...loaded].sort()).toEqual(["a", "inventory:rm-issuance:read"]);
        expect([...selected]).toEqual(["b"]);
    });
});

describe("permission selection", () => {
    test("toggles an all-selected scope off and an incomplete scope on", () => {
        expect([...togglePermissionScope(new Set(["a", "b"]), ["a", "b"])].sort()).toEqual([]);
        expect([...togglePermissionScope(new Set(["a"]), ["a", "b"])].sort()).toEqual(["a", "b"]);
    });

    test("computes sorted added and removed keys without touching unrelated scopes", () => {
        const diff = permissionDiff(new Set(["a", "outside"]), new Set(["b", "outside"]));
        expect(diff).toEqual({ added: ["b"], removed: ["a"] });
    });
});

describe("copy from another Role", () => {
    test("replaces the selection with the source keys and reports the diff against the saved set", () => {
        const initial = new Set(["a", "b"]);
        const result = replacePermissionSelection(initial, ["b", "c", "c"]);
        expect([...result.selected].sort()).toEqual(["b", "c"]);
        expect(result.diff).toEqual({ added: ["c"], removed: ["a"] });
        expect([...initial].sort()).toEqual(["a", "b"]);
    });

    test("an empty source clears the selection", () => {
        const result = replacePermissionSelection(new Set(["a"]), []);
        expect(result.selected.size).toBe(0);
        expect(result.diff).toEqual({ added: [], removed: ["a"] });
    });
});

// #111: access levels per scope and automatic prerequisites (docs/modules/rbac/README.md BR1-BR4).
import { applyScopeLevel, applyWarehouseAccess, applyWarehouseRole, canDelegatePermission, normalizeWarehouseAccess, clearWithDependents, scopeLevelOf, selectWithPrerequisites, withPrerequisites } from "@/features/rbac/role/permission-selection";
import { warehouseRoleOf } from "@erp/shared/rbac/warehouse-roles";

describe("access level per scope", () => {
    const warehouse = ["warehouse:read", "warehouse:create", "warehouse:update", "warehouse:delete"];

    test("Kelola selects view and manage keys and clears full keys (AC1)", () => {
        const next = applyScopeLevel(new Set(["warehouse:delete", "outside"]), warehouse, "manage");
        expect([...next].sort()).toEqual(["outside", "warehouse:create", "warehouse:read", "warehouse:update"]);
    });

    test("Penuh selects every key; Tidak ada clears the scope only (AC2)", () => {
        expect([...applyScopeLevel(new Set(), warehouse, "full")].sort()).toEqual([...warehouse].sort());
        expect([...applyScopeLevel(new Set([...warehouse, "outside"]), warehouse, "none")]).toEqual(["outside"]);
    });

    test("scopeLevelOf names the level, or custom when the selection matches none (AC3)", () => {
        expect(scopeLevelOf(new Set(), warehouse)).toBe("none");
        expect(scopeLevelOf(new Set(["warehouse:read"]), warehouse)).toBe("view");
        expect(scopeLevelOf(new Set(["warehouse:read", "warehouse:create", "warehouse:update"]), warehouse)).toBe("manage");
        expect(scopeLevelOf(new Set(warehouse), warehouse)).toBe("full");
        expect(scopeLevelOf(new Set(["warehouse:read", "warehouse:delete"]), warehouse)).toBe("custom");
    });
});

describe("automatic prerequisites", () => {
    test("selecting a PO write key adds its read key and the draft bundle and reports them (AC4)", () => {
        const result = selectWithPrerequisites(new Set(), "purchase:po:local:write");
        expect(result.selected.has("purchase:po:local:write")).toBe(true);
        expect(result.added.sort()).toEqual(["inventory:rm:read", "master:charge_category:read", "purchase:po:local:read", "supplier:read"]);
        expect(result.added).not.toContain("warehouse:read");
    });

    test("already selected prerequisites are not reported again", () => {
        const result = selectWithPrerequisites(new Set(["inventory:rm:read", "supplier:read"]), "purchase:po:local:write");
        expect(result.added).not.toContain("inventory:rm:read");
        expect(result.added).not.toContain("supplier:read");
    });

    test("clearing a needed key lists and clears its selected dependents, transitively", () => {
        const selected = new Set(["supplier:read", "supplier:delete", "purchase:po:local:read", "purchase:po:local:write", "outside"]);
        const result = clearWithDependents(selected, "supplier:read");
        expect(result.dependents.sort()).toEqual(["purchase:po:local:write", "supplier:delete"]);
        expect([...result.selected].sort()).toEqual(["outside", "purchase:po:local:read"]);
    });

    test("clearing warehouse:read leaves a PO write key selected: Purchasing needs no Warehouse key (rbac AC5 removed)", () => {
        const selected = new Set(["warehouse:read", "purchase:po:local:read", "purchase:po:local:write"]);
        const result = clearWithDependents(selected, "warehouse:read");
        expect(result.dependents).toEqual([]);
        expect([...result.selected].sort()).toEqual(["purchase:po:local:read", "purchase:po:local:write"]);
    });

    test("clearing a key nobody needs reports no dependents", () => {
        const result = clearWithDependents(new Set(["warehouse:delete", "warehouse:read"]), "warehouse:delete");
        expect(result.dependents).toEqual([]);
        expect([...result.selected]).toEqual(["warehouse:read"]);
    });
});

describe("Warehouse keys meet the warehouse:read prerequisite (BR14)", () => {
    const SCOPED = "warehouse:read:gfg-sby";

    test("selecting warehouse:stock:read with a Warehouse key adds no warehouse:read (AC23)", () => {
        const result = selectWithPrerequisites(new Set([SCOPED]), "warehouse:stock:read");
        expect(result.added).toEqual([]);
        expect([...result.selected].sort()).toEqual(["warehouse:stock:read", SCOPED].sort());
    });

    test("selecting a master key with only a Warehouse key adds warehouse:read (BR14 revised)", () => {
        for (const key of ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"]) {
            expect(selectWithPrerequisites(new Set([SCOPED]), key).added).toEqual(["warehouse:read"]);
        }
    });

    test("selecting warehouse:update with no warehouse read key adds warehouse:read (AC24)", () => {
        const result = selectWithPrerequisites(new Set(), "warehouse:update");
        expect(result.added).toEqual(["warehouse:read"]);
    });

    test("a PO write key still adds its other prerequisites but not warehouse:read", () => {
        const result = selectWithPrerequisites(new Set([SCOPED]), "purchase:po:local:write");
        expect(result.added).not.toContain("warehouse:read");
        expect(result.added).toContain("supplier:read");
    });

    test("a malformed scoped key does not meet the prerequisite", () => {
        expect(selectWithPrerequisites(new Set(["warehouse:read:*"]), "warehouse:update").added).toEqual(["warehouse:read"]);
        expect(selectWithPrerequisites(new Set(["warehouse:read:"]), "warehouse:update").added).toEqual(["warehouse:read"]);
    });

    test("a bulk change adds no warehouse:read for the stock key when a Warehouse key is held", () => {
        const result = withPrerequisites(new Set([SCOPED]), new Set([SCOPED, "warehouse:stock:read"]));
        expect(result.added).toEqual([]);
    });

    test("clearing the last Warehouse key lists the keys that need warehouse:read", () => {
        const result = clearWithDependents(new Set([SCOPED, "warehouse:stock:read", "outside"]), SCOPED);
        expect(result.dependents).toEqual(["warehouse:stock:read"]);
        expect([...result.selected]).toEqual(["outside"]);
    });

    test("clearing one of two Warehouse keys keeps the dependents", () => {
        const result = clearWithDependents(new Set([SCOPED, "warehouse:read:grm-prd", "warehouse:update"]), SCOPED);
        expect(result.dependents).toEqual([]);
        expect([...result.selected].sort()).toEqual(["warehouse:read:grm-prd", "warehouse:update"]);
    });

    test("clearing warehouse:read keeps the dependents while a Warehouse key remains", () => {
        const result = clearWithDependents(new Set(["warehouse:read", SCOPED, "warehouse:update"]), "warehouse:read");
        expect(result.dependents).toEqual([]);
        expect(result.selected.has("warehouse:update")).toBe(true);
    });
});

describe("delegation of Warehouse keys in the editor (BR15, AC25-AC28)", () => {
    const holder = (perms: string[], isSystem = false) => ({
        isSuperAdmin: isSystem,
        perms,
        has: (key: string) => isSystem || perms.includes(key),
    });

    test("a holder of warehouse:read may give any Warehouse key (AC25)", () => {
        expect(canDelegatePermission("warehouse:read:grm-prd", holder(["system:role:manage", "warehouse:read"]))).toBe(true);
    });
    test("a holder of only one Warehouse key may give that key but no other (AC26, AC27)", () => {
        const actor = holder(["system:role:manage", "warehouse:read:gfg-sby"]);
        expect(canDelegatePermission("warehouse:read:grm-prd", actor)).toBe(false);
        expect(canDelegatePermission("warehouse:read:gfg-sby", actor)).toBe(true);
    });
    test("a system position with no keys may give any valid Warehouse key (AC28)", () => {
        expect(canDelegatePermission("warehouse:read:grm-prd", holder([], true))).toBe(true);
    });
    test("an actor with neither may not", () => {
        expect(canDelegatePermission("warehouse:read:grm-prd", holder(["system:role:manage"]))).toBe(false);
    });
    test("a wildcard or empty Warehouse key is never delegable", () => {
        const system = holder([], true);
        expect(canDelegatePermission("warehouse:read:*", system)).toBe(false);
        expect(canDelegatePermission("warehouse:read:", system)).toBe(false);
    });
    test("a catalog key needs a system position or the same key (SSO BR29, AC52)", () => {
        expect(canDelegatePermission("ecommerce:order:refund", holder([], true))).toBe(true);
        expect(canDelegatePermission("ecommerce:order:refund", holder(["ecommerce:order:refund"]))).toBe(true);
        expect(canDelegatePermission("ecommerce:order:refund", holder(["warehouse:read"]))).toBe(false);
    });
    test("a static key stays delegable only when the actor holds it", () => {
        expect(canDelegatePermission("warehouse:update", holder(["warehouse:update"]))).toBe(true);
        expect(canDelegatePermission("warehouse:update", holder(["warehouse:read"]))).toBe(false);
        expect(canDelegatePermission("warehouse:update", holder([], true))).toBe(true);
    });
});

describe("bulk prerequisites (code review §B r1 F1)", () => {
    test("adds the prerequisites of every key a bulk change added, once each", () => {
        const before = new Set(["warehouse:read"]);
        const next = new Set(["warehouse:read", "purchase:po:local:read", "purchase:po:local:write"]);
        const result = withPrerequisites(before, next);
        expect(result.added.sort()).toEqual(["inventory:rm:read", "master:charge_category:read", "supplier:read"]);
        expect(result.selected.has("supplier:read")).toBe(true);
    });

    test("a bulk change that removes keys adds nothing", () => {
        const result = withPrerequisites(new Set(["warehouse:read", "warehouse:delete"]), new Set(["warehouse:read"]));
        expect(result.added).toEqual([]);
        expect([...result.selected]).toEqual(["warehouse:read"]);
    });
});

describe("warehouse transfer prerequisite", () => {
    const transferKey = "warehouse:transfer:write";

    test("selecting a transfer action does not add warehouse:read", () => {
        const result = selectWithPrerequisites(new Set(), transferKey);
        expect(result.selected).toEqual(new Set(["warehouse:transfer:read", transferKey]));
        expect(result.added).not.toContain("warehouse:read");
    });

    test("bulk and level selection do not add warehouse:read for transfer actions", () => {
        const bulk = withPrerequisites(new Set(), new Set([transferKey]));
        const level = withPrerequisites(new Set(), applyScopeLevel(new Set(), [transferKey], "manage"));
        expect(bulk.selected.has("warehouse:read")).toBe(false);
        expect(level.selected.has("warehouse:read")).toBe(false);
    });
});

describe("warehouse access (BR16-BR18, AC32, AC33, AC35, AC36)", () => {
    test("applies the keys of a Cakupan and Level pair and keeps every other key", () => {
        const before = new Set(["a", "drp:warehouse:read", "warehouse:read:gfg-sby", "warehouse:stock:read"]);
        const next = applyWarehouseAccess(before, { scope: "all", level: "master", slugs: [] });
        expect(next).toEqual(new Set([
            "a", "drp:warehouse:read", "warehouse:read", "warehouse:stock:read",
            "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore",
        ]));
    });

    test("specific scope writes one read key per Warehouse, and stock adds the stock key", () => {
        const next = applyWarehouseAccess(new Set(["warehouse:read"]), { scope: "specific", level: "stock", slugs: ["gfg-sby", "grm-prd"] });
        expect(next).toEqual(new Set(["warehouse:read:gfg-sby", "warehouse:read:grm-prd", "warehouse:stock:read"]));
    });

    test("specific scope with no Warehouse writes no warehouse key, not even the stock key", () => {
        const next = applyWarehouseAccess(new Set(["a", "warehouse:read", "warehouse:stock:read"]), { scope: "specific", level: "stock", slugs: [] });
        expect(next).toEqual(new Set(["a"]));
    });

    test("scope none removes every warehouse key", () => {
        const next = applyWarehouseAccess(new Set(["a", "warehouse:read", "warehouse:create", "warehouse:read:gfg-sby"]), { scope: "none", level: "view", slugs: [] });
        expect(next).toEqual(new Set(["a"]));
    });

    test("normalize drops the keys outside the nearest choice and lists them (AC35)", () => {
        const held = new Set(["a", "warehouse:read", "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"]);
        const result = normalizeWarehouseAccess(held);
        expect(result.selected).toEqual(new Set(["a", "warehouse:read"]));
        expect([...result.removed].sort()).toEqual(["warehouse:create", "warehouse:delete", "warehouse:restore", "warehouse:update"]);
    });

    test("normalize changes nothing for a set that matches a level (AC36)", () => {
        const held = new Set(["a", "warehouse:read"]);
        expect(normalizeWarehouseAccess(held)).toEqual({ selected: held, removed: [] });
    });
});

// sso-multi-app T14: level and prerequisites come from the item metadata, for static and catalog keys alike.
import { buildPermissionMeta, withoutNewRetired } from "@/features/rbac/role/permission-selection";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";

const app = { code: "ecommerce", name: "E-commerce" };
const catalogItems: ResponsePermissionItemDTO[] = [
    { key: "sso:ecommerce:access", description: "Masuk", module: "ecommerce", app, level: "view", depends_on: [] },
    { key: "ecommerce:order:read", description: "Lihat order", module: "ecommerce", app, level: "view", depends_on: [] },
    { key: "ecommerce:order:refund", description: "Refund order", module: "ecommerce", app, level: "full", depends_on: ["ecommerce:order:read"] },
    { key: "ecommerce:order:cancel", description: "Batal order", module: "ecommerce", app, level: "manage", depends_on: ["ecommerce:order:read"] },
    { key: "ecommerce:old:read", description: "Lama", module: "ecommerce", app, level: "view", depends_on: [], retired: true },
];
const meta = buildPermissionMeta(catalogItems);

describe("selection from the item metadata (AC52, AC45)", () => {
    test("ticking a catalog key adds its prerequisite from depends_on and reports it", () => {
        const result = selectWithPrerequisites(new Set(), "ecommerce:order:refund", meta);
        expect([...result.selected].sort()).toEqual(["ecommerce:order:read", "ecommerce:order:refund"]);
        expect(result.added).toEqual(["ecommerce:order:read"]);
    });

    test("unticking the read key lists the refund and cancel keys that need it", () => {
        const selected = new Set(["ecommerce:order:read", "ecommerce:order:refund", "ecommerce:order:cancel", "outside"]);
        const result = clearWithDependents(selected, "ecommerce:order:read", meta);
        expect([...result.dependents].sort()).toEqual(["ecommerce:order:cancel", "ecommerce:order:refund"]);
        expect([...result.selected]).toEqual(["outside"]);
    });

    test("the scope level uses the level of each item", () => {
        const keys = catalogItems.slice(1, 4).map((item) => item.key);
        expect([...applyScopeLevel(new Set(), keys, "manage", meta)].sort()).toEqual(["ecommerce:order:cancel", "ecommerce:order:read"]);
        expect(scopeLevelOf(new Set(["ecommerce:order:read", "ecommerce:order:cancel"]), keys, meta)).toBe("manage");
        expect(scopeLevelOf(new Set(["ecommerce:order:read", "ecommerce:order:refund"]), keys, meta)).toBe("custom");
    });

    test("a bulk change adds the prerequisites from depends_on", () => {
        const result = withPrerequisites(new Set(), new Set(["ecommerce:order:refund"]), meta);
        expect([...result.selected].sort()).toEqual(["ecommerce:order:read", "ecommerce:order:refund"]);
        expect(result.added).toEqual(["ecommerce:order:read"]);
    });

    test("a static key without level or depends_on in the item falls back to the static helpers", () => {
        const fallback = buildPermissionMeta([{ key: "warehouse:create", description: "Tambah", module: "warehouse" }, { key: "warehouse:read", description: "Lihat", module: "warehouse" }]);
        expect(fallback.level("warehouse:create")).toBe("manage");
        expect(fallback.prerequisites("warehouse:create")).toEqual(["warehouse:read"]);
        expect(selectWithPrerequisites(new Set(), "warehouse:create", fallback).added).toEqual(["warehouse:read"]);
    });

    test("a retired key can be unticked but never newly ticked (AC45)", () => {
        expect(meta.retired("ecommerce:old:read")).toBe(true);
        expect(meta.retired("ecommerce:order:read")).toBe(false);
        const before = new Set(["ecommerce:order:read"]);
        // A bulk "Pilih semua" over the scope would add the retired key: it is dropped again.
        const ticked = new Set([...before, "ecommerce:old:read", "ecommerce:order:cancel"]);
        expect([...withoutNewRetired(before, ticked, meta)].sort()).toEqual(["ecommerce:order:cancel", "ecommerce:order:read"]);
        // A held retired key stays selected until the admin unticks it.
        const held = new Set(["ecommerce:old:read"]);
        expect([...withoutNewRetired(held, new Set(["ecommerce:old:read", "ecommerce:order:read"]), meta)].sort()).toEqual(["ecommerce:order:read", "ecommerce:old:read"].sort());
        expect([...withoutNewRetired(held, new Set(), meta)]).toEqual([]);
    });
});

describe("Stock Opname RBAC selection and Gudang coexistence (BR26, N4, AC36)", () => {
    const OPNAME_KEYS = [
        "warehouse:opname:read",
        "warehouse:opname:write",
        "warehouse:opname:approve",
        "warehouse:opname:tolerance",
    ];

    test("selecting warehouse:opname:approve adds warehouse:opname:read only and never adds warehouse:read (BR26 revised, AC36)", () => {
        const withScoped = selectWithPrerequisites(new Set(["warehouse:read:gfg-sby"]), "warehouse:opname:approve");
        expect(withScoped.added).toEqual(["warehouse:opname:read"]);
        expect(withScoped.selected).toEqual(new Set(["warehouse:read:gfg-sby", "warehouse:opname:read", "warehouse:opname:approve"]));
        expect(withScoped.selected.has("warehouse:read")).toBe(false);

        const fromEmpty = selectWithPrerequisites(new Set(), "warehouse:opname:approve");
        expect(fromEmpty.added).toEqual(["warehouse:opname:read"]);
        expect(fromEmpty.selected.has("warehouse:read")).toBe(false);

        const bulk = withPrerequisites(new Set(), new Set(["warehouse:opname:approve"]));
        const level = withPrerequisites(new Set(), applyScopeLevel(new Set(), OPNAME_KEYS, "full"));
        expect(bulk.selected.has("warehouse:read")).toBe(false);
        expect(level.selected.has("warehouse:read")).toBe(false);
    });

    describe("Peran Gudang presets (BR13, BR14, AC15, AC16)", () => {
        const HEAD_ELEVEN = [
            "warehouse:transfer:read",
            "warehouse:transfer:write",
            "warehouse:transfer:prepare",
            "warehouse:transfer:send",
            "warehouse:transfer:receive",
            "warehouse:transfer:approve-send",
            "warehouse:transfer:approve-receive",
            "warehouse:transfer:approve-loss",
            "warehouse:opname:read",
            "warehouse:opname:write",
            "warehouse:opname:approve",
        ];

        test("picking Kepala Gudang adds the eleven keys and keeps the Cakupan key, with no tolerance key (AC15)", () => {
            const next = applyWarehouseRole(new Set(["warehouse:read:gfg-sby"]), "head");
            expect([...next].sort()).toEqual(["warehouse:read:gfg-sby", ...HEAD_ELEVEN].sort());
            expect(next.has("warehouse:opname:tolerance")).toBe(false);
        });

        test("clearing approve-loss from Kepala Gudang leaves Kustom (AC16)", () => {
            const next = applyWarehouseRole(new Set(), "head");
            next.delete("warehouse:transfer:approve-loss");
            expect(warehouseRoleOf(next)).toBe("custom");
        });

        test("only warehouse:transfer:read and warehouse:opname:read shows Lihat saja (AC16)", () => {
            const next = applyWarehouseRole(new Set(), "view");
            expect([...next].sort()).toEqual(["warehouse:opname:read", "warehouse:transfer:read"]);
            expect(warehouseRoleOf(next)).toBe("view");
        });

        test("Lihat saja replaces the write keys of Staf Gudang and keeps keys outside the preset (BR14)", () => {
            const staff = applyWarehouseRole(new Set(["a", "warehouse:read"]), "staff");
            const view = applyWarehouseRole(staff, "view");
            expect([...view].sort()).toEqual(["a", "warehouse:opname:read", "warehouse:read", "warehouse:transfer:read"].sort());
        });

        test("the tolerance key shows Kustom, never a preset (BR13, BR14)", () => {
            const next = applyWarehouseRole(new Set(), "head");
            next.add("warehouse:opname:tolerance");
            expect(warehouseRoleOf(next)).toBe("custom");
        });
    });

    test("saving the Gudang panel keeps held warehouse:opname:* keys intact (N4)", () => {
        const before = new Set(["warehouse:read:gfg-sby", "warehouse:opname:read", "warehouse:opname:write"]);
        const next = applyWarehouseAccess(before, { scope: "specific", level: "stock", slugs: ["gfg-sby"] });
        expect(next.has("warehouse:opname:read")).toBe(true);
        expect(next.has("warehouse:opname:write")).toBe(true);
        expect(next.has("warehouse:stock:read")).toBe(true);
    });

    test("clearing warehouse:read lists warehouse:opname:* keys as dependents when no scoped key remains (N4)", () => {
        const result = clearWithDependents(
            new Set(["warehouse:read", "warehouse:opname:read", "warehouse:opname:write"]),
            "warehouse:read",
        );
        expect(result.dependents.sort()).toEqual(["warehouse:opname:read", "warehouse:opname:write"]);
        expect(result.selected.size).toBe(0);
    });
});
