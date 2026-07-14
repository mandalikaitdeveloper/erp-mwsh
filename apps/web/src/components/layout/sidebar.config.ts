import {
    Home,
    Settings,
    Boxes,
    Warehouse,
    Recycle,
    Database,
    FlaskConical,
    Flame,
    Replace,
    BanknoteArrowUp,
    BarChart,
    TruckElectric,
    BarChart2,
    BarChart3,
    BarChart4,
    Store,
    ArrowLeftRight,
    History,
    Layers,
    MapPin,
    User,
    Container,
    Calendar,
    RecycleIcon,
    ClipboardList,
    ClipboardCheck,
    ShieldCheck,
    CalendarDays,
    FileText,
    PackageX,
    RotateCcw,
    CreditCard,
    HandCoins,
    Wallet,
    BookOpen,
    TrendingUp,
    Users,
    LockKeyhole,
    SlidersHorizontal,
    type LucideIcon,
} from "lucide-react";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

/** Any system-management permission unlocks the admin surfaces (Settings, IAM). */
const SYSTEM_ADMIN_PERMS: PermissionKey[] = [
    PERMISSIONS.system.divisionManage,
    PERMISSIONS.system.positionManage,
    PERMISSIONS.system.accountAssign,
];

export type SidebarItemConfig = {
    title?: string;
    /** Section divider label rendered as an uppercase heading, not a link. */
    label?: string;
    url?: string;
    icon?: LucideIcon;
    badge?: number;
    /** Extra path prefixes that also mark this item active (e.g. sibling tabs). */
    match?: string[];
    /**
     * Permission gate. The item is hidden unless the user holds this permission
     * (single key) or at least one of them (array). Omit to always show. Applied
     * by `filterSidebarItems`; existing items are ungated until perms are wired in.
     */
    perm?: PermissionKey | PermissionKey[];
    items?: SidebarItemConfig[];
};

export type SidebarGroupConfig = {
    label?: string;
    items: SidebarItemConfig[];
};

/**
 * Static navigation tree. Dynamic per-warehouse links (previously injected from a
 * data hook) are intentionally omitted at the foundation layer — wire them in once
 * the warehouse feature is migrated into `features/`.
 */
