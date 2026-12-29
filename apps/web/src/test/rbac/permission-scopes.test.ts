import { describe, expect, test } from "vitest";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";
import { getAllPermissions } from "@erp/shared/rbac/permissions";
import { classifyPermission, getPermissionScopes, searchPermissionScopes } from "@/features/rbac/permission/permission-scopes";
import { selectWithPrerequisites } from "@/features/rbac/role/permission-selection";

const permission = (key: string): ResponsePermissionItemDTO => ({ key, description: key, module: key.split(":")[0] ?? "unknown" });
// API-shaped fixture of a satellite app item (GET /rbac/permissions, docs/modules/rbac/api.md).
const appItem = (code: string, name: string, key: string, extra: Partial<ResponsePermissionItemDTO>): ResponsePermissionItemDTO => ({
    key, description: key, module: code, app: { code, name }, ...extra,
});

describe("permission scope hierarchy", () => {
    test("groups warehouse transfer permissions in their own scope", () => {
        const scopes = getPermissionScopes(getAllPermissions().filter((item) => item.key.startsWith("warehouse:transfer:")));
        expect(scopes.map((scope) => scope.id)).toEqual(["warehouse-transfer"]);
        expect(scopes[0]?.items).toHaveLength(8);
    });

    test("keeps the issuance channel key in its own scope and the registry holds no other inventory key (S12b)", () => {
        expect(classifyPermission(permission("inventory:issuance-channel:manage")).id).toBe("inventory-issuance-channel");
        const inventoryKeys = getAllPermissions().map((entry) => entry.key).filter((key) => key.startsWith("inventory:"));
        expect(inventoryKeys).toEqual(["inventory:issuance-channel:manage"]);
    });

    test("no longer has a forecast recipe scope; the removed key falls to the generic forecast prefix (S12b)", () => {
        // The review asked for "unknown", but the `forecast:` prefix of forecast-operational still matches.
        expect(classifyPermission(permission("forecast:recipe:read")).id).toBe("forecast-operational");
    });

    test("keeps supplier fragrance and PO categories independent", () => {
        expect(classifyPermission(permission("supplier:fragrance:read")).id).toBe("supplier-fragrance");
        expect(classifyPermission(permission("supplier:read")).id).toBe("supplier-general");
        expect(classifyPermission(permission("purchase:po:import:read")).id).toBe("purchase-po-import");
    });

    test("keeps the per-category amend and publish keys in their PO category", () => {
        for (const category of ["fragrance", "import", "local"]) {
            expect(classifyPermission(permission(`purchase:po:${category}:amend`)).id).toBe(`purchase-po-${category}`);
            expect(classifyPermission(permission(`purchase:po:${category}:publish`)).id).toBe(`purchase-po-${category}`);
        }
        const keys = getAllPermissions().map((entry) => entry.key).filter((key) => /^purchase:po:[a-z]+:(amend|publish)$/.test(key));
        expect(keys).toHaveLength(6);
    });

    test("places forecast configuration exact keys in configuration", () => {
        expect(classifyPermission(permission("forecast:settings")).id).toBe("forecast-configuration");
        expect(classifyPermission(permission("forecast:read")).id).toBe("forecast-operational");
        expect(classifyPermission(permission("forecast:rm:anchor-groups")).id).toBe("forecast-rm-anchor-group");
        expect(classifyPermission(permission("forecast:rm:buffer")).id).toBe("forecast-rm-buffer");
    });

    test("places the two Recommendation approval keys in their own scope (api.md → Keys)", () => {
        const submit = classifyPermission(permission("forecast:rm:submit"));
        const approve = classifyPermission(permission("forecast:rm:approve"));
        expect(submit).toMatchObject({ id: "forecast-rm-recommendation-approval", module: "forecast", family: "rm", breadcrumb: ["Forecast", "Persetujuan Rekomendasi RM"] });
        expect(approve.id).toBe("forecast-rm-recommendation-approval");
        expect(classifyPermission(permission("forecast:rm:read")).id).toBe("forecast-operational");
    });

    test("places the Purchase Estimate read key in its own scope, not the catch-all (BR10)", () => {
        const estimate = classifyPermission(permission("forecast:rm:purchase-estimate:read"));
        expect(estimate).toMatchObject({ id: "forecast-rm-purchase-estimate", module: "forecast", family: "rm", label: "Forecast — Estimasi Pembelian", breadcrumb: ["Forecast", "Estimasi Pembelian"] });
        expect(estimate.id).not.toBe("forecast-operational");
    });

    test("classifies the ten item issuance keys into the FG and RM issuance scopes (BR14)", () => {
        const actions = ["read", "write", "lock", "export", "import"];
        for (const action of actions) {
            expect(classifyPermission(permission(`item:fg-issuance:${action}`)).id).toBe("item-fg-issuance");
            expect(classifyPermission(permission(`item:rm-issuance:${action}`)).id).toBe("item-rm-issuance");
        }
        const keys = getAllPermissions().map((entry) => entry.key).filter((key) => /^item:(fg|rm)-issuance:/.test(key));
        expect(keys).toHaveLength(10);
        expect(classifyPermission(permission("item:fg-issuance:read")).breadcrumb).toEqual(["Item", "FG", "Issuance"]);
        expect(classifyPermission(permission("item:rm-issuance:read")).breadcrumb).toEqual(["Item", "RM", "Issuance"]);
        // The longer namespace wins: an item issuance key never falls into the item master scope.
        expect(classifyPermission(permission("item:fg:read")).id).toBe("item-fg");
    });

    test("classifies every catalog item once and keeps unknown keys visible", () => {
        const scopes = getPermissionScopes([
            permission("item:fg:read"),
            permission("inventory:issuance-channel:manage"),
            permission("system:position:manage"),
            permission("new:future:permission"),
        ]);
        expect(scopes.flatMap((scope) => scope.items).map((item) => item.key).sort()).toEqual([
            "inventory:issuance-channel:manage", "item:fg:read", "new:future:permission", "system:position:manage",
        ]);
        expect(scopes.find((scope) => scope.items.some((item) => item.key === "new:future:permission"))?.id).toBe("unknown");
    });

    test("places each QC permission in its feature scope", () => {
        expect(classifyPermission(permission("qc:incoming:receive")).id).toBe("qc-incoming");
        expect(classifyPermission(permission("qc:issue:settle")).id).toBe("qc-issue");
        // AC5 (remove-qc-handover): the handover scope is gone.
        expect(classifyPermission(permission("qc:incoming:read")).id).toBe("qc-incoming");
        const qcItems = getAllPermissions().filter((item) => item.key.startsWith("qc:"));
        // T16 of docs/plans/2026-12-09-qc-sampling-standard-simplify.md (BR15): the three standard keys and the choose key.
        for (const key of ["qc:sampling-standard:read", "qc:sampling-standard:write", "qc:sampling-standard:publish"]) {
            expect(classifyPermission(permission(key))).toMatchObject({
                id: "qc-sampling-standard",
                label: "QC — Standar Sampling",
                breadcrumb: ["QC", "Standar Sampling"],
            });
        }
        expect(classifyPermission(permission("qc:incoming:sampling-choose"))).toMatchObject({
            id: "qc-incoming",
            label: "QC — Incoming",
            breadcrumb: ["QC", "Incoming"],
        });
        expect(qcItems.map((item) => item.key)).toEqual(expect.arrayContaining([
            "qc:sampling-standard:read", "qc:sampling-standard:write", "qc:sampling-standard:publish", "qc:incoming:sampling-choose",
        ]));
        expect(qcItems.map((item) => item.key)).not.toContain("qc:sampling-standard:manage");
        // S4-2b: the three Penyerahan keys have their own scope (T27).
        // Back-merge: the warehouse receive key joins the three (BR1, T4).
        for (const key of ["qc:penyerahan:read", "qc:penyerahan:submit", "qc:penyerahan:receive", "qc:penyerahan:reverse"]) {
            expect(classifyPermission(permission(key))).toMatchObject({
                id: "qc-penyerahan",
                label: "QC — Penyerahan",
                breadcrumb: ["QC", "Penyerahan"],
            });
            expect(qcItems.map((item) => item.key)).toContain(key);
        }
        // The Goods Issue keys sit in the Goods Issue scope by their prefix. The S4-2c release key is removed (T22).
        expect(classifyPermission(permission("qc:issue:reverse"))).toMatchObject({ id: "qc-issue", label: "QC — Goods Issue", breadcrumb: ["QC", "Goods Issue"] });
        expect(qcItems.map((item) => item.key)).toContain("qc:issue:reverse");
        // The release decision key of the final decision (BR36) sits in the Incoming scope by its prefix.
        expect(classifyPermission(permission("qc:incoming:release")).id).toBe("qc-incoming");
        expect(qcItems.map((item) => item.key)).toContain("qc:incoming:release");
        // qc/category-scope BR1: the three category keys join the 21 keys above.
        expect(qcItems).toHaveLength(24);
        const scopes = getPermissionScopes(qcItems);
        expect(scopes.map((scope) => scope.id).sort()).toEqual(["qc-category", "qc-incoming", "qc-issue", "qc-penyerahan", "qc-sampling-standard"]);
        expect(scopes.every((scope) => scope.module === "qc")).toBe(true);
    });

    test("AC1: the role editor lists group \"QC — Kategori PO\" with the three category keys", () => {
        const keys = ["qc:category:fragrance:read", "qc:category:import:read", "qc:category:local:read"];
        for (const key of keys) {
            expect(classifyPermission(permission(key))).toMatchObject({ id: "qc-category", label: "QC — Kategori PO", breadcrumb: ["QC", "Kategori PO"] });
        }
        const scope = getPermissionScopes(getAllPermissions()).find((candidate) => candidate.id === "qc-category");
        expect(scope?.label).toBe("QC — Kategori PO");
        expect(scope?.items.map((item) => item.key).sort()).toEqual(keys);
    });

    test("two app items make two scopes named by the client, the access key first (AC49, AC25)", () => {
        const items: ResponsePermissionItemDTO[] = [
            appItem("ecommerce", "E-commerce", "ecommerce:order:refund", { group: "Order", level: "full", depends_on: ["ecommerce:order:read"] }),
            appItem("ecommerce", "E-commerce", "ecommerce:order:read", { group: "Order", level: "view" }),
            appItem("ecommerce", "E-commerce", "ecommerce:stock:read", { group: "Stok", level: "view" }),
            appItem("ecommerce", "E-commerce", "sso:ecommerce:access", { level: "view", description: "Akses aplikasi" }),
            appItem("drp", "DRP", "sso:drp:access", { level: "view" }),
            appItem("drp", "DRP", "drp:outlet:read", { group: "Outlet", level: "view" }),
        ];
        const scopes = getPermissionScopes(items);

        expect(scopes.map((scope) => scope.label)).toEqual(["E-commerce", "DRP"]);
        expect(scopes[0]).toMatchObject({
            breadcrumb: ["Aplikasi satelit", "E-commerce"],
            description: "Izin masuk dan hak akses di dalam E-commerce. ERP mengirim izin ini ke aplikasi saat login.",
        });
        expect(scopes[0]?.items.map((item) => item.key)).toEqual([
            "sso:ecommerce:access", "ecommerce:order:refund", "ecommerce:order:read", "ecommerce:stock:read",
        ]);
        expect(scopes[0]?.items[0]?.description).toBe("Masuk ke E-commerce");
        expect(scopes[1]?.items.map((item) => item.key)).toEqual(["sso:drp:access", "drp:outlet:read"]);
        expect(scopes.some((scope) => scope.id === "unknown" || scope.label === "Lainnya")).toBe(false);
    });

    test("no static scope claims sso: or drp: keys any more; an item without app lands in Lainnya", () => {
        expect(classifyPermission(permission("sso:drp:access")).id).toBe("unknown");
        expect(classifyPermission(permission("drp:warehouse:read")).id).toBe("unknown");
        expect(classifyPermission(appItem("drp", "DRP", "drp:warehouse:read", {})).id).toBe("app-drp");
    });

    test("search finds an app scope by its client name and by a catalog key", () => {
        const scopes = getPermissionScopes([
            appItem("ecommerce", "E-commerce", "sso:ecommerce:access", {}),
            appItem("ecommerce", "E-commerce", "ecommerce:order:read", { description: "Lihat order" }),
            permission("supplier:read"),
        ]);
        expect(searchPermissionScopes(scopes, "e-commerce").map((scope) => scope.label)).toEqual(["E-commerce"]);
        expect(searchPermissionScopes(scopes, "lihat order")[0]?.items.map((item) => item.key)).toEqual(["ecommerce:order:read"]);
    });

    test("places the three Prodev keys in the Prodev scope, none in Lainnya (AC20)", () => {
        const items = getAllPermissions().filter((item) => item.key.startsWith("prodev:"));
        expect(items.map((item) => item.key).sort()).toEqual(["prodev:finish", "prodev:manage", "prodev:read"]);
        const scopes = getPermissionScopes(items);
        expect(scopes).toHaveLength(1);
        expect(scopes[0]).toMatchObject({ id: "prodev", module: "prodev", label: "Prodev", breadcrumb: ["Prodev"] });
        expect(scopes[0]?.items).toHaveLength(3);
        expect(scopes.some((scope) => scope.id === "unknown" || scope.label === "Lainnya")).toBe(false);
    });

    test("selecting prodev:manage selects prodev:read (AC20)", () => {
        expect(selectWithPrerequisites(new Set(), "prodev:manage")).toEqual({
            selected: new Set(["prodev:manage", "prodev:read"]),
            added: ["prodev:read"],
        });
    });

    test("groups the two tracking keys in their own Purchase scope, apart from the PO categories (AC8)", () => {
        const items = getAllPermissions().filter((item) => item.key.startsWith("purchase:tracking:"));
        expect(items.map((item) => item.key).sort()).toEqual(["purchase:tracking:read", "purchase:tracking:write"]);
        const scopes = getPermissionScopes(items);
        expect(scopes).toHaveLength(1);
        expect(scopes[0]).toMatchObject({
            id: "purchase-tracking",
            module: "purchase",
            label: "Purchase Order — PO Tracking",
            breadcrumb: ["Purchase", "PO Tracking"],
        });
        expect(scopes[0]?.items).toHaveLength(2);
        expect(classifyPermission(permission("purchase:po:local:read")).id).toBe("purchase-po-local");
    });

    test("groups the payment read key in its own Purchase scope, apart from PO tracking and the PO categories (BR17)", () => {
        const items = getAllPermissions().filter((item) => item.key.startsWith("purchase:payment:"));
        expect(items.map((item) => item.key)).toEqual(["purchase:payment:read"]);
        expect(classifyPermission(permission("purchase:payment:read"))).toMatchObject({
            id: "purchase-payment",
            module: "purchase",
            breadcrumb: ["Purchase", "Purchase Payment"],
        });
    });

    test("groups the two production recipe keys in their own Produksi scope, not in unknown (BR12)", () => {
        const items = getAllPermissions().filter((item) => item.key.startsWith("production:recipe:"));
        expect(items.map((item) => item.key).sort()).toEqual(["production:recipe:read", "production:recipe:write"]);
        const scopes = getPermissionScopes(items);
        expect(scopes).toHaveLength(1);
        expect(scopes[0]).toMatchObject({
            id: "production-recipe",
            module: "production",
            label: "Produksi — Resep (BOM)",
            breadcrumb: ["Produksi", "Resep (BOM)"],
        });
        expect(scopes[0]?.items).toHaveLength(2);
        expect(scopes.some((scope) => scope.id === "unknown")).toBe(false);
    });

    test("covers the static registry without falling back to unknown", () => {
        // sso: and drp: keys come from data with an app (BR19, BR30); until T9 removes them from the registry, leave them out here.
        const registry = getAllPermissions().filter((item) => !item.key.startsWith("sso:") && !item.key.startsWith("drp:"));
        const scopes = getPermissionScopes(registry);
        expect(scopes.flatMap((scope) => scope.items)).toHaveLength(registry.length);
        expect(scopes.some((scope) => scope.id === "unknown")).toBe(false);
    });

    test("search retains exact breadcrumbs for matching results", () => {
        const results = searchPermissionScopes(getPermissionScopes([
            permission("purchase:po:local:read"),
            permission("supplier:read"),
        ]), "local");
        expect(results[0]?.breadcrumb).toEqual(["Purchase", "Purchase Order", "Local"]);
        expect(results[0]?.items.map((item) => item.key)).toEqual(["purchase:po:local:read"]);
    });
});

