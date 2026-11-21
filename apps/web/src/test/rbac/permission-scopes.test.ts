import { describe, expect, test } from "vitest";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";
import { getAllPermissions } from "@erp/shared/rbac/permissions";
import { classifyPermission, getPermissionScopes, searchPermissionScopes } from "@/features/rbac/permission/permission-scopes";
import { selectWithPrerequisites } from "@/features/rbac/role/permission-selection";

const permission = (key: string): ResponsePermissionItemDTO => ({ key, description: key, module: key.split(":")[0] ?? "unknown" });

describe("permission scope hierarchy", () => {
    test("identifies inventory forecast permissions as master parameters and preserves legacy assignments", () => {
        const items = ["inventory:fg-forecast:read", "inventory:fg-forecast:write", "inventory:rm-forecast:read", "inventory:rm-forecast:write"].map(permission);
        const scopes = getPermissionScopes(items);
        expect(scopes.map((scope) => scope.label)).toEqual(["Master FG — Parameter Forecast", "Master RM — Parameter Forecast"]);
        expect(scopes.flatMap((scope) => scope.items)).toEqual(items);
        expect(searchPermissionScopes(scopes, "parameter forecast")).toHaveLength(2);
    });
    test("uses longest namespace so stock and forecast do not fall into the base family", () => {
        expect(classifyPermission(permission("inventory:rm-stock:read")).id).toBe("inventory-rm-stock");
        expect(classifyPermission(permission("inventory:rm-forecast:read")).id).toBe("inventory-rm-forecast");
        expect(classifyPermission(permission("inventory:rm:read")).id).toBe("inventory-rm");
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

    test("classifies every catalog item once and keeps unknown keys visible", () => {
        const scopes = getPermissionScopes([
            permission("inventory:fg:read"),
            permission("inventory:fg-stock:read"),
            permission("system:position:manage"),
            permission("new:future:permission"),
        ]);
        expect(scopes.flatMap((scope) => scope.items).map((item) => item.key).sort()).toEqual([
            "inventory:fg-stock:read", "inventory:fg:read", "new:future:permission", "system:position:manage",
        ]);
        expect(scopes.find((scope) => scope.items.some((item) => item.key === "new:future:permission"))?.id).toBe("unknown");
    });

    test("places QC Incoming, Goods Issue, and handover keys in their own scopes", () => {
        expect(classifyPermission(permission("qc:incoming:receive")).id).toBe("qc-incoming");
        expect(classifyPermission(permission("qc:issue:settle")).id).toBe("qc-issue");
        expect(classifyPermission(permission("qc:handover:approve-rm")).id).toBe("qc-handover");
        expect(classifyPermission(permission("qc:handover:print")).breadcrumb).toEqual(["QC", "Penyerahan RM"]);
        const qcItems = getAllPermissions().filter((item) => item.key.startsWith("qc:"));
        expect(qcItems).toHaveLength(21);
        const scopes = getPermissionScopes(qcItems);
        expect(scopes.map((scope) => scope.id)).toEqual(["qc-incoming", "qc-issue", "qc-handover"]);
        expect(scopes.every((scope) => scope.module === "qc")).toBe(true);
    });

    test("places the DRP access key in the SSO scope, not in Lainnya", () => {
        const items = getAllPermissions().filter((item) => item.key.startsWith("sso:"));
        expect(items.map((item) => item.key)).toEqual(["sso:drp:access"]);
        const scopes = getPermissionScopes(items);
        expect(scopes).toHaveLength(1);
        expect(scopes[0]).toMatchObject({ id: "sso", module: "sso", label: "SSO — Aplikasi", breadcrumb: ["SSO", "Aplikasi"] });
    });

    test("places the eight DRP keys in the DRP scope, none in Lainnya (AC25, T21)", () => {
        const items = getAllPermissions().filter((item) => item.key.startsWith("drp:"));
        expect(items.map((item) => item.key).sort()).toEqual([
            "drp:activity-log:clean", "drp:activity-log:read", "drp:fg-grouping:read", "drp:finished-goods:read", "drp:integration:manage",
            "drp:integration:read", "drp:outlet:read", "drp:warehouse:read",
        ]);
        const scopes = getPermissionScopes(items);
        expect(scopes).toHaveLength(1);
        expect(scopes[0]).toMatchObject({
            id: "drp",
            module: "drp",
            label: "DRP",
            breadcrumb: ["Aplikasi satelit", "DRP"],
            description: "Hak akses di dalam DRP. ERP mengirim izin ini ke DRP saat login.",
        });
        expect(scopes[0]?.items).toHaveLength(8);
        expect(scopes.some((scope) => scope.id === "unknown" || scope.label === "Lainnya")).toBe(false);
        expect(classifyPermission(permission("drp:finished-goods:read")).id).toBe("drp");
        expect(classifyPermission(permission("drp:warehouse:read")).id).toBe("drp");
        expect(classifyPermission(permission("drp:outlet:read")).id).toBe("drp");
        expect(classifyPermission(permission("drp:fg-grouping:read")).id).toBe("drp");
        expect(classifyPermission(permission("sso:drp:access")).id).toBe("sso");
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

    test("covers the registered catalog without falling back to unknown", () => {
        const scopes = getPermissionScopes(getAllPermissions());
        expect(scopes.flatMap((scope) => scope.items)).toHaveLength(getAllPermissions().length);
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

describe("Warehouse access scope (plan N3)", () => {
    test("a Warehouse key lands in Akses per Gudang, not in Warehouse: the first match wins", () => {
        expect(classifyPermission(permission("warehouse:read:gfg-sby"))).toMatchObject({ id: "warehouse-access", label: "Warehouse — Akses per Gudang" });
        expect(classifyPermission(permission("warehouse:read")).id).toBe("warehouse");
        expect(classifyPermission(permission("warehouse:stock:read")).id).toBe("warehouse");
        expect(classifyPermission(permission("warehouse:update")).id).toBe("warehouse");
    });

    test("the panel follows the Warehouse panel and carries the note", () => {
        const scopes = getPermissionScopes([
            permission("warehouse:read:gfg-sby"),
            permission("outlet:read"),
            permission("warehouse:read"),
            permission("warehouse:stock:read"),
        ]);
        const ids = scopes.map((scope) => scope.id);
        expect(ids.indexOf("warehouse-access")).toBe(ids.indexOf("warehouse") + 1);
        expect(scopes.find((scope) => scope.id === "warehouse-access")?.description).toBe(
            "Lihat data gudang memberi akses ke semua gudang. Pilih gudang di sini hanya untuk Jabatan yang dibatasi.",
        );
    });

    test("with no active Warehouse the panel stays, empty", () => {
        const scopes = getPermissionScopes([permission("warehouse:read"), permission("outlet:read")]);
        const access = scopes.find((scope) => scope.id === "warehouse-access");
        expect(access?.items).toEqual([]);
        expect(scopes.map((scope) => scope.id).indexOf("warehouse-access")).toBe(scopes.map((scope) => scope.id).indexOf("warehouse") + 1);
    });

    test("a catalog without any warehouse key shows no Warehouse panel", () => {
        expect(getPermissionScopes([permission("outlet:read")]).some((scope) => scope.id === "warehouse-access")).toBe(false);
    });

    test("search finds a Warehouse by its name", () => {
        const items = [{ key: "warehouse:read:gfg-sby", description: "Lihat gudang Pusat SBY", module: "warehouse" }];
        expect(searchPermissionScopes(getPermissionScopes(items), "pusat sby")[0]?.items).toHaveLength(1);
    });
});

describe("system settings permission (BR16)", () => {
    test("has its own scope, apart from organization management and Forecast settings", () => {
        expect(classifyPermission(permission("system:settings:manage"))).toMatchObject({ id: "system-settings", label: "System — Pengaturan" });
        expect(classifyPermission(permission("system:role:manage")).id).toBe("system-management");
        expect(classifyPermission(permission("forecast:settings")).id).toBe("forecast-configuration");
    });
});