export const SIDEBAR_GROUPS: SidebarGroupConfig[] = [
    {
        label: "Core",
        items: [
            { title: "Dashboard", url: "/", icon: Home },
            {
                title: "Master Data",
                icon: Database,
                items: [
                    { label: "FOUNDATION" },
                    { title: "Gudang", url: "/warehouse", icon: Warehouse, perm: PERMISSIONS.warehouse.read },
                    { title: "Toko / Outlet", url: "/outlet", icon: Store, perm: PERMISSIONS.outlet.read },
                    { label: "FORMULASI" },
                    { title: "Resep", url: "/recipes", icon: FlaskConical },
                    { title: "BOM", url: "/bom", icon: Flame },
                ],
            },
        ],
    },
    {
        label: "Modules",
        items: [
            {
                title: "Inventory",
                icon: Boxes,
                perm: PERMISSIONS.inventory.view,
                items: [
                    { label: "MASTER" },
                    {
                        title: "Produk Jadi (FG)",
                        icon: Boxes,
                        items: [
                            { title: "Daftar Produk", url: "/inventory/fg", icon: ClipboardList },
                        ],
                    },
                    {
                        title: "Bahan Baku (RM)",
                        icon: Recycle,
                        items: [
                            { title: "Daftar RM", url: "/inventory/rm", icon: Recycle, perm: PERMISSIONS.inventory.rmRead },
                            // "Kategori RM" was removed: mandalika has no RM-category
                            // CRUD — categories are a read-only selector created
                            // implicitly by the RM write path. Vendor RM = the
                            // top-level supplier master.
                            { title: "Vendor RM", url: "/inventory/rm/suppliers", icon: TruckElectric, perm: PERMISSIONS.supplier.read },
                            // Supplier Fragrance = the same supplier master partitioned
                            // by is_fragrance (BE /suppliers/fragrance). Gated separately.
                            { title: "Vendor Fragrance", url: "/inventory/rm/suppliers/fragrance", icon: FlaskConical, perm: PERMISSIONS.supplier.fragranceRead },
                        ],
                    },
                    { title: "Satuan UOM", url: "/master/unit", icon: Database },
                    { label: "MONITORING" },
                    {
                        title: "Stok",
                        url: "/inventory/fg/stock",
                        icon: Boxes,
                        match: ["/inventory/rm/stock"],
                    },
                    {
                        title: "Gerakan",
                        url: "/inventory/fg/movement",
                        icon: History,
                        match: ["/inventory/rm/movement"],
                    },
                    { label: "TRANSAKSI" },
                    { title: "GR / Hasil FG", url: "/inventory/gr", icon: Container },
                    { title: "Delivery Order", url: "/inventory/do", icon: TruckElectric },
                    {
                        title: "Transfer Gudang",
                        url: "/inventory/tg",
                        icon: ArrowLeftRight,
                        match: ["/inventory/tg-rm"],
                    },
                    { title: "Retur", url: "/inventory/return", icon: History },
                    {
                        title: "Opname Stok",
                        url: "/inventory/count/fg",
                        icon: ClipboardCheck,
                        match: ["/inventory/count/rm", "/inventory/count/outlet"],
                    },
                    {
                        title: "Penyesuaian Stok",
                        url: "/inventory/transaction/adjustment/fg",
                        icon: SlidersHorizontal,
                        match: [
                            "/inventory/transaction/adjustment/rm",
                            "/inventory/transaction/adjustment/outlet",
                        ],
                    },
                    { label: "PERIODE" },
                    { title: "Tutup Periode", url: "/inventory/period", icon: LockKeyhole },
                ],
            },
            {
                title: "Purchasing",
                icon: BanknoteArrowUp,
                items: [
                    { title: "Overview", url: "/purchase", icon: BarChart3 },
                    { label: "TRANSAKSI" },
                    { title: "Request For Quotation", url: "/purchase/rfq", icon: FileText },
                    { title: "Purchase Order", url: "/purchase/po", icon: ClipboardList },
                    { title: "Penerimaan Barang", url: "/purchase/receipt", icon: Container },
                    { title: "Retur Vendor", url: "/purchase/vendor-return", icon: RotateCcw },
                    { label: "MONITORING" },
                    { title: "Tracking Pesanan", url: "/purchase/tracking", icon: TruckElectric },
                    { title: "Open PO", url: "/purchase/outstanding", icon: ClipboardList },
                ],
            },
            {
                title: "Finance",
                icon: CreditCard,
                items: [
                    { title: "Overview", url: "/finance", icon: BarChart3 },
                    { label: "LEDGER" },
                    { title: "Account Payable", url: "/finance/ap", icon: CreditCard },
                    { title: "Account Receivable", url: "/finance/ar", icon: HandCoins },
                    { label: "CASHBOOK" },
                    { title: "Cash / Bank", url: "/finance/cash", icon: Wallet },
                    { title: "Journal", url: "/finance/journal", icon: BookOpen },
                ],
            },
            {
                title: "Manufacturing",
                icon: FlaskConical,
                items: [
                    {
                        title: "Produksi",
                        icon: RecycleIcon,
                        items: [
                            {
                                title: "Jadwal Produksi",
                                url: "/manufacturing-v2/schedule",
                                icon: Calendar,
                            },
                            {
                                title: "Perintah Produksi",
                                url: "/manufacturing-v2/wo",
                                icon: ClipboardList,
                            },
                            {
                                title: "Hasil Produksi",
                                url: "/manufacturing-v2/results",
                                icon: FlaskConical,
                            },
                            {
                                title: "Quality Control",
                                url: "/manufacturing-v2/qc",
                                icon: ShieldCheck,
                            },
                            {
                                title: "Waste FG",
                                url: "/manufacturing-v2/waste-fg",
                                icon: RecycleIcon,
                            },
                            {
                                title: "Kalender Produksi",
                                url: "/manufacturing-v2/calendar",
                                icon: CalendarDays,
                            },
                        ],
                    },
                ],
            },
        ],
    },
    {
        label: "Analytics",
        items: [
            {
                title: "Forecasting",
                icon: BarChart2,
                items: [
                    { title: "Master Forecast", url: "/forecasts", icon: BarChart4 },
                    { title: "Others Forecast", url: "/forecasts/others", icon: BarChart3 },
                    { title: "Persentase", url: "/forecasts/percentages", icon: BarChart },
                ],
            },
            {
                title: "Rekomendasi",
                icon: Replace,
                items: [
                    { title: "FFO", url: "/recomendation-v2/ffo", icon: Replace },
                    { title: "FP Import", url: "/recomendation-v2/fp-inter", icon: Replace },
                    { title: "FP Local", url: "/recomendation-v2/fp-local", icon: Replace },
                    { title: "Kertas Tester", url: "/recomendation-v2/tester", icon: PackageX },
                    {
                        title: "Konsolidasi Pesanan",
                        icon: Layers,
                        items: [
                            { title: "Consol FFO", url: "/consolidation/ffo", icon: Layers },
                            { title: "Consol Impor", url: "/consolidation/impor", icon: Layers },
                            { title: "Consol Lokal", url: "/consolidation/lokal", icon: Layers },
                            {
                                title: "Consol Tester",
                                url: "/consolidation/tester",
                                icon: PackageX,
                            },
                            { title: "Per Supplier", url: "/consolidation/supplier", icon: Store },
                        ],
                    },
                ],
            },
        ],
    },
    {
        label: "Personal",
        items: [
            {
                title: "Akun Saya",
                icon: User,
                items: [
                    { title: "Profil & Password", url: "/me", icon: User },
                    { title: "Daftar Alamat", url: "/me/address", icon: MapPin },
                ],
            },
        ],
    },
    {
        label: "System",
        items: [
            { title: "Kurs Valuta", url: "/master/exchange-rate", icon: TrendingUp },
            { title: "Pengaturan", url: "/settings", icon: Settings, perm: SYSTEM_ADMIN_PERMS },
        ],
    },
    {
        label: "Administrasi",
        items: [
            // Mandalika account admin (`/api/app/users`, gated by `requireSystem`).
            // No dedicated permission key exists for it, so SYSTEM_ADMIN_PERMS is
            // the closest FE proxy (super-admins/developers always pass).
            { title: "Manajemen User", url: "/user", icon: Users, perm: SYSTEM_ADMIN_PERMS },
            {
                title: "Log Aktivitas",
                url: "/activity-log",
                icon: History,
                perm: PERMISSIONS.activityLog.read,
            },
            // The old api-erp IAM section (Akun User / Role / Permission / Audit Log,
            // `/iam/*`) was removed: mandalika is now the sole backend and implements
            // none of those endpoints (all 404). Its live equivalents are Manajemen
            // User (`/user`) and Log Aktivitas (`/activity-log`) above.
        ],
    },
];