describe("Gudang scope (revision 2026-11-21, N12)", () => {
    test("one scope holds every warehouse key and every warehouse:read:<slug> item, and no drp key", () => {
        const items = [
            ...getAllPermissions().filter((entry) => entry.key.startsWith("warehouse:") || entry.key.startsWith("drp:")),
            permission("warehouse:read:gfg-sby"),
            permission("warehouse:read:grm-prd"),
            // sso-multi-app T9: a DRP key comes from the app catalog and carries its app.
            { ...permission("drp:warehouse:read"), app: { code: "drp", name: "DRP" } },
        ];
        const scopes = getPermissionScopes(items);
        const gudang = scopes.filter((scope) => scope.kind === "warehouse");
        expect(gudang).toHaveLength(1);
        expect(gudang[0]).toMatchObject({ id: "warehouse", label: "Gudang", module: "warehouse" });
        const keys = gudang[0]?.items.map((item) => item.key) ?? [];
        expect(keys).toEqual(expect.arrayContaining(["warehouse:read", "warehouse:stock:read", "warehouse:update", "warehouse:read:gfg-sby", "warehouse:read:grm-prd"]));
        expect(keys.every((key) => key.startsWith("warehouse:"))).toBe(true);
        expect(keys.some((key) => key.startsWith("drp:"))).toBe(false);
        expect(scopes.map((scope) => scope.id)).not.toContain("warehouse-access");
        expect(classifyPermission({ ...permission("drp:warehouse:read"), app: { code: "drp", name: "DRP" } }).id).toBe("app-drp");
    });

    test("the panel needs no active Warehouse to exist", () => {
        const scopes = getPermissionScopes([permission("warehouse:read"), permission("outlet:read")]);
        expect(scopes.find((scope) => scope.kind === "warehouse")?.items.map((item) => item.key)).toEqual(["warehouse:read"]);
    });

    test("a catalog without any warehouse key shows no Gudang scope", () => {
        expect(getPermissionScopes([permission("outlet:read")]).some((scope) => scope.kind === "warehouse")).toBe(false);
    });

    test("search finds the scope by a Warehouse name and by its label", () => {
        const items = [permission("warehouse:read"), { key: "warehouse:read:gfg-sby", description: "Lihat gudang Pusat SBY", module: "warehouse" }];
        expect(searchPermissionScopes(getPermissionScopes(items), "pusat sby")[0]?.items).toHaveLength(1);
        expect(searchPermissionScopes(getPermissionScopes(items), "gudang")).toHaveLength(1);
    });
});

