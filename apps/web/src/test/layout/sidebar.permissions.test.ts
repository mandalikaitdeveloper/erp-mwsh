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
import { WAREHOUSE_READ_BASE, buildWarehouseReadKey, type ScopedKeyBase } from "@erp/shared/rbac/scoped-keys";
import { holdsScopedKey } from "@/features/auth/use.permissions";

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

function labelsOf(groups: SidebarGroupConfig[]): (string | undefined)[] {
    return groups.map((group) => group.label);
}

function itemsByUrl(groups: SidebarGroupConfig[], url: string): SidebarItemConfig[] {
    const matches: SidebarItemConfig[] = [];
    const walk = (items: SidebarItemConfig[]) => {
        for (const item of items) {
            if (item.url === url) matches.push(item);
            if (item.items) walk(item.items);
        }
    };
    groups.forEach((group) => walk(group.items));
    return matches;
}

function groupNamed(groups: SidebarGroupConfig[], label: string): SidebarGroupConfig | undefined {
    return groups.find((group) => group.label === label);
}

const GATED = [
    "Produk Jadi (FG)",
    "Bahan Baku (RM)",
    "Gudang",
    "Daftar Outlet",
    "Stok Outlet",
    "Stok Item Outlet",
    "Suppliers",
    "Pengaturan Forecast",
    "Struktur Organisasi",
    "Manajemen User",
    "Log Aktivitas",
    "Proyeksi New Launching",
] as const;
const UNGATED = ["Dashboard", "Kurs Valuta"] as const;

it("T17 BR15 shows Standar Sampling with only the standard read key", () => {
    const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.qc.samplingStandardRead]));
    expect(itemsByUrl(groups, "/qc/sampling-standard").map(item => item.title)).toEqual(["Standar Sampling"]);
});
it("T17 AC23 hides Standar Sampling with Incoming read and without the standard read key", () => {
    const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide]));
    expect(itemsByUrl(groups, "/qc/sampling-standard")).toEqual([]);
    expect(itemsByUrl(groups, "/qc/incoming").map(item => item.title)).toEqual(["Incoming"]);
});
it("T20.2 places Penyerahan third and Standar Sampling fourth after Goods Issue, and the menu has no Penyerahan RM", () => {
    // S4-2b T27: the new "Penyerahan" menu (qc:penyerahan:read) is not the old "Penyerahan RM" (/qc/handover).
    expect(groupNamed(SIDEBAR_GROUPS, "QC Incoming")?.items.slice(1, 4).map(item => item.title))
        .toEqual(["Goods Issue & Pinjaman", "Penyerahan", "Standar Sampling"]);
    expect(itemsByUrl(SIDEBAR_GROUPS, "/qc/handover")).toEqual([]);
});
it("T20.2 hides Standar Sampling without Incoming read", () => {
    expect(itemsByUrl(SIDEBAR_GROUPS, "/qc/sampling-standard")).toHaveLength(1);
    const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.qc.samplingStandardWrite]));
    expect(itemsByUrl(groups, "/qc/sampling-standard")).toEqual([]);
});

describe("Gudang menu with scoped warehouse keys (AC5, AC19)", () => {
    const holdsScoped = (perms: string[]) => (base: ScopedKeyBase) => holdsScopedKey(perms, base);
    const visible = (perms: string[]) =>
        titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom(perms), false, { holdsScoped: holdsScoped(perms) })).has("Gudang");

    it("shows for one scoped key", () => {
        expect(visible([buildWarehouseReadKey("pusat-sby")])).toBe(true);
    });
    it("shows for the static key", () => {
        expect(visible([PERMISSIONS.warehouse.read])).toBe(true);
    });
    it("hides for a literal warehouse:read:* key", () => {
        expect(visible([`${WAREHOUSE_READ_BASE}:*`])).toBe(false);
    });
    it("hides without any warehouse read key", () => {
        expect(visible([PERMISSIONS.warehouse.create])).toBe(false);
    });
    it("hides Daftar Gudang for a Role with the Tandai Tiba keys and no Warehouse key (access-scope AC24 revised, BR17)", () => {
        const tandaiTiba = [PERMISSIONS.purchase.trackingWrite, PERMISSIONS.purchase.importReceive, PERMISSIONS.qc.incomingCreate];
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom(tandaiTiba), false, { holdsScoped: holdsScoped(tandaiTiba) });
        expect(titlesOf(groups).has("Gudang")).toBe(false);
        expect(itemsOf(groups, "Daftar Gudang")).toEqual([]);
    });
    it("hides when the caller gives no scoped predicate", () => {
        const perms = [buildWarehouseReadKey("pusat-sby")];
        expect(titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom(perms))).has("Gudang")).toBe(false);
    });
    // The Gudang parent holds "Daftar Gudang", "Transfer Stok", and "Stock Opname"; the list item carries the scoped read.
    it("the Daftar Gudang item declares orScoped for warehouse:read", () => {
        const [item] = itemsOf(SIDEBAR_GROUPS, "Daftar Gudang");
        expect(item.orScoped).toBe(WAREHOUSE_READ_BASE);
    });
});