const BLOCKED_SUBMODULES = new Set([
    "stocks",
    "stock",
    "movement",
    "issuance",
    "channels",
    "stock-locations",
    "import",
    "type",
    "size",
    "unit",
    "suppliers",
    // "Vendor RM" (/inventory/rm/suppliers) must not stay active on its
    // /fragrance child — that child has its own "Vendor Fragrance" nav item.
    "fragrance",
    "categories",
    "units",
    "rekap",
    "analytics",
    "display",
    "percentages",
    "ffo",
    "fp-inter",
    "fp-local",
    "open",
]);

export function isPathActive(pathname: string, target: string) {
    if (target === "/") return pathname === "/";
    if (pathname === target) return true;
    if (pathname.startsWith(target + "?")) return true;

    if (pathname.startsWith(target + "/")) {
        const segment = pathname.slice(target.length + 1).split("/")[0];
        return !BLOCKED_SUBMODULES.has(segment);
    }

    return false;
}

/** Predicate supplied by the caller (wraps `usePermissions().hasAny`). */
export type PermPredicate = (perm: PermissionKey | PermissionKey[]) => boolean;

function isItemAllowed(item: SidebarItemConfig, can: PermPredicate): boolean {
    return item.perm === undefined ? true : can(item.perm);
}

/** Drop divider labels that no longer precede any visible link in their section. */
function pruneOrphanLabels(items: SidebarItemConfig[]): SidebarItemConfig[] {
    return items.filter((item, i) => {
        if (!item.label) return true;
        for (let j = i + 1; j < items.length; j++) {
            if (items[j].label) break;
            return true; // a real item follows before the next label
        }
        return false;
    });
}

/**
 * Recursively filter the nav tree by permission. Leaves the user lacks are
 * removed; branches whose children are all removed collapse; orphaned section
 * labels are pruned. Items without a `perm` always pass, so an unannotated tree
 * is returned unchanged.
 */
export function filterSidebarItems(
    items: SidebarItemConfig[],
    can: PermPredicate,
): SidebarItemConfig[] {
    const kept: SidebarItemConfig[] = [];

    for (const item of items) {
        if (item.label) {
            kept.push(item);
            continue;
        }
        if (!isItemAllowed(item, can)) continue;

        if (item.items?.length) {
            const children = filterSidebarItems(item.items, can);
            if (children.some((c) => c.url || c.items?.length)) {
                kept.push({ ...item, items: children });
            }
            continue;
        }
        kept.push(item);
    }

    return pruneOrphanLabels(kept);
}

/** Apply `filterSidebarItems` across every group, dropping any that empty out. */
export function filterSidebarGroups(
    groups: SidebarGroupConfig[],
    can: PermPredicate,
): SidebarGroupConfig[] {
    return groups
        .map((group) => ({ ...group, items: filterSidebarItems(group.items, can) }))
        .filter((group) => group.items.some((i) => i.url || i.items?.length));
}