describe("system settings permission (BR16)", () => {
    test("has its own scope, apart from organization management and Forecast settings", () => {
        expect(classifyPermission(permission("system:settings:manage"))).toMatchObject({ id: "system-settings", label: "System — Pengaturan" });
        expect(classifyPermission(permission("system:role:manage")).id).toBe("system-management");
        expect(classifyPermission(permission("forecast:settings")).id).toBe("forecast-configuration");
    });
});

describe("Stock Opname scope before Gudang (BR26, N4, AC36)", () => {
    test("places the four warehouse:opname:* keys in their own generic Stock Opname scope, separate from Gudang", () => {
        const items = [
            ...getAllPermissions().filter((entry) => entry.key.startsWith("warehouse:")),
            permission("warehouse:read:gfg-sby"),
        ];
        const scopes = getPermissionScopes(items);
        const opnameScope = scopes.find((scope) => scope.label === "Stock Opname");
        const gudangScope = scopes.find((scope) => scope.kind === "warehouse");

        expect(opnameScope).toBeDefined();
        expect(opnameScope?.kind).toBeUndefined();
        expect(opnameScope?.items.map((item) => item.key).sort()).toEqual([
            "warehouse:opname:approve",
            "warehouse:opname:read",
            "warehouse:opname:tolerance",
            "warehouse:opname:write",
        ]);
        expect(gudangScope?.items.some((item) => item.key.startsWith("warehouse:opname:"))).toBe(false);
    });
});