it("Sales and BARDAT view navigation is independent from upload grants", () => {
    const readerGroups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.salesRead]));
    const reader = titlesOf(readerGroups);
    expect(reader.has("Sales Outlet")).toBe(true);
    expect(labelsOf(readerGroups)).toContain("Outlet and Sales");
    expect(reader.has("Upload Sales")).toBe(false);
    expect(reader.has("Barang Datang (BARDAT)")).toBe(false);
    const uploader = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.bardatUpload])));
    expect(uploader.has("Upload BARDAT")).toBe(true);
    expect(uploader.has("Barang Datang (BARDAT)")).toBe(false);
});

describe("sidebar permission filtering", () => {
    it("orders the groups by workflow with Data master right after Dashboard", () => {
        expect(labelsOf(SIDEBAR_GROUPS)).toEqual([
            undefined,
            "Data master",
            "PPIC",
            "Produksi",
            "Prodev",
            "Purchasing",
            "QC Incoming",
            "Inventory",
            "Outlet and Sales",
            "Administrasi",
        ]);
        expect(SIDEBAR_GROUPS[0]?.items.map((item) => item.title)).toEqual(["Dashboard"]);
    });

    it("places every menu in the group of its workflow step", () => {
        const topLevel: Record<string, string[]> = {
            "Data master": ["Daftar Produk", "Daftar RM", "Finish Goods", "Raw Material", "Gudang", "Daftar Outlet", "Suppliers", "Satuan UOM", "Jenis Biaya PO", "Kurs Valuta"],
            PPIC: ["Forecast FG", "Forecast RM", "Sementara", "Discontinue", "Pengaturan Forecast"],
            Prodev: ["Proyeksi New Launching"],
            Purchasing: ["Approval PO", "Pesanan Pembelian", "PO Tracking", "PO Delivery", "Draft Logs"],
            "QC Incoming": ["Incoming", "Goods Issue & Pinjaman", "Penyerahan", "Standar Sampling"],
            Inventory: ["Produk Jadi (FG)", "Bahan Baku (RM)", "Issuance"],
            "Outlet and Sales": ["Stok Outlet", "Stok Item Outlet", "Sales", "Barang Datang"],
            Administrasi: ["Manajemen User", "Struktur Organisasi", "Pengaturan System", "Integrasi API", "Log Aktivitas"],
        };
        for (const [label, titles] of Object.entries(topLevel)) {
            expect(groupNamed(SIDEBAR_GROUPS, label)?.items.map((item) => item.title), label).toEqual(titles);
        }
    });

    it("keeps every operation link once, inside its workflow group", () => {
        const inventory = groupNamed(SIDEBAR_GROUPS, "Inventory");
        for (const title of ["Stok FG", "Summary Stok FG", "Stok RM", "Summary Stok RM", "Finished Good (Lama)", "Channel"]) {
            const links = itemsOf(SIDEBAR_GROUPS, title);
            expect(links, title).toHaveLength(1);
            expect(itemsOf(inventory ? [inventory] : [], title)).toEqual(links);
        }
        // "Raw Material" is also the item master title in Data master, so find the Issuance link by URL.
        const issuanceRm = itemsByUrl(SIDEBAR_GROUPS, "/inventory/issuance/rm");
        expect(issuanceRm, "/inventory/issuance/rm").toHaveLength(1);
        expect(itemsByUrl(inventory ? [inventory] : [], "/inventory/issuance/rm")).toEqual(issuanceRm);
        const ppic = groupNamed(SIDEBAR_GROUPS, "PPIC");
        expect(itemsOf(ppic ? [ppic] : [], "Forecast").filter(item => item.url === "/forecast")).toHaveLength(1);
        expect(itemsOf(SIDEBAR_GROUPS, "Forecast FG")[0]?.items?.map((item) => item.title)).toEqual(["Forecast", "Forecast Others", "Sales Analytics"]);
        for (const title of ["Forecast Others", "Master RM", "FFO", "FP Import", "FP Local", "Kertas Tester"]) {
            expect(itemsOf(ppic ? [ppic] : [], title)).toHaveLength(1);
        }
    });

    it("nests at most one branch level below a group label", () => {
        for (const group of SIDEBAR_GROUPS) {
            for (const item of group.items) {
                for (const child of item.items ?? []) {
                    expect(child.items, `${item.title} › ${child.title}`).toBeUndefined();
                }
            }
        }
    });

    it("keeps own-account pages out of the sidebar; the profile menu holds them", () => {
        expect(SIDEBAR_GROUPS.some((group) => group.label === "Personal")).toBe(false);
        expect(itemsOf(SIDEBAR_GROUPS, "Akun Saya")).toHaveLength(0);
        const urls: string[] = [];
        const walk = (items: SidebarItemConfig[]) => {
            for (const item of items) {
                if (item.url) urls.push(item.url);
                if (item.items) walk(item.items);
            }
        };
        SIDEBAR_GROUPS.forEach((group) => walk(group.items));
        expect(urls.filter((url) => url.startsWith("/me"))).toEqual([]);
    });

    it("gives every top-level item its own icon for the collapsed rail", () => {
        const titlesByIcon = new Map<SidebarItemConfig["icon"], string[]>();
        for (const item of SIDEBAR_GROUPS.flatMap((group) => group.items)) {
            expect(item.icon, item.title).toBeDefined();
            titlesByIcon.set(item.icon, [...(titlesByIcon.get(item.icon) ?? []), item.title ?? ""]);
        }
        expect([...titlesByIcon.values()].filter((titles) => titles.length > 1)).toEqual([]);
    });

    it("keeps Channel inside Inventory › Issuance with the gate of main", () => {
        expect(itemsOf(SIDEBAR_GROUPS, "Channel Issuance")).toHaveLength(0);
        const issuance = itemsOf(SIDEBAR_GROUPS, "Issuance")[0];
        expect(issuance?.perm).toEqual([
            PERMISSIONS.item.fgIssuanceRead,
            PERMISSIONS.item.rmIssuanceRead,
            PERMISSIONS.inventory.fgIssuanceRead,
            PERMISSIONS.inventory.rmIssuanceRead,
            PERMISSIONS.inventory.issuanceChannelManage,
        ]);
        // N7 (BR16): the two item issuance menus come first; the current menus stay as "(Lama)" until the last slice.
        expect(issuance?.items?.map((item) => item.title)).toEqual(["Finish Goods", "Raw Material", "Finished Good (Lama)", "Raw Material (Lama)", "Channel"]);
        expect(issuance?.items?.slice(0, 2)).toEqual([
            expect.objectContaining({ url: "/item/issuance/fg", perm: PERMISSIONS.item.fgIssuanceRead }),
            expect.objectContaining({ url: "/item/issuance/rm", perm: PERMISSIONS.item.rmIssuanceRead }),
        ]);
        expect(issuance?.items?.slice(2, 4)).toEqual([
            expect.objectContaining({ url: "/inventory/issuance/fg", perm: PERMISSIONS.inventory.fgIssuanceRead }),
            expect.objectContaining({ url: "/inventory/issuance/rm", perm: PERMISSIONS.inventory.rmIssuanceRead }),
        ]);
        expect(issuance?.items?.[4]).toEqual(
            expect.objectContaining({ url: "/inventory/issuance/channels", perm: PERMISSIONS.inventory.issuanceChannelManage }),
        );
    });

    it("keeps Inventory and PPIC headings permission-scoped and hides empty groups", () => {
        const stock = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.inventory.fgStockRead]));
        expect(stock.some((group) => group.label === "Inventory")).toBe(true);
        expect(stock.some((group) => group.label === "PPIC")).toBe(false);
        expect(itemsOf(stock, "Import Stok FG")).toHaveLength(0);
        const forecast = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecast.read]));
        expect(forecast.some((group) => group.label === "PPIC")).toBe(true);
        expect(forecast.some((group) => group.label === "Inventory")).toBe(false);
        expect(itemsOf(forecast, "Forecast RM")).toHaveLength(0);
        for (const perms of [[], [PERMISSIONS.inventory.fgRead], [PERMISSIONS.inventory.rmRead]]) {
            const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom(perms));
            expect(groups.some((group) => group.label === "Inventory" || group.label === "PPIC")).toBe(false);
            expect(groups.every((group) => group.items.length > 0)).toBe(true);
        }
    });

    it("places the group Produksi after PPIC with Resep (BOM) only for production:recipe:read (BR25, AC40)", () => {
        const labels = SIDEBAR_GROUPS.map((group) => group.label);
        expect(labels[labels.indexOf("PPIC") + 1]).toBe("Produksi");
        const produksi = groupNamed(SIDEBAR_GROUPS, "Produksi");
        expect(produksi?.items).toEqual([
            expect.objectContaining({ title: "Resep (BOM)", url: "/production/recipe", perm: PERMISSIONS.production.recipeRead }),
        ]);
        const reader = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.production.recipeRead]));
        expect(groupNamed(reader, "Produksi")?.items.map((item) => item.title)).toEqual(["Resep (BOM)"]);
        const both = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.production.recipeRead, PERMISSIONS.forecastRecipe.read]));
        expect(groupNamed(both, "Produksi")?.items.map((item) => item.title)).toEqual(["Resep (BOM)"]);
        expect(itemsOf(both, "Resep (BOM) (Lama)")).toHaveLength(0);
        const noRecipe = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecast.read]));
        expect(noRecipe.some((group) => group.label === "Produksi")).toBe(false);
    });

    it("shows the Prodev group only with prodev:read, with the menu search keywords (AC21)", () => {
        const prodev = groupNamed(SIDEBAR_GROUPS, "Prodev");
        expect(prodev?.items).toEqual([
            expect.objectContaining({
                title: "Proyeksi New Launching",
                url: "/prodev",
                perm: PERMISSIONS.prodev.read,
                keywords: ["prodev", "r&d", "new launching", "proyeksi", "produk baru"],
            }),
        ]);
        const reader = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.prodev.read]));
        expect(labelsOf(reader)).toContain("Prodev");
        expect(itemsOf(reader, "Proyeksi New Launching")).toHaveLength(1);
        for (const perms of [[], [PERMISSIONS.prodev.manage], [PERMISSIONS.prodev.finish], [PERMISSIONS.forecast.read]]) {
            const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom(perms));
            expect(labelsOf(groups), perms.join()).not.toContain("Prodev");
        }
    });

    it("places FG and RM master lists directly in Data master", () => {
        const dataMaster = groupNamed(SIDEBAR_GROUPS, "Data master");
        expect(dataMaster?.items).toEqual(expect.arrayContaining([
            expect.objectContaining({ title: "Daftar Produk", url: "/inventory/fg" }),
            expect.objectContaining({ title: "Daftar RM", url: "/inventory/rm" }),
        ]));

        const inventory = groupNamed(SIDEBAR_GROUPS, "Inventory");
        expect(itemsOf(inventory ? [inventory] : [], "Daftar Produk")).toHaveLength(0);
        expect(itemsOf(inventory ? [inventory] : [], "Daftar RM")).toHaveLength(0);
    });

    it("hides every gated section for a user with no permissions (staff)", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([]));
        const titles = titlesOf(groups);
        expect(labelsOf(groups)).toEqual([undefined, "Data master"]);
        for (const t of GATED) expect(titles.has(t), `${t} should be hidden`).toBe(false);
        // Sections without a permission key stay visible until BE adds keys.
        for (const t of UNGATED) expect(titles.has(t), `${t} should be visible`).toBe(true);
    });

    it("shows the full tree for a super-admin (developer) via bypass", () => {
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([], true)));
        for (const t of [...GATED, ...UNGATED]) expect(titles.has(t), `${t} should be visible`).toBe(true);
    });

    it("shows the FG master list in Data master without exposing Inventory operations", () => {
        const can = canFrom([PERMISSIONS.inventory.fgRead]);
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const titles = titlesOf(groups);
        expect(labelsOf(groups)).not.toContain("Inventory");
        expect(titles.has("Daftar Produk")).toBe(true);
        // Stock monitoring gates on its own fg-stock:read key — master-data read
        // alone does not expose the monitoring section.
        expect(titles.has("Stok FG")).toBe(false);
        expect(titles.has("Summary Stok FG")).toBe(false);
        expect(titles.has("Import Stok FG")).toBe(false);
        // RM leaf gates on its own key; other domains stay hidden.
        expect(titles.has("Daftar RM")).toBe(false);
        expect(titles.has("Gudang")).toBe(false);
        expect(titles.has("Daftar Outlet")).toBe(false);
        expect(titles.has("Pengaturan")).toBe(false);
        expect(titles.has("Manajemen User")).toBe(false);
    });

    it("shows FG stock monitoring but not master list for an inventory:fg-stock:read-only user", () => {
        const can = canFrom([PERMISSIONS.inventory.fgStockRead]);
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const titles = titlesOf(groups);
        expect(labelsOf(groups)).toContain("Inventory");
        expect(titles.has("Produk Jadi (FG)")).toBe(true);
        expect(titles.has("Stok FG")).toBe(true);
        expect(titles.has("Summary Stok FG")).toBe(true);
        expect(titles.has("Daftar Produk")).toBe(false);
        expect(titles.has("Import Stok FG")).toBe(false);
    });

    it("keeps the FG branch predicate: an inventory:fg-stock:write-only user sees no Inventory group", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.inventory.fgStockWrite]));
        expect(labelsOf(groups)).toEqual([undefined, "Data master"]);
        expect([...titlesOf(groups)].sort()).toEqual(["Dashboard", "Kurs Valuta"]);
    });

    it("shows the RM master list in Data master without exposing Inventory operations", () => {
        const can = canFrom([PERMISSIONS.inventory.rmRead]);
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const titles = titlesOf(groups);
        expect(labelsOf(groups)).not.toContain("Inventory");
        expect(titles.has("Daftar RM")).toBe(true);
        expect(titles.has("Stok RM")).toBe(false);
        expect(titles.has("Daftar Produk")).toBe(false);
    });

    it("shows RM stock monitoring but not master list for an inventory:rm-stock:read-only user", () => {
        const can = canFrom([PERMISSIONS.inventory.rmStockRead]);
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const titles = titlesOf(groups);
        expect(labelsOf(groups)).toContain("Inventory");
        expect(titles.has("Bahan Baku (RM)")).toBe(true);
        expect(titles.has("Stok RM")).toBe(true);
        expect(titles.has("Summary Stok RM")).toBe(true);
        expect(titles.has("Daftar RM")).toBe(false);
        expect(titles.has("Import Stok RM")).toBe(false);
    });

    it("shows Satuan UOM in Data master for a holder of master:unit:read alone", () => {
        // Security review F1 (2026-10-26): the sidebar matches the route guard and
        // the backend requirePerm, which need only master:unit:read.
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.master.unitRead]));
        expect(groupNamed(groups, "Data master")?.items.map((item) => item.title)).toEqual(["Satuan UOM", "Kurs Valuta"]);
        expect(itemsOf(groups, "Satuan UOM")[0]?.url).toBe("/master/unit");
        expect(labelsOf(groups)).not.toContain("Inventory");
    });

    it("shows Gudang only for a holder of warehouse:read", () => {
        const can = canFrom([PERMISSIONS.warehouse.read]);
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, can));
        expect(titles.has("Gudang")).toBe(true);
        // Distinct permission domain from the outlet.
        expect(titles.has("Daftar Outlet")).toBe(false);
        expect(titles.has("Struktur Organisasi")).toBe(false);
    });

    it("shows Daftar Outlet in Data master for a holder of outlet:read", () => {
        const can = canFrom([PERMISSIONS.outlet.read]);
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const titles = titlesOf(groups);
        expect(titles.has("Daftar Outlet")).toBe(true);
        expect(labelsOf(groups)).not.toContain("Outlet and Sales");
        expect(titles.has("Gudang")).toBe(false);
        expect(titles.has("Struktur Organisasi")).toBe(false);
    });

    it("places upload pages in Outlet and Sales without requiring outlet:read", () => {
        const salesGroups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.salesUpload]));
        const sales = titlesOf(salesGroups);
        expect(labelsOf(salesGroups)).toContain("Outlet and Sales");
        expect(sales.has("Upload Sales")).toBe(true);
        expect(sales.has("Upload BARDAT")).toBe(false);
        expect(sales.has("Daftar Outlet")).toBe(false);

        const bardatGroups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.bardatUpload]));
        const bardat = titlesOf(bardatGroups);
        expect(labelsOf(bardatGroups)).toContain("Outlet and Sales");
        expect(bardat.has("Upload BARDAT")).toBe(true);
        expect(bardat.has("Upload Sales")).toBe(false);
        expect(bardat.has("Daftar Outlet")).toBe(false);
    });

    it("keeps Daftar Outlet and the upload children independently gated", () => {
        const readOnly = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.read]));
        expect(groupNamed(readOnly, "Data master")?.items.map((item) => item.url)).toEqual(["/outlet", "/master/exchange-rate"]);
        expect(groupNamed(readOnly, "Outlet and Sales")).toBeUndefined();

        const both = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.read, PERMISSIONS.outlet.salesUpload]));
        expect(itemsOf(both, "Daftar Outlet")).toHaveLength(1);
        expect(groupNamed(both, "Outlet and Sales")?.items.map((item) => item.title)).toEqual(["Sales"]);
        const salesBranch = itemsOf(both, "Sales")[0];
        expect(salesBranch?.items?.map((item) => item.url)).toEqual(["/outlet/sales/upload"]);
    });

    it("groups Outlet and Sales items into Sales and Barang Datang sub-branches", () => {
        const all = groupNamed(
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
            "Outlet and Sales",
        );

        expect(all?.items.map((item) => item.title)).toEqual([
            "Sales",
            "Barang Datang",
        ]);

        const sales = all?.items.find((item) => item.title === "Sales");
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
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const titles = titlesOf(groups);
        expect(titles.has("Struktur Organisasi")).toBe(true);
        // Manajemen User gates on its own user:read key since the per-route
        // requirePerm migration — a system perm alone no longer unlocks it.
        expect(titles.has("Manajemen User")).toBe(false);
        // ...but inventory stays gated — distinct permission domain.
        expect(labelsOf(groups)).not.toContain("Inventory");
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
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const titles = titlesOf(groups);
        expect(titles.has("Manajemen User")).toBe(true);
        expect(titles.has("Struktur Organisasi")).toBe(false);
        expect(labelsOf(groups)).not.toContain("Inventory");
    });

    it("shows Log Aktivitas only for a holder of activity_log:read", () => {
        const can = canFrom([PERMISSIONS.activityLog.read]);
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const titles = titlesOf(groups);
        expect(titles.has("Log Aktivitas")).toBe(true);
        expect(titles.has("Manajemen User")).toBe(false);
        expect(labelsOf(groups)).not.toContain("Inventory");
    });

    it("shows Forecast list and settings for a read-only user", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecast.read]));
        const titles = titlesOf(groups);

        expect(titles.has("Forecast")).toBe(true);
        expect(itemsOf(groups, "Forecast Others")[0]?.url).toBe("/forecast/others");
        expect(titles.has("Forecast RM")).toBe(false);
        expect(titles.has("Pengaturan")).toBe(false);
        expect(titles.has("Pengaturan Forecast")).toBe(true);
        const ppic = groupNamed(groups, "PPIC");
        expect(ppic?.items.map((item) => item.title)).toEqual(["Forecast FG", "Sementara", "Pengaturan Forecast"]);
        expect(ppic?.items[2]).toEqual(expect.objectContaining({ title: "Pengaturan Forecast", url: "/forecast/settings" }));
        expect(ppic?.items[2]?.items).toBeUndefined();
        // A Forecast FG reader sees only the Forecast FG copy of the Sementara group.
        expect(ppic?.items[1]?.items?.map((item) => item.url)).toEqual(["/forecast/tmp"]);
        expect(itemsOf(groups, "Forecast FG")[0]?.items?.some((item) => item.url === "/forecast/settings")).toBe(false);
    });

    it("hides the Forecast group for a settings-only user (provisioning requires forecast:read)", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecast.settingsManage]));
        const titles = titlesOf(groups);

        expect(titles.has("Forecast")).toBe(false);
        expect(titles.has("Forecast FG")).toBe(false);
        expect(titles.has("Pengaturan")).toBe(false);
        expect(titles.has("Pengaturan Forecast")).toBe(false);
        expect(labelsOf(groups)).not.toContain("PPIC");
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

    it("gives the Sementara recommendation group its own title while FG Forecast is active", () => {
        const can = canFrom([PERMISSIONS.forecast.read, PERMISSIONS.forecastRm.read]);
        const active = filterSidebarGroups(SIDEBAR_GROUPS, can, true);
        const rm = itemsOf(active, "Rekomendasi");
        const tmp = itemsOf(active, "Rekomendasi Sementara");
        expect(rm).toHaveLength(1);
        expect(tmp).toHaveLength(1);
        expect(rm[0]?.items?.every(item => item.url === "/forecast/rm")).toBe(true);
        expect(tmp[0]?.items?.every(item => item.url === "/forecast/rm-tmp" || item.url === "/forecast/tmp")).toBe(true);
        expect(itemsOf(active, "Sementara")).toHaveLength(0);
    });

    it("keeps the config titles while FG Forecast is inactive", () => {
        const can = canFrom([PERMISSIONS.forecast.read, PERMISSIONS.forecastRm.read]);
        const inactive = filterSidebarGroups(SIDEBAR_GROUPS, can, false);
        expect(itemsOf(inactive, "Forecast RM")).toHaveLength(1);
        expect(itemsOf(inactive, "Sementara")).toHaveLength(1);
        expect(itemsOf(inactive, "Rekomendasi")).toHaveLength(0);
        expect(itemsOf(inactive, "Rekomendasi Sementara")).toHaveLength(0);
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
        const list = itemsOf(SIDEBAR_GROUPS, "Pesanan Pembelian").find((item) => item.url === "/purchase/po");
        expect(list?.allOf).toBeUndefined();

        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.purchase.localRead])));
        expect(titles.has("Pesanan Pembelian")).toBe(true);
        expect(titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.supplier.read]))).has("Pesanan Pembelian")).toBe(false);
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

    it("shows Raw Material Issuance child for an RM reader while the RM Issuance flag is true (AC11)", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.inventory.rmIssuanceRead]), false, { rmIssuanceEnabled: true });
        const issuanceItems = itemsOf(groups, "Issuance");
        expect(issuanceItems).toHaveLength(1);

        const childUrls = issuanceItems[0]!.items!.map((i) => i.url);
        expect(childUrls).toContain("/inventory/issuance/rm");
        expect(childUrls).not.toContain("/inventory/issuance/fg");
        expect(childUrls).not.toContain("/inventory/issuance/channels");
    });

    describe("RM Issuance flag false (AC11, BR4)", () => {
        const rmReader = canFrom([PERMISSIONS.inventory.rmIssuanceRead]);

        // "Raw Material" is also the item master title, so the legacy RM Issuance entry is found by its URL.
        it("hides Raw Material (Lama) and the Issuance group for an RM-only reader", () => {
            const groups = filterSidebarGroups(SIDEBAR_GROUPS, rmReader, true, { rmIssuanceEnabled: false });
            expect(itemsByUrl(groups, "/inventory/issuance/rm")).toHaveLength(0);
            expect(itemsOf(groups, "Issuance")).toHaveLength(0);
        });

        it("reads a missing flag as false", () => {
            expect(itemsByUrl(filterSidebarGroups(SIDEBAR_GROUPS, rmReader), "/inventory/issuance/rm")).toHaveLength(0);
            expect(itemsOf(filterSidebarGroups(SIDEBAR_GROUPS, rmReader, false, {}), "Issuance")).toHaveLength(0);
        });

        it("keeps the Issuance group with only the Finished Good child for an FG and RM reader", () => {
            const both = canFrom([PERMISSIONS.inventory.fgIssuanceRead, PERMISSIONS.inventory.rmIssuanceRead]);
            const issuance = itemsOf(filterSidebarGroups(SIDEBAR_GROUPS, both, false, { rmIssuanceEnabled: false }), "Issuance");
            expect(issuance).toHaveLength(1);
            expect(issuance[0]!.items!.map((i) => i.url)).toEqual(["/inventory/issuance/fg"]);
        });

        it("hides Raw Material (Lama) from a super-admin too: the mode, not the permission, hides it", () => {
            const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([], true), false, { rmIssuanceEnabled: false });
            expect(itemsByUrl(groups, "/inventory/issuance/rm")).toHaveLength(0);
            expect(itemsByUrl(groups, "/inventory/issuance/fg")).toHaveLength(1);
        });

        it("shows Raw Material (Lama) to a super-admin when the flag is true", () => {
            const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([], true), false, { rmIssuanceEnabled: true });
            expect(itemsByUrl(groups, "/inventory/issuance/rm")).toHaveLength(1);
        });
    });

    it("keeps Raw Material (Lama) hidden with the flag true when the user lacks inventory:rm-issuance:read", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.inventory.fgIssuanceRead]), false, { rmIssuanceEnabled: true });
        expect(itemsByUrl(groups, "/inventory/issuance/rm")).toHaveLength(0);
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

    it("shows only its own item issuance menu per read key, and hides it with a denying predicate (AC25)", () => {
        const fgReader = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.item.fgIssuanceRead]));
        const fgUrls = itemsOf(fgReader, "Issuance")[0]?.items?.map((item) => item.url);
        expect(fgUrls).toEqual(["/item/issuance/fg"]);
        // N7: the item RM issuance menu shows only while the RM Issuance flag is true.
        const rmReader = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.item.rmIssuanceRead]), false, { rmIssuanceEnabled: true });
        expect(itemsOf(rmReader, "Issuance")[0]?.items?.map((item) => item.url)).toEqual(["/item/issuance/rm"]);
        const denied = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.item.fgIssuanceWrite, PERMISSIONS.item.rmIssuanceImport]));
        expect(itemsOf(denied, "Issuance")).toHaveLength(0);
        expect(itemsByUrl(denied, "/item/issuance/fg")).toHaveLength(0);
    });

    it("hides the item RM issuance menu while the RM Issuance flag is false or missing and keeps the FG menu (AC11, BR4)", () => {
        const rmReader = canFrom([PERMISSIONS.item.rmIssuanceRead]);
        expect(itemsByUrl(filterSidebarGroups(SIDEBAR_GROUPS, rmReader, false, { rmIssuanceEnabled: false }), "/item/issuance/rm")).toHaveLength(0);
        expect(itemsByUrl(filterSidebarGroups(SIDEBAR_GROUPS, rmReader), "/item/issuance/rm")).toHaveLength(0);
        const both = canFrom([PERMISSIONS.item.fgIssuanceRead, PERMISSIONS.item.rmIssuanceRead]);
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, both, false, { rmIssuanceEnabled: false });
        expect(itemsByUrl(groups, "/item/issuance/rm")).toHaveLength(0);
        expect(itemsByUrl(groups, "/item/issuance/fg")).toHaveLength(1);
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
        const deniedGroups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([]));
        expect(labelsOf(deniedGroups)).not.toContain("Purchasing");
        expect(titlesOf(deniedGroups).has("Pesanan Pembelian")).toBe(false);

        const grantedGroups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.purchase.localRead, PERMISSIONS.supplier.read]));
        expect(labelsOf(grantedGroups)).toContain("Purchasing");
        expect(titlesOf(grantedGroups).has("Pesanan Pembelian")).toBe(true);
    });

    it("configures one Pesanan Pembelian entry that opens the combined list (BR15)", () => {
        const purchasing = groupNamed(SIDEBAR_GROUPS, "Purchasing");
        const entries = purchasing?.items.filter((item) => item.title === "Pesanan Pembelian");

        expect(entries).toHaveLength(1);
        expect(entries?.[0]).toEqual(expect.objectContaining({
            url: "/purchase/po",
            perm: [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead],
        }));
        expect(entries?.[0]?.items).toBeUndefined();
        expect(purchasing?.items.map((item) => item.title)).not.toContain("Purchase Draft");
        expect(purchasing?.items.map((item) => item.title)).not.toContain("Purchase Order");
    });

    it("shows the one Pesanan Pembelian entry to a fragrance reader and no standalone candidate group", () => {
        const groups = filterSidebarGroups(
            SIDEBAR_GROUPS,
            canFrom([PERMISSIONS.purchase.fragranceRead, PERMISSIONS.supplier.fragranceRead]),
        );
        const titles = titlesOf(groups);

        expect(labelsOf(groups)).toContain("Purchasing");
        expect(titles.has("RM Perlu Diorder")).toBe(false);
        expect(titles.has("Pesanan Pembelian")).toBe(true);
        expect(titles.has("Purchase Draft")).toBe(false);
        expect(titles.has("Purchase Order")).toBe(false);
    });

    it("shows the one Pesanan Pembelian entry to a local reader and no standalone candidate group", () => {
        const groups = filterSidebarGroups(
            SIDEBAR_GROUPS,
            canFrom([PERMISSIONS.purchase.localRead, PERMISSIONS.supplier.read]),
        );
        const titles = titlesOf(groups);

        expect(labelsOf(groups)).toContain("Purchasing");
        expect(titles.has("RM Perlu Diorder")).toBe(false);
        expect(titles.has("Pesanan Pembelian")).toBe(true);
        expect(titles.has("Purchase Draft")).toBe(false);
        expect(titles.has("Purchase Order")).toBe(false);
    });

    it("hides Purchase navigation for a forecast-only user", () => {
        const can = canFrom([PERMISSIONS.forecastRm.read]);
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
        expect(labelsOf(groups)).not.toContain("Purchasing");
        expect(titlesOf(groups).has("Pesanan Pembelian")).toBe(false);
    });
});

