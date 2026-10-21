import { describe, expect, it } from "vitest";
import {
    SIDEBAR_GROUPS,
    SYSTEM_ADMIN_PERMS,
    filterSidebarGroups,
    type SidebarGroupConfig,
    type SidebarItemConfig,
    type PermPredicate,
} from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";

/**
 * Build the same predicate `sidebar-nav.tsx` feeds `filterSidebarGroups`:
 * a super-admin passes everything; otherwise the user must hold at least one
 * of the required keys (`hasAny` semantics). `perm` may be a single key or array.
 */
function canFrom(perms: string[], isSuperAdmin = false): PermPredicate {
    const set = new Set(perms);
    return (perm) => {
        if (isSuperAdmin) return true;
        const keys = Array.isArray(perm) ? perm : [perm];
        return keys.some((k) => set.has(k));
    };
}

/** Collect every leaf/branch title present in the filtered tree. */
function titlesOf(groups: SidebarGroupConfig[]): Set<string> {
    const titles = new Set<string>();
    const walk = (items: SidebarItemConfig[]) => {
        for (const item of items) {
            if (item.title) titles.add(item.title);
            if (item.items) walk(item.items);
        }
    };
    groups.forEach((g) => walk(g.items));
    return titles;
}

function itemsOf(groups: SidebarGroupConfig[], title: string): SidebarItemConfig[] {
    const matches: SidebarItemConfig[] = [];
    const walk = (items: SidebarItemConfig[]) => {
        for (const item of items) {
            if (item.title === title) matches.push(item);
            if (item.items) walk(item.items);
        }
    };
    groups.forEach((group) => walk(group.items));
    return matches;
}

const GATED = [
    "Inventory",
    "Gudang",
    "Toko / Outlet",
    "Suppliers",
    "Pengaturan Forecast",
    "Struktur Organisasi",
    "Manajemen User",
    "Log Aktivitas",
] as const;
const UNGATED = ["Dashboard", "Kurs Valuta", "Akun Saya"] as const;

it("Sales and BARDAT view navigation is independent from upload grants", () => {
    const reader = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.salesRead])));
    expect(reader.has("Sales Outlet")).toBe(true);
    expect(reader.has("Toko / Outlet")).toBe(true);
    expect(reader.has("Upload Sales")).toBe(false);
    expect(reader.has("Barang Datang (BARDAT)")).toBe(false);
    const uploader = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.bardatUpload])));
    expect(uploader.has("Upload BARDAT")).toBe(true);
    expect(uploader.has("Barang Datang (BARDAT)")).toBe(false);
});