describe("Outlet — Stok Item scope before the Outlet catch-all (S7f, BR85)", () => {
    const OUTLET_ITEM_STOCK_KEYS = [
        "outlet:item-stock:read",
        "outlet:item-stock:write",
        "outlet:item-stock:return",
        "outlet:item-stock:transfer",
        "outlet:item-stock:sales-import",
    ];

    test("one scope 'Outlet — Stok Item' holds the five outlet item stock keys and no other key", () => {
        const scopes = getPermissionScopes(getAllPermissions().filter((item) => item.key.startsWith("outlet:item-stock:")));
        expect(scopes.map((scope) => scope.id)).toEqual(["outlet-item-stock"]);
        expect(scopes[0]).toMatchObject({ label: "Outlet — Stok Item", module: "outlet" });
        expect(scopes[0]?.items.map((item) => item.key).sort()).toEqual([...OUTLET_ITEM_STOCK_KEYS].sort());
    });

    test.each(OUTLET_ITEM_STOCK_KEYS)("classifies %s in the outlet item stock scope, not in unknown or the Outlet catch-all", (key) => {
        expect(classifyPermission(permission(key)).id).toBe("outlet-item-stock");
    });

    test("the Outlet catch-all keeps every other outlet key and no item stock key", () => {
        const outlet = getPermissionScopes(getAllPermissions().filter((item) => item.key.startsWith("outlet:"))).find((scope) => scope.id === "outlet");
        const keys = outlet?.items.map((item) => item.key) ?? [];
        expect(keys).toContain("outlet:read");
        expect(keys.some((key) => key.startsWith("outlet:item-stock:"))).toBe(false);
        expect(classifyPermission(permission("outlet:read")).id).toBe("outlet");
    });
});