describe("Jenis Biaya PO menu placement", () => {
    it("lives in Data master and is reachable with only the charge-category read key", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.master.chargeCategoryRead]));
        const dataMaster = groupNamed(groups, "Data master");
        expect(dataMaster?.items.map((item) => item.title)).toEqual(["Jenis Biaya PO", "Kurs Valuta"]);
        expect(dataMaster?.items[0]?.url).toBe("/master/charge-category");
        expect(labelsOf(groups)).not.toContain("Purchasing");
        expect(labelsOf(groups)).not.toContain("Inventory");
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
    it("shows the Outlet and Sales group and Stok Outlet for a stock-only user", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.stockRead]));
        const titles = titlesOf(groups);
        expect(groupNamed(groups, "Outlet and Sales")?.items.map((item) => item.title)).toEqual(["Stok Outlet"]);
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

describe("outlet item stock menu (S7f, BR84, BR85)", () => {
    it("shows Stok Item Outlet after Stok Outlet only with outlet:item-stock:read", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.stockRead, PERMISSIONS.outlet.itemStockRead]));
        expect(groupNamed(groups, "Outlet and Sales")?.items.map((item) => item.title)).toEqual(["Stok Outlet", "Stok Item Outlet"]);
        const only = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.outlet.itemStockRead]));
        expect(groupNamed(only, "Outlet and Sales")?.items.map((item) => item.title)).toEqual(["Stok Item Outlet"]);
    });

    it("hides Stok Item Outlet for a user with the other three item stock keys but not read", () => {
        const keys = [PERMISSIONS.outlet.itemStockWrite, PERMISSIONS.outlet.itemStockReturn, PERMISSIONS.outlet.itemStockTransfer, PERMISSIONS.outlet.stockRead];
        const titles = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom(keys)));
        expect(titles.has("Stok Item Outlet")).toBe(false);
        expect(titles.has("Stok Outlet")).toBe(true);
    });

    it("keeps the old Stok Outlet and its key unchanged (BR84)", () => {
        const [stock] = itemsOf(SIDEBAR_GROUPS, "Stok Outlet");
        expect(stock).toEqual(expect.objectContaining({ url: "/outlet/stock", perm: PERMISSIONS.outlet.stockRead }));
    });

    it("links Stok Item Outlet to /outlet/item-stock with the read key", () => {
        const [item] = itemsOf(SIDEBAR_GROUPS, "Stok Item Outlet");
        expect(item).toEqual(expect.objectContaining({ url: "/outlet/item-stock", perm: PERMISSIONS.outlet.itemStockRead }));
    });
});