describe("sidebar permission filtering", () => {
    it("places Inventory immediately before PPIC without duplicating operation links", () => {
        const labels = SIDEBAR_GROUPS.map((group) => group.label);
        expect(labels).not.toContain("Modules");
        expect(labels.indexOf("Inventory")).toBe(labels.indexOf("PPIC") - 1);
        const inventory = SIDEBAR_GROUPS.find((group) => group.label === "Inventory");
        expect(inventory?.items.map((item) => item.title)).toEqual(["Inventory"]);
        const operationTitles = ["Stok FG", "Summary Stok FG", "Import Stok FG", "Stok RM", "Summary Stok RM", "Import Stok RM", "Satuan UOM", "Finished Good", "Raw Material", "Channel"];
        for (const title of operationTitles) {
            const links = itemsOf(SIDEBAR_GROUPS, title);
            expect(links).toHaveLength(1);
            expect(itemsOf(inventory ? [inventory] : [], title)).toEqual(links);
        }
        const ppic = SIDEBAR_GROUPS.find((group) => group.label === "PPIC");
        expect(itemsOf(ppic ? [ppic] : [], "Forecast").filter(item => item.url === "/forecast")).toHaveLength(1);
        expect(ppic?.items.map((item) => item.title)).toEqual(["Forecast", "Forecast RM"]);
        for (const title of ["Forecast Others", "Resep (BOM)", "Master RM", "FFO", "FP Import", "FP Local", "Kertas Tester"]) {
            expect(itemsOf(ppic ? [ppic] : [], title)).toHaveLength(1);
        }
    });

    it("keeps Inventory and PPIC headings permission-scoped and hides empty groups", () => {
        const stock = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.inventory.fgStockRead]));
        expect(stock.some((group) => group.label === "Inventory")).toBe(true);
        expect(stock.some((group) => group.label === "PPIC")).toBe(false);
        expect(itemsOf(stock, "Import Stok FG")).toHaveLength(0);
        const forecast = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecast.read]));
        expect(forecast.some((group) => group.label === "PPIC")).toBe(true);
        expect(forecast.some((group) => group.label === "Inventory")).toBe(false);
        expect(itemsOf(forecast, "Resep (BOM)")).toHaveLength(0);
        expect(itemsOf(forecast, "Forecast RM")).toHaveLength(0);
        for (const perms of [[], [PERMISSIONS.inventory.fgRead], [PERMISSIONS.inventory.rmRead]]) {
            const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom(perms));
            expect(groups.some((group) => group.label === "Inventory" || group.label === "PPIC")).toBe(false);
            expect(groups.every((group) => group.items.length > 0)).toBe(true);
        }
    });

    it("places FG and RM master lists directly in Core", () => {
        const core = SIDEBAR_GROUPS.find((group) => group.label === "Core");
        expect(core?.items).toEqual(expect.arrayContaining([
            expect.objectContaining({ title: "Daftar Produk", url: "/inventory/fg" }),
            expect.objectContaining({ title: "Daftar RM", url: "/inventory/rm" }),
        ]));

        const inventory = SIDEBAR_GROUPS.find((group) => group.label === "Inventory")?.items
            .find((item) => item.title === "Inventory");
        expect(itemsOf([{ items: inventory?.items ?? [] }], "Daftar Produk")).toHaveLength(0);
        expect(itemsOf([{ items: inventory?.items ?? [] }], "Daftar RM")).toHaveLength(0);
    });

    it("hides every gated section for a user with no permissions (staff)", () => {
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([])));
        for (const t of GATED) expect(titles.has(t), `${t} should be hidden`).toBe(false);
        // Sections without a permission key stay visible until BE adds keys.
        for (const t of UNGATED) expect(titles.has(t), `${t} should be visible`).toBe(true);
    });

    it("shows the full tree for a super-admin (developer) via bypass", () => {
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([], true)));
        for (const t of [...GATED, ...UNGATED]) expect(titles.has(t), `${t} should be visible`).toBe(true);
    });

    it("shows the FG master list in Core without exposing Inventory operations", () => {
        const can = canFrom([PERMISSIONS.inventory.fgRead]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Inventory")).toBe(false);
        expect(titles.has("Daftar Produk")).toBe(true);
        // Stock monitoring gates on its own fg-stock:read key — master-data read
        // alone does not expose the monitoring section.
        expect(titles.has("Stok FG")).toBe(false);
        expect(titles.has("Summary Stok FG")).toBe(false);
        expect(titles.has("Import Stok FG")).toBe(false);
        // RM leaf gates on its own key; other domains stay hidden.
        expect(titles.has("Daftar RM")).toBe(false);
        expect(titles.has("Gudang")).toBe(false);
        expect(titles.has("Toko / Outlet")).toBe(false);
        expect(titles.has("Pengaturan")).toBe(false);
        expect(titles.has("Manajemen User")).toBe(false);
    });

    it("shows FG stock monitoring but not master list for an inventory:fg-stock:read-only user", () => {
        const can = canFrom([PERMISSIONS.inventory.fgStockRead]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Inventory")).toBe(true);
        expect(titles.has("Produk Jadi (FG)")).toBe(true);
        expect(titles.has("Stok FG")).toBe(true);
        expect(titles.has("Summary Stok FG")).toBe(true);
        expect(titles.has("Daftar Produk")).toBe(false);
        expect(titles.has("Import Stok FG")).toBe(false);
    });

    it("shows the RM master list in Core without exposing Inventory operations", () => {
        const can = canFrom([PERMISSIONS.inventory.rmRead]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Inventory")).toBe(false);
        expect(titles.has("Daftar RM")).toBe(true);
        expect(titles.has("Stok RM")).toBe(false);
        expect(titles.has("Daftar Produk")).toBe(false);
    });

    it("shows RM stock monitoring but not master list for an inventory:rm-stock:read-only user", () => {
        const can = canFrom([PERMISSIONS.inventory.rmStockRead]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Inventory")).toBe(true);
        expect(titles.has("Bahan Baku (RM)")).toBe(true);
        expect(titles.has("Stok RM")).toBe(true);
        expect(titles.has("Summary Stok RM")).toBe(true);
        expect(titles.has("Daftar RM")).toBe(false);
        expect(titles.has("Import Stok RM")).toBe(false);
    });

    it("shows Gudang only for a holder of warehouse:read", () => {
        const can = canFrom([PERMISSIONS.warehouse.read]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Gudang")).toBe(true);
        // Distinct permission domain from the outlet.
        expect(titles.has("Toko / Outlet")).toBe(false);
        expect(titles.has("Struktur Organisasi")).toBe(false);
    });

    it("shows Toko / Outlet for a holder of outlet:read", () => {
        const can = canFrom([PERMISSIONS.outlet.read]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Toko / Outlet")).toBe(true);
        expect(titles.has("Gudang")).toBe(false);
        expect(titles.has("Struktur Organisasi")).toBe(false);
    });

    it("nests upload pages under Outlet without requiring outlet:read", () => {
        const sales = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.salesUpload])));
        expect(sales.has("Toko / Outlet")).toBe(true);
        expect(sales.has("Upload Sales")).toBe(true);
        expect(sales.has("Upload BARDAT")).toBe(false);
        expect(sales.has("Daftar Outlet")).toBe(false);

        const bardat = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.bardatUpload])));
        expect(bardat.has("Toko / Outlet")).toBe(true);
        expect(bardat.has("Upload BARDAT")).toBe(true);
        expect(bardat.has("Upload Sales")).toBe(false);
        expect(bardat.has("Daftar Outlet")).toBe(false);
    });

    it("keeps Daftar Outlet and the upload children independently gated in one branch", () => {
        const readOnly = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.read]));
        const outletRead = itemsOf(readOnly, "Toko / Outlet").find((item) => item.url === undefined);
        expect(outletRead?.items?.map((item) => item.url)).toEqual(["/outlet"]);

        const both = itemsOf(
            filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.read, PERMISSIONS.outlet.salesUpload])),
            "Toko / Outlet",
        ).find((item) => item.url === undefined);
        expect(both?.items?.map((item) => item.title)).toEqual(["Daftar Outlet", "Sales"]);
        const salesBranch = both?.items?.find((item) => item.title === "Sales");
        expect(salesBranch?.items?.map((item) => item.url)).toEqual(["/outlet/sales/upload"]);
    });

    it("groups Outlet items into Sales and Barang Datang sub-branches", () => {
        const all = itemsOf(
            filterSidebarGroups(
                SIDEBAR_GROUPS,
                canFrom([
                    PERMISSIONS.outlet.read,
                    PERMISSIONS.outlet.salesRead,
                    PERMISSIONS.outlet.salesUpload,
                    PERMISSIONS.outlet.bardatRead,
                    PERMISSIONS.outlet.bardatUpload,
                ]),
            ),
            "Toko / Outlet",
        ).find((item) => item.url === undefined);

        expect(all?.items?.map((item) => item.title)).toEqual([
            "Daftar Outlet",
            "Sales",
            "Barang Datang",
        ]);

        const sales = all?.items?.find((item) => item.title === "Sales");
        expect(sales?.items?.map((item) => item.title)).toEqual([
            "Sales Outlet",
            "Safety Stock Sales",
            "Upload Sales",
        ]);
        expect(sales?.items?.map((item) => item.url)).toEqual([
            "/outlet/sales",
            "/outlet/sales/safety-stock",
            "/outlet/sales/upload",
        ]);

        const bardat = all?.items?.find((item) => item.title === "Barang Datang");
        expect(bardat?.items?.map((item) => item.title)).toEqual([
            "Barang Datang (BARDAT)",
            "Upload BARDAT",
        ]);
        expect(bardat?.items?.map((item) => item.url)).toEqual([
            "/outlet/bardat",
            "/outlet/bardat/upload",
        ]);
    });

    it("unlocks admin surfaces for a user holding any system management permission", () => {
        const can = canFrom([PERMISSIONS.system.positionManage]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Struktur Organisasi")).toBe(true);
        // Manajemen User gates on its own user:read key since the per-route
        // requirePerm migration — a system perm alone no longer unlocks it.
        expect(titles.has("Manajemen User")).toBe(false);
        // ...but inventory stays gated — distinct permission domain.
        expect(titles.has("Inventory")).toBe(false);
        // Log Aktivitas needs its own key (activity_log:read), not a system perm.
        expect(titles.has("Log Aktivitas")).toBe(false);
    });

    it("shows Struktur Organisasi for the account-assignment permission alone", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.system.accountAssign]));
        expect(titlesOf(groups).has("Struktur Organisasi")).toBe(true);
        expect(titlesOf(groups).has("Manajemen User")).toBe(false);
    });

    it("shows Struktur Organisasi for the role-management permission alone", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.system.roleManage]));
        expect(titlesOf(groups).has("Struktur Organisasi")).toBe(true);
    });

    it("gates Struktur Organisasi on exactly the four READ_ANY keys and links it to /settings", () => {
        expect([...SYSTEM_ADMIN_PERMS].sort()).toEqual([
            PERMISSIONS.system.accountAssign,
            PERMISSIONS.system.divisionManage,
            PERMISSIONS.system.positionManage,
            PERMISSIONS.system.roleManage,
        ].sort());
        expect(itemsOf(SIDEBAR_GROUPS, "Struktur Organisasi")[0]?.url).toBe("/settings");
    });

    it("shows Manajemen User only for a holder of user:read", () => {
        const can = canFrom([PERMISSIONS.user.read]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Manajemen User")).toBe(true);
        expect(titles.has("Struktur Organisasi")).toBe(false);
        expect(titles.has("Inventory")).toBe(false);
    });

    it("shows Log Aktivitas only for a holder of activity_log:read", () => {
        const can = canFrom([PERMISSIONS.activityLog.read]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Log Aktivitas")).toBe(true);
        expect(titles.has("Manajemen User")).toBe(false);
        expect(titles.has("Inventory")).toBe(false);
    });

    it("shows Forecast list and settings for a read-only user", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecast.read]));
        const titles = titlesOf(groups);

        expect(titles.has("Forecast")).toBe(true);
        expect(itemsOf(groups, "Forecast Others")[0]?.url).toBe("/forecast/others");
        expect(titles.has("Forecast RM")).toBe(false);
        expect(titles.has("Pengaturan")).toBe(false);
        expect(titles.has("Pengaturan Forecast")).toBe(true);
        const rootSettings = groups.at(-1);
        expect(rootSettings?.label).toBe("Pengaturan");
        expect(SIDEBAR_GROUPS.at(-1)?.label).toBe("Pengaturan");
        expect(rootSettings?.items).toEqual([
            expect.objectContaining({ title: "Pengaturan Forecast", url: "/forecast/settings" }),
        ]);
        expect(rootSettings?.items[0]?.items).toBeUndefined();
        expect(itemsOf(groups, "Forecast")[0]?.items?.some((item) => item.url === "/forecast/settings")).toBe(false);
    });

    it("hides the Forecast group for a settings-only user (provisioning requires forecast:read)", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecast.settingsManage]));
        const titles = titlesOf(groups);

        expect(titles.has("Forecast")).toBe(false);
        expect(titles.has("Forecast")).toBe(false);
        expect(titles.has("Pengaturan")).toBe(false);
        expect(titles.has("Pengaturan Forecast")).toBe(false);
        expect(groups.some((group) => group.label === "Pengaturan")).toBe(false);
    });

    it("keeps Forecast Others out of the RM-only permission domain", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecastRm.read]));
        expect(itemsOf(groups, "Forecast RM")[0]?.items).toEqual([
            expect.objectContaining({ title: "Master RM", url: "/forecast/rm", rmPlanningGroup: "ALL" }),
            expect.objectContaining({ title: "FFO", rmPlanningGroup: "FFO" }),
            expect.objectContaining({ title: "FP Import", rmPlanningGroup: "FP_IMPORT" }),
            expect.objectContaining({ title: "FP Local", rmPlanningGroup: "FP_LOCAL" }),
            expect.objectContaining({ title: "Kertas Tester", rmPlanningGroup: "TESTER" }),
        ]);
        expect(itemsOf(groups, "Forecast Others")).toHaveLength(0);
        expect(itemsOf(groups, "Pengaturan")).toHaveLength(0);
        expect(itemsOf(groups, "Pengaturan Forecast")).toHaveLength(0);
    });
    it("hides only RM master while FG Forecast is active", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecastRm.read]), true);
        expect(itemsOf(groups, "Rekomendasi")[0]?.items?.map(item => item.rmPlanningGroup)).toEqual(["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"]);
    });

    it("shows Suppliers and General only for a holder of supplier:read", () => {
        const can = canFrom([PERMISSIONS.supplier.read]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Suppliers")).toBe(true);
        expect(titles.has("General")).toBe(true);
        expect(titles.has("Fragrance")).toBe(false);
    });

    it("shows Suppliers and Fragrance only for a holder of supplier:fragrance:read", () => {
        const can = canFrom([PERMISSIONS.supplier.fragranceRead]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Suppliers")).toBe(true);
        expect(titles.has("General")).toBe(false);
        expect(titles.has("Fragrance")).toBe(true);
    });

    it("shows both General and Fragrance inside Suppliers for a holder of both permissions", () => {
        const can = canFrom([PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Suppliers")).toBe(true);
        expect(titles.has("General")).toBe(true);
        expect(titles.has("Fragrance")).toBe(true);
    });

    it("shows PO list leaves on the category read alone — supplier master is not a sidebar prerequisite", () => {
        const local = itemsOf(SIDEBAR_GROUPS, "Local").find((item) => item.url === "/purchase/po/local");
        expect(local?.allOf).toBeUndefined();

        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.purchase.localRead])));
        expect(titles.has("Local")).toBe(true);
        expect(titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.supplier.read]))).has("Local")).toBe(false);
    });

    it("shows Finished Good Issuance child for an FG reader", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.inventory.fgIssuanceRead]));
        const issuanceItems = itemsOf(groups, "Issuance");
        expect(issuanceItems).toHaveLength(1);
        expect(issuanceItems[0]?.items).toBeDefined();

        const childUrls = issuanceItems[0]!.items!.map((i) => i.url);
        expect(childUrls).toContain("/inventory/issuance/fg");
        expect(childUrls).not.toContain("/inventory/issuance/rm");
        expect(childUrls).not.toContain("/inventory/issuance/channels");
    });

    it("shows Raw Material Issuance child for an RM reader", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.inventory.rmIssuanceRead]));
        const issuanceItems = itemsOf(groups, "Issuance");
        expect(issuanceItems).toHaveLength(1);

        const childUrls = issuanceItems[0]!.items!.map((i) => i.url);
        expect(childUrls).toContain("/inventory/issuance/rm");
        expect(childUrls).not.toContain("/inventory/issuance/fg");
        expect(childUrls).not.toContain("/inventory/issuance/channels");
    });

    it("shows Channel Issuance child only with channel-manage permission", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.inventory.issuanceChannelManage]));
        const issuanceItems = itemsOf(groups, "Issuance");
        expect(issuanceItems).toHaveLength(1);

        const childUrls = issuanceItems[0]!.items!.map((i) => i.url);
        expect(childUrls).toContain("/inventory/issuance/channels");
        expect(childUrls).not.toContain("/inventory/issuance/fg");
        expect(childUrls).not.toContain("/inventory/issuance/rm");
    });

    it("hides Issuance without FG read, RM read, or channel manage", () => {
        const groups = filterSidebarGroups(
            SIDEBAR_GROUPS,
            canFrom([PERMISSIONS.inventory.fgIssuanceImport]),
        );

        expect(itemsOf(groups, "Issuance")).toHaveLength(0);
    });

    it("contains no old FG issuance sidebar children", () => {
        const oldUrls = [
            "/inventory/fg/issuance",
            "/inventory/fg/issuance/rekap",
            "/inventory/fg/issuance/channels",
            "/inventory/fg/issuance/import",
        ];
        const urls: string[] = [];
        const walk = (items: SidebarItemConfig[]) => {
            for (const item of items) {
                if (item.url) urls.push(item.url);
                if (item.items) walk(item.items);
            }
        };
        SIDEBAR_GROUPS.forEach((group) => walk(group.items));

        for (const url of oldUrls) expect(urls).not.toContain(url);
    });

    it("shows Purchase navigation for a category read holder", () => {
        const denied = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([])));
        expect(denied.has("Purchase")).toBe(false);
        expect(denied.has("Purchase Order")).toBe(false);

        const granted = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.purchase.localRead, PERMISSIONS.supplier.read])));
        expect(granted.has("Purchase")).toBe(true);
        expect(granted.has("Purchase Order")).toBe(true);
    });

    it("configures Purchase Draft as exactly three category-scoped children", () => {
        const purchase = SIDEBAR_GROUPS.flatMap((group) => group.items).find((item) => item.title === "Purchase");
        const drafts = purchase?.items?.find((item) => item.title === "Purchase Draft");

        expect(drafts?.url).toBeUndefined();
        expect(drafts?.items).toEqual([
            expect.objectContaining({ title: "Fragrance", url: "/purchase/draft/fragrance", perm: PERMISSIONS.purchase.fragranceRead }),
            expect.objectContaining({ title: "Import", url: "/purchase/draft/import", perm: PERMISSIONS.purchase.importRead }),
            expect.objectContaining({ title: "Local", url: "/purchase/draft/local", perm: PERMISSIONS.purchase.localRead }),
        ]);
    });

    it("configures Purchase Order as exactly three category-scoped children", () => {
        const purchase = SIDEBAR_GROUPS.flatMap((group) => group.items).find((item) => item.title === "Purchase");
        const openPo = purchase?.items?.find((item) => item.title === "Purchase Order");

        expect(openPo?.url).toBeUndefined();
        expect(openPo?.items).toEqual([
            expect.objectContaining({ title: "Fragrance", url: "/purchase/po/fragrance", perm: PERMISSIONS.purchase.fragranceRead }),
            expect.objectContaining({ title: "Import", url: "/purchase/po/import", perm: PERMISSIONS.purchase.importRead }),
            expect.objectContaining({ title: "Local", url: "/purchase/po/local", perm: PERMISSIONS.purchase.localRead }),
        ]);
    });

    it("shows only the fragrance Draft child and no standalone candidate group", () => {
        const titles = titlesOf(filterSidebarGroups(
            SIDEBAR_GROUPS,
            canFrom([PERMISSIONS.purchase.fragranceRead, PERMISSIONS.supplier.fragranceRead]),
        ));

        expect(titles.has("Purchase")).toBe(true);
        expect(titles.has("RM Perlu Diorder")).toBe(false);
        expect(titles.has("Fragrance")).toBe(true);
        expect(titles.has("Local")).toBe(false);
        expect(titles.has("Import")).toBe(false);
        expect(titles.has("Purchase Draft")).toBe(true);
        expect(titles.has("Purchase Order")).toBe(true);
    });

    it("shows only the local Draft child and no standalone candidate group", () => {
        const titles = titlesOf(filterSidebarGroups(
            SIDEBAR_GROUPS,
            canFrom([PERMISSIONS.purchase.localRead, PERMISSIONS.supplier.read]),
        ));

        expect(titles.has("Purchase")).toBe(true);
        expect(titles.has("RM Perlu Diorder")).toBe(false);
        expect(titles.has("Local")).toBe(true);
        expect(titles.has("Import")).toBe(false);
        expect(titles.has("Fragrance")).toBe(false);
        expect(titles.has("Purchase Draft")).toBe(true);
        expect(titles.has("Purchase Order")).toBe(true);
    });

    it("hides Purchase navigation for a forecast-only user", () => {
        const can = canFrom([PERMISSIONS.forecastRm.read]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Purchase")).toBe(false);
        expect(titles.has("Purchase Order")).toBe(false);
    });
});