describe("Gudang — Stok Item scope before the Gudang catch-all (N4, BR33)", () => {
    const ITEM_STOCK_KEYS = [
        "warehouse:item-stock:fg:read",
        "warehouse:item-stock:fg:write",
        "warehouse:item-stock:fg:reject",
        "warehouse:item-stock:fg:reverse-reject",
        "warehouse:item-stock:fg:return",
        "warehouse:item-stock:fg:outlet-return",
        "warehouse:item-stock:fg:dispose",
        "warehouse:item-stock:fg:approve-dispose",
        "warehouse:item-stock:rm:read",
        "warehouse:item-stock:rm:write",
        // S4-2c: RM disposal at the QC Warehouse (BR47).
        "warehouse:item-stock:rm:dispose",
        "warehouse:item-stock:rm:approve-dispose",
    ];

    test("one scope 'Gudang — Stok Item' holds the twelve item stock keys and no other key", () => {
        const scopes = getPermissionScopes(getAllPermissions().filter((item) => item.key.startsWith("warehouse:item-stock:")));
        expect(scopes.map((scope) => scope.id)).toEqual(["warehouse-item-stock"]);
        expect(scopes[0]).toMatchObject({ label: "Gudang — Stok Item", module: "warehouse" });
        expect(scopes[0]?.items.map((item) => item.key).sort()).toEqual([...ITEM_STOCK_KEYS].sort());
    });

    test.each(ITEM_STOCK_KEYS)("classifies %s in the item stock scope, not in unknown or the Gudang catch-all", (key) => {
        const scope = classifyPermission(permission(key));
        expect(scope.id).toBe("warehouse-item-stock");
        expect(scope.kind).toBeUndefined();
    });

    test("the Gudang catch-all keeps every other warehouse key and no item stock key", () => {
        const items = getAllPermissions().filter((item) => item.key.startsWith("warehouse:"));
        const gudang = getPermissionScopes(items).find((scope) => scope.kind === "warehouse");
        const keys = gudang?.items.map((item) => item.key) ?? [];
        expect(keys).toEqual(expect.arrayContaining(["warehouse:read", "warehouse:stock:read", "warehouse:update"]));
        expect(keys.some((key) => key.startsWith("warehouse:item-stock:"))).toBe(false);
    });
});