describe("Pengaturan System menu (BR16)", () => {
    it("sits in Administrasi and needs only the settings permission", () => {
        const admin = groupNamed(SIDEBAR_GROUPS, "Administrasi");
        const entry = admin?.items.find((item) => item.title === "Pengaturan System");
        expect(entry).toEqual(expect.objectContaining({ url: "/system-settings", perm: PERMISSIONS.system.settingsManage }));
    });

    it("is hidden from purchasing and approval roles and shown to the settings manager", () => {
        const purchasing = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localApprove, PERMISSIONS.purchase.localOrder])));
        expect(purchasing.has("Pengaturan System")).toBe(false);
        const manager = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.system.settingsManage])));
        expect(manager.has("Pengaturan System")).toBe(true);
        expect(manager.has("Pesanan Pembelian")).toBe(false);
    });
});

describe("Draft Logs stays reachable (D)", () => {
    it("is its own entry for the deleted-draft history, gated by a PO category read", () => {
        const entry = groupNamed(SIDEBAR_GROUPS, "Purchasing")?.items.find((item) => item.title === "Draft Logs");
        expect(entry).toEqual(expect.objectContaining({ url: "/purchase/po/deleted-drafts", perm: [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] }));
        expect(titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.purchase.localRead]))).has("Draft Logs")).toBe(true);
        expect(titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.supplier.read]))).has("Draft Logs")).toBe(false);
    });
});