describe("Jenis Biaya PO menu placement", () => {
    it("lives under Purchasing → Purchase and is reachable with only the charge-category read key", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.master.chargeCategoryRead]));
        const purchasing = groups.find((group) => group.label === "Purchasing");
        const purchase = purchasing?.items.find((item) => item.title === "Purchase");
        expect(purchase?.items?.map((item) => item.title)).toEqual(["Jenis Biaya PO"]);
        expect(purchase?.items?.[0]?.url).toBe("/master/charge-category");
        expect(groups.find((group) => group.label === "Inventory")).toBeUndefined();
    });
});

describe("Integrasi API sidebar item", () => {
    it("appears for system:integration:read and is hidden without it", () => {
        const withRead = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.system.integrationRead]), true));
        expect(withRead.has("Integrasi API")).toBe(true);
        const without = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.user.read]), true));
        expect(without.has("Integrasi API")).toBe(false);
    });
});

describe("outlet stock menu", () => {
    it("shows the Toko / Outlet group and Stok Outlet for a stock-only user", () => {
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.stockRead])));
        expect(titles.has("Toko / Outlet")).toBe(true);
        expect(titles.has("Stok Outlet")).toBe(true);
        expect(titles.has("Daftar Outlet")).toBe(false);
    });

    it("hides Stok Outlet without outlet:stock:read", () => {
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.read])));
        expect(titles.has("Stok Outlet")).toBe(false);
    });

    it("links Stok Outlet to /outlet/stock", () => {
        const [item] = itemsOf(SIDEBAR_GROUPS, "Stok Outlet");
        expect(item?.url).toBe("/outlet/stock");
    });
});