describe("Gudang › Stock Opname menu placement", () => {
    it("places Stock Opname as the third child of Gudang with its own icon, url, perm, and keywords", () => {
        const gudang = groupNamed(SIDEBAR_GROUPS, "Data master")?.items.find((item) => item.title === "Gudang");
        expect(gudang?.items?.map((item) => item.title)).toEqual(["Daftar Gudang", "Transfer Stok", "Stock Opname", "Stok Finish Goods", "Stok Raw Material"]);

        const [daftar, transfer, opname] = gudang?.items ?? [];
        expect(opname).toEqual(expect.objectContaining({
            title: "Stock Opname",
            url: "/warehouse/stock-opname",
            perm: PERMISSIONS.warehouse.opnameRead,
            keywords: ["so", "stock opname", "opname", "hitung stok"],
        }));
        expect(opname?.icon).toBeDefined();
        expect(opname?.icon).not.toBe(daftar?.icon);
        expect(opname?.icon).not.toBe(transfer?.icon);
    });

    it("gates Stock Opname on warehouse:opname:read inside Gudang", () => {
        const opnameOnly = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.warehouse.opnameRead]));
        const opnameGudang = groupNamed(opnameOnly, "Data master")?.items.find((item) => item.title === "Gudang");
        expect(opnameGudang?.items?.map((item) => item.title)).toEqual(["Stock Opname"]);

        const readOnly = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.warehouse.read]));
        const readGudang = groupNamed(readOnly, "Data master")?.items.find((item) => item.title === "Gudang");
        expect(readGudang?.items?.map((item) => item.title)).toEqual(["Daftar Gudang"]);
    });
});

describe("Gudang › Stok Item menu entries (N16, BR33, FS01)", () => {
    it("adds Stok Finish Goods and Stok Raw Material with their own url and read key", () => {
        const gudang = groupNamed(SIDEBAR_GROUPS, "Data master")?.items.find((item) => item.title === "Gudang");
        const fg = gudang?.items?.find((item) => item.title === "Stok Finish Goods");
        const rm = gudang?.items?.find((item) => item.title === "Stok Raw Material");
        expect(fg).toEqual(expect.objectContaining({ url: "/warehouse/stock/fg", perm: PERMISSIONS.warehouse.itemStockFgRead }));
        expect(rm).toEqual(expect.objectContaining({ url: "/warehouse/stock/rm", perm: PERMISSIONS.warehouse.itemStockRmRead }));
    });

    it("shows each Stok Item entry only to a holder of its own read key", () => {
        const fgOnly = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.warehouse.itemStockFgRead]));
        expect(groupNamed(fgOnly, "Data master")?.items.find((item) => item.title === "Gudang")?.items?.map((item) => item.title)).toEqual(["Stok Finish Goods"]);

        const rmOnly = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.warehouse.itemStockRmRead]));
        expect(groupNamed(rmOnly, "Data master")?.items.find((item) => item.title === "Gudang")?.items?.map((item) => item.title)).toEqual(["Stok Raw Material"]);
    });
});

describe("sidebar sibling titles (stable React key)", () => {
    it("keeps titles unique among siblings with FG Forecast active and every permission", () => {
        const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([], true), true);
        const duplicates: string[] = [];
        const walk = (items: SidebarItemConfig[], path: string) => {
            const titles = items.map((item) => item.title).filter((title): title is string => Boolean(title));
            for (const title of titles) {
                if (titles.indexOf(title) !== titles.lastIndexOf(title)) duplicates.push(`${path} > ${title}`);
            }
            for (const item of items) if (item.items) walk(item.items, `${path} > ${item.title ?? "?"}`);
        };
        groups.forEach((group) => walk(group.items, group.label ?? "group"));
        expect([...new Set(duplicates)]).toEqual([]);
    });
});
