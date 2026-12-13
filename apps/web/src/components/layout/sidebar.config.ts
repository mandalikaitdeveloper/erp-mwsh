import {
  Home,
  Hourglass,
  Settings,
  Boxes,
  Warehouse,
  Recycle,
  Database,
  FlaskConical,
  Truck,
  TruckElectric,
  Store,
  History,
  ClipboardList,
  PackageSearch,
  TrendingUp,
  TrendingUpDown,
  Users,
  Upload,
  RadioTower,
  ShieldCheck,
  SlidersHorizontal,
  PlugZap,
  CheckCircle2,
  type LucideIcon,
  Logs,
  Receipt,
  FileText,
  Tags,
  Factory,
  Layers,
  Package,
  Coins,
  ClipboardCheck,
  HandHelping,
  Container,
  PackageCheck,
  PackageMinus,
  PackageCheck,
  PackageOpen,
  PackageX,
  ShoppingBag,
  Rocket,
  BarChart3,
  ListChecks,
} from "lucide-react";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { WAREHOUSE_READ_BASE, type ScopedKeyBase } from "@erp/shared/rbac/scoped-keys";
import { PURCHASE_ORDER_READ_PERMISSIONS, anyPurchaseApprovePermission } from "@/features/purchase/po/po-permissions";
import { TRACKING_REQUIRED_ALL } from "@/features/purchase/tracking/tracking-access";
import { RBAC_READ_PERMISSIONS } from "@/features/rbac/rbac-access";
import { type RmNavigationGroup, rmPlanningGroupActive } from "@/features/forecast/rm/planning-navigation";

/** Opens /settings (Struktur Organisasi). Same keys as BE READ_ANY (spec §8). */
export const SYSTEM_ADMIN_PERMS: PermissionKey[] = [...RBAC_READ_PERMISSIONS];

export type SidebarItemConfig = {
  title?: string;
  /** Search aliases inherited by descendant destinations. */
  keywords?: readonly string[];
  /** Section divider label rendered as an uppercase heading, not a link. */
  label?: string;
  url?: string;
  rmPlanningGroup?: RmNavigationGroup;
  icon?: LucideIcon;
  badge?: number;
  /** Search of the link while `badge` is set (BR17). Without a badge the link has no search. */
  badgeSearch?: Record<string, string>;
  /** Extra path prefixes that also mark this item active (e.g. sibling tabs). */
  match?: string[];
  /**
   * Required when `url` redirects to another path (L060): the item is also active on
   * `path` when `search` accepts the URL search. `sidebar.redirect-active.test.ts` checks it.
   */
  activeOn?: { path: string; search: (search: unknown) => boolean };
  /**
   * Permission gate. The item is hidden unless the user holds this permission
   * (single key) or at least one of them (array). Omit to always show. Applied
   * by `filterSidebarItems`; existing items are ungated until perms are wired in.
   */
  perm?: PermissionKey | PermissionKey[];
  /** Every listed permission is required in addition to the existing any-of `perm` gate. */
  allOf?: readonly PermissionKey[];
  /** The item also shows when the caller can start act-as (`can_start`), without `perm` (BR13, UX only). */
  orActAsStart?: boolean;
  /** The item also shows when the caller holds one scoped key of this base, without `perm` (ADR 0008, UX only). */
  orScoped?: ScopedKeyBase;
  /**
   * The item shows only while the RM Issuance flag of `/api/auth/me` is true, in addition to `perm` (BR4, UX only). Not even a
   * super-admin sees it while FG Forecast is active: the mode hides the menu, not the permission. A missing flag counts as false.
   */
  requiresRmIssuance?: boolean;
  items?: SidebarItemConfig[];
};

export type SidebarGroupConfig = {
  label?: string;
  keywords?: readonly string[];
  items: SidebarItemConfig[];
};

/**
 * Static navigation tree. Dynamic per-warehouse links (previously injected from a
 * data hook) are intentionally omitted at the foundation layer — wire them in once
 * the warehouse feature is migrated into `features/`.
 */
export const SIDEBAR_GROUPS: SidebarGroupConfig[] = [
  {
    items: [{ title: "Dashboard", url: "/", icon: Home }],
  },
  {
    label: "Data master",
    items: [
      {
        title: "Daftar Produk",
        keywords: ["barang jadi", "finished goods", "fg"],
        url: "/inventory/fg",
        icon: Tags,
        perm: PERMISSIONS.inventory.fgRead,
      },
      {
        title: "Daftar RM",
        keywords: ["bahan baku", "raw material"],
        url: "/inventory/rm",
        icon: Recycle,
        perm: PERMISSIONS.inventory.rmRead,
      },
      {
        title: "Finish Goods",
        url: "/item/fg",
        icon: Package,
        perm: PERMISSIONS.item.fgRead,
      },
      {
        title: "Raw Material",
        url: "/item/rm",
        icon: Layers,
        perm: PERMISSIONS.item.rmRead,
      },
      {
        title: "Gudang",
        icon: Warehouse,
        keywords: ["warehouse", "transfer"],
        items: [
          { title: "Daftar Gudang", url: "/warehouse", icon: Warehouse, perm: PERMISSIONS.warehouse.read, orScoped: WAREHOUSE_READ_BASE },
          {
            title: "Transfer Stok",
            url: "/warehouse/transfer",
            icon: Container,
            perm: PERMISSIONS.warehouse.transferRead,
            badgeSearch: { status_group: "my_tasks" },
          },
          {
            title: "Stock Opname",
            keywords: ["so", "stock opname", "opname", "hitung stok"],
            url: "/warehouse/stock-opname",
            icon: ListChecks,
            perm: PERMISSIONS.warehouse.opnameRead,
            badgeSearch: { view: "my_tasks" },
          },
          {
            title: "Stok Finish Goods",
            keywords: ["barang jadi", "finish goods"],
            url: "/warehouse/stock/fg",
            icon: Boxes,
            perm: PERMISSIONS.warehouse.itemStockFgRead,
          },
          {
            title: "Stok Raw Material",
            keywords: ["bahan baku", "raw material"],
            url: "/warehouse/stock/rm",
            icon: Layers,
            perm: PERMISSIONS.warehouse.itemStockRmRead,
          },
        ],
      },
      {
        title: "Daftar Outlet",
        url: "/outlet",
        icon: Store,
        perm: PERMISSIONS.outlet.read,
      },
      {
        title: "Suppliers",
        keywords: ["supplier", "pemasok"],
        icon: Factory,
        perm: [PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead],
        items: [
          {
            title: "General",
            url: "/suppliers",
            icon: TruckElectric,
            perm: PERMISSIONS.supplier.read,
          },
          {
            title: "Fragrance",
            url: "/suppliers/fragrance",
            icon: FlaskConical,
            perm: PERMISSIONS.supplier.fragranceRead,
          },
        ],
      },
      {
        title: "Satuan UOM",
        url: "/master/unit",
        icon: Database,
        perm: PERMISSIONS.master.unitRead,
      },
      {
        title: "Jenis Biaya PO",
        url: "/master/charge-category",
        icon: Receipt,
        perm: PERMISSIONS.master.chargeCategoryRead,
      },
      { title: "Kurs Valuta", url: "/master/exchange-rate", icon: Coins },
    ],
  },
  {
    label: "PPIC",
    items: [
      {
        title: "Forecast FG",
        keywords: ["barang jadi", "finished goods"],
        icon: TrendingUp,
        perm: [
          PERMISSIONS.forecast.read,
          PERMISSIONS.forecastRm.read,
        ],
        items: [
          {
            title: "Forecast",
            url: "/forecast",
            icon: TrendingUp,
            perm: PERMISSIONS.forecast.read,
          },
          {
            title: "Forecast Others",
            url: "/forecast/others",
            icon: Boxes,
            perm: PERMISSIONS.forecast.read,
          },
          {
            title: "Sales Analytics",
            keywords: ["penjualan", "pengeluaran fg", "mom", "pertumbuhan"],
            url: "/forecast/sales-analytics",
            icon: BarChart3,
            perm: PERMISSIONS.forecast.read,
          },
          // {
          //   title: "Forecast RM",
          //   url: "/forecast/rm",
          //   icon: TrendingUpDown,
          //   perm: PERMISSIONS.forecastRm.read,
          // },
        ],
      },

      {
        title: "Forecast RM",
        keywords: ["forecast rm", "bahan baku", "raw material"],
        icon: TrendingUpDown,
        perm: PERMISSIONS.forecastRm.read,
        items: [
          {
            title: "Master RM",
            rmPlanningGroup: "ALL",
            url: "/forecast/rm",
            icon: TrendingUpDown,
            perm: PERMISSIONS.forecastRm.read,
          },
          {
            title: "FFO",
            url: "/forecast/rm",
            rmPlanningGroup: "FFO",
            icon: FlaskConical,
            perm: PERMISSIONS.forecastRm.read,
          },
          {
            title: "FP Import",
            url: "/forecast/rm",
            rmPlanningGroup: "FP_IMPORT",
            icon: TruckElectric,
            perm: PERMISSIONS.forecastRm.read,
          },
          {
            title: "FP Local",
            url: "/forecast/rm",
            rmPlanningGroup: "FP_LOCAL",
            icon: Store,
            perm: PERMISSIONS.forecastRm.read,
          },
          {
            title: "Kertas Tester",
            url: "/forecast/rm",
            rmPlanningGroup: "TESTER",
            icon: FileText,
            perm: PERMISSIONS.forecastRm.read,
          },
        ],
      },
      // Temporary pages (docs/plans/2026-12-08-forecast-fg-tmp.md): Forecast FG and Recommendation without Toko and Gudang.
      {
        title: "Sementara",
        keywords: ["sementara", "tanpa safety stock toko", "tanpa safety stock gudang"],
        icon: Hourglass,
        perm: [PERMISSIONS.forecast.read, PERMISSIONS.forecastRm.read],
        items: [
          { title: "Forecast FG (Sementara)", url: "/forecast/tmp", icon: TrendingUp, perm: PERMISSIONS.forecast.read },
          { title: "Master RM (Sementara)", rmPlanningGroup: "ALL", url: "/forecast/rm-tmp", icon: TrendingUpDown, perm: PERMISSIONS.forecastRm.read },
          { title: "FFO (Sementara)", rmPlanningGroup: "FFO", url: "/forecast/rm-tmp", icon: FlaskConical, perm: PERMISSIONS.forecastRm.read },
          { title: "FP Import (Sementara)", rmPlanningGroup: "FP_IMPORT", url: "/forecast/rm-tmp", icon: TruckElectric, perm: PERMISSIONS.forecastRm.read },
          { title: "FP Local (Sementara)", rmPlanningGroup: "FP_LOCAL", url: "/forecast/rm-tmp", icon: Store, perm: PERMISSIONS.forecastRm.read },
          { title: "Kertas Tester (Sementara)", rmPlanningGroup: "TESTER", url: "/forecast/rm-tmp", icon: FileText, perm: PERMISSIONS.forecastRm.read },
        ],
      },
      // A sibling of "Forecast RM": the page is not an RM planning group of /forecast/rm.
      {
        title: "Discontinue",
        keywords: ["discontinue", "anchor", "sisa bahan baku"],
        url: "/forecast/discontinue",
        icon: PackageX,
        perm: PERMISSIONS.forecastRm.read,
      },
      {
        title: "Pengaturan Forecast",
        url: "/forecast/settings",
        icon: Settings,
        perm: PERMISSIONS.forecast.read,
      },
    ],
  },
  {
    label: "Produksi",
    items: [
      {
        title: "Resep (BOM)",
        url: "/production/recipe",
        icon: FlaskConical,
        perm: PERMISSIONS.production.recipeRead,
      },
    ],
  },
  {
    label: "Prodev",
    items: [
      {
        title: "Proyeksi New Launching",
        url: "/prodev",
        keywords: ["prodev", "r&d", "new launching", "proyeksi", "produk baru"],
        icon: Rocket,
        perm: PERMISSIONS.prodev.read,
      },
    ],
  },
  {
    label: "Purchasing",
    keywords: ["po", "pembelian"],
    items: [
      {
        title: "Approval PO",
        url: "/purchase/po/approvals",
        icon: CheckCircle2,
        perm: anyPurchaseApprovePermission(),
      },

      // {
      //   title: "Laporan Selisih Terima",
      //   url: "/purchase/discrepancy",
      //   icon: ClipboardList,
      //   perm: [
      //     PERMISSIONS.purchase.fragranceRead,
      //     PERMISSIONS.purchase.importRead,
      //     PERMISSIONS.purchase.localRead,
      //   ],
      // },
      {
        title: "Pesanan Pembelian",
        url: "/purchase/po",
        keywords: ["po", "pembelian", "draf", "wo", "pesanan"],
        icon: ClipboardList,
        perm: [
          PERMISSIONS.purchase.fragranceRead,
          PERMISSIONS.purchase.importRead,
          PERMISSIONS.purchase.localRead,
        ],
      },
      {
        title: "PO Tracking",
        url: "/purchase/tracking",
        icon: Truck,
        keywords: ["tracking", "produksi", "pengiriman", "eta"],
        perm: PURCHASE_ORDER_READ_PERMISSIONS,
        allOf: TRACKING_REQUIRED_ALL,
      },
      {
        title: "PO Delivery",
        url: "/purchase/delivery",
        icon: PackageCheck,
        keywords: ["delivery","pengiriman", "kapal", "eta", "ata", "terlambat"],
        perm: PURCHASE_ORDER_READ_PERMISSIONS,
        allOf: TRACKING_REQUIRED_ALL,
      },
      {
        title: "Draft Logs",
        url: "/purchase/po/deleted-drafts",
        icon: Logs,
        perm: [
          PERMISSIONS.purchase.fragranceRead,
          PERMISSIONS.purchase.importRead,
          PERMISSIONS.purchase.localRead,
        ],
      },
    ],
  },
  {
    label: "QC Incoming",
    items: [
      {
        title: "Incoming",
        url: "/qc/incoming",
        icon: ClipboardCheck,
        perm: PERMISSIONS.qc.incomingRead,
      },
      {
        title: "Goods Issue & Pinjaman",
        url: "/qc/issue",
        icon: PackageSearch,
        perm: PERMISSIONS.qc.issueRead,
      },
      {
        title: "Penyerahan RM",
        url: "/qc/handover",
        icon: HandHelping,
        perm: PERMISSIONS.qc.handoverRead,
      },
      {
        title: "Standar Sampling",
        url: "/qc/sampling-standard",
        icon: ListChecks,
        perm: PERMISSIONS.qc.samplingStandardRead,
      },
    ],
  },
  {
    label: "Inventory",
    items: [
      {
        title: "Produk Jadi (FG)",
        keywords: ["barang jadi", "finished goods"],
        icon: Boxes,
        perm: [
          PERMISSIONS.inventory.fgRead,
          PERMISSIONS.inventory.fgStockRead,
        ],
        items: [
          {
            title: "Stok FG",
            url: "/inventory/fg/stock",
            icon: Warehouse,
            perm: PERMISSIONS.inventory.fgStockRead,
          },
          {
            title: "Summary Stok FG",
            url: "/inventory/fg/stock/summary",
            icon: TrendingUp,
            perm: PERMISSIONS.inventory.fgStockRead,
          },
        ],
      },
      {
        title: "Bahan Baku (RM)",
        keywords: ["raw material"],
        icon: Container,
        perm: [
          PERMISSIONS.inventory.rmRead,
          PERMISSIONS.inventory.rmStockRead,
        ],
        items: [
          {
            title: "Stok RM",
            url: "/inventory/rm/stock",
            icon: Warehouse,
            perm: PERMISSIONS.inventory.rmStockRead,
          },
          {
            title: "Summary Stok RM",
            url: "/inventory/rm/stock/summary",
            icon: TrendingUp,
            perm: PERMISSIONS.inventory.rmStockRead,
          },
        ],
      },
      // { label: "Monitoring" },
      // {
      //   title: "Stok FG",
      //   icon: Warehouse,
      //   perm: [PERMISSIONS.inventory.fgRead, PERMISSIONS.inventory.rmRead],
      //   items: [
      //     { label: "PRODUK JADI" },
      //     {
      //       title: "Stok FG",
      //       url: "/inventory/fg/stock",
      //       icon: Warehouse,
      //       perm: PERMISSIONS.inventory.fgRead,
      //     },
      //     {
      //       title: "Summary Stok FG",
      //       url: "/inventory/fg/stock/summary",
      //       icon: TrendingUp,
      //       perm: PERMISSIONS.inventory.fgRead,
      //     },
      //   ],
      // },
      // {
      //   title: "Stok RM",
      //   icon: Warehouse,
      //   perm: [PERMISSIONS.inventory.fgRead, PERMISSIONS.inventory.rmRead],
      //   items: [
      //     { label: "BAHAN BAKU" },
      //     {
      //       title: "Stok RM",
      //       url: "/inventory/rm/stock",
      //       icon: Warehouse,
      //       perm: PERMISSIONS.inventory.rmRead,
      //     },
      //     {
      //       title: "Summary Stok RM",
      //       url: "/inventory/rm/stock/summary",
      //       icon: TrendingUp,
      //       perm: PERMISSIONS.inventory.rmRead,
      //     },
      //   ],
      // },
      {
        title: "Issuance",
        icon: PackageMinus,
        perm: [
          PERMISSIONS.item.fgIssuanceRead,
          PERMISSIONS.item.rmIssuanceRead,
          PERMISSIONS.inventory.fgIssuanceRead,
          PERMISSIONS.inventory.rmIssuanceRead,
          PERMISSIONS.inventory.issuanceChannelManage,
        ],
        items: [
          // N7 (BR16): the two item issuance menus come first. The current menus stay "(Lama)" until the last slice.
          {
            title: "Finish Goods",
            keywords: ["barang jadi", "finished goods", "fg", "issuance item"],
            url: "/item/issuance/fg",
            icon: Boxes,
            perm: PERMISSIONS.item.fgIssuanceRead,
          },
          {
            title: "Raw Material",
            keywords: ["bahan baku", "rm", "issuance item"],
            url: "/item/issuance/rm",
            icon: Recycle,
            perm: PERMISSIONS.item.rmIssuanceRead,
            requiresRmIssuance: true,
          },
          {
            title: "Finished Good (Lama)",
            keywords: ["barang jadi", "finished goods", "fg"],
            url: "/inventory/issuance/fg",
            icon: Boxes,
            perm: PERMISSIONS.inventory.fgIssuanceRead,
          },
          {
            title: "Raw Material (Lama)",
            keywords: ["bahan baku", "rm"],
            url: "/inventory/issuance/rm",
            icon: Recycle,
            perm: PERMISSIONS.inventory.rmIssuanceRead,
            requiresRmIssuance: true,
          },
          {
            title: "Channel",
            url: "/inventory/issuance/channels",
            icon: RadioTower as LucideIcon,
            perm: PERMISSIONS.inventory.issuanceChannelManage,
          },
        ],
      },
    ],
  },
  {
    label: "Outlet and Sales",
    items: [
      {
        title: "Stok Outlet",
        url: "/outlet/stock",
        icon: PackageOpen,
        perm: PERMISSIONS.outlet.stockRead,
      },
      {
        title: "Stok Item Outlet",
        url: "/outlet/item-stock",
        icon: PackageCheck,
        perm: PERMISSIONS.outlet.itemStockRead,
      },
      {
        title: "Sales",
        icon: ShoppingBag,
        perm: [
          PERMISSIONS.outlet.salesRead,
          PERMISSIONS.outlet.salesUpload,
        ],
        items: [
          {
            title: "Sales Outlet",
            url: "/outlet/sales",
            icon: ClipboardList,
            perm: PERMISSIONS.outlet.salesRead,
          },
          {
            title: "Safety Stock Sales",
            url: "/outlet/sales/safety-stock",
            icon: PackageSearch,
            perm: PERMISSIONS.outlet.salesRead,
          },
          {
            title: "Upload Sales",
            url: "/outlet/sales/upload",
            icon: Upload,
            perm: PERMISSIONS.outlet.salesUpload,
          },
        ],
      },
      {
        title: "Barang Datang",
        icon: TruckElectric,
        perm: [
          PERMISSIONS.outlet.bardatRead,
          PERMISSIONS.outlet.bardatUpload,
        ],
        items: [
          {
            title: "Barang Datang (BARDAT)",
            url: "/outlet/bardat",
            icon: ClipboardList,
            perm: PERMISSIONS.outlet.bardatRead,
          },
          {
            title: "Upload BARDAT",
            url: "/outlet/bardat/upload",
            icon: Upload,
            perm: PERMISSIONS.outlet.bardatUpload,
          },
        ],
      },
    ],
  },
  // Own-account pages (Profil Saya, Daftar Alamat) live in the profile menu
  // (`account-menu-items.tsx`), not in a sidebar group (DS-L06).
  {
    label: "Administrasi",
    items: [
      // Flamboyan account admin (`/api/app/users`) — per-route requirePerm
      // since 2026-07-15; the list page needs `user:read`.
      {
        title: "Manajemen User",
        url: "/user",
        icon: Users,
        perm: PERMISSIONS.user.read,
        orActAsStart: true,
      },
      {
        title: "Struktur Organisasi",
        url: "/settings",
        icon: ShieldCheck,
        perm: SYSTEM_ADMIN_PERMS,
      },
      {
        title: "Pengaturan System",
        url: "/system-settings",
        keywords: ["pengaturan", "system", "approval"],
        icon: SlidersHorizontal,
        perm: PERMISSIONS.system.settingsManage,
      },
      {
        title: "Integrasi API",
        url: "/integration-client",
        icon: PlugZap,
        perm: PERMISSIONS.system.integrationRead,
      },
      {
        title: "Log Aktivitas",
        url: "/activity-log",
        icon: History,
        perm: PERMISSIONS.activityLog.read,
      },
      // The old api-erp IAM section (Akun User / Role / Permission / Audit Log,
      // `/iam/*`) was removed: flamboyan is now the sole backend and implements
      // none of those endpoints (all 404). Its live equivalents are Manajemen
      // User (`/user`) and Log Aktivitas (`/activity-log`) above.
    ],
  },
];

const BLOCKED_SUBMODULES = new Set([
  "stocks",
  "stock",
  "movement",
  "stock-locations",
  "import",
  "type",
  "size",
  // "General" (/suppliers) inside the Suppliers group must not stay active on
  // its /fragrance child — that child has its own "Fragrance" nav item.
  "fragrance",
  "categories",
  "units",
  "summary",
  "rekap",
  "analytics",
  "display",
  "percentages",
  // "Forecast FG" (/forecast) inside the Forecast group must not stay
  // active on its /settings child — that child has its own "Pengaturan" nav item.
  "settings",
  // "Forecast FG" (/forecast) inside the Forecast group must not stay
  // active on its /rm child — that child has its own "Forecast RM" nav item.
  "rm",
  // "Forecast FG" (/forecast) inside the Forecast group must not stay
  // active on its /recipe child — that child has its own "Resep (BOM)" nav item.
  "recipe",
  // "Forecast FG" (/forecast) inside the Forecast group must not stay
  // active on its /others child — that child has its own "Forecast Others" nav item.
  "others",
  // "Forecast FG" (/forecast) inside the Forecast group must not stay
  // active on its /discontinue child — that child has its own "Discontinue" nav item.
  "discontinue",
  // "Forecast FG" (/forecast) inside the Forecast group must not stay
  // active on its /sales-analytics child — that child has its own "Sales Analytics" nav item.
  "sales-analytics",
  // "Daftar Outlet" (/outlet) must not stay active on the Sales/BARDAT upload
  // child routes — each upload has its own nav item.
  "sales",
  "bardat",
  // "Pesanan Pembelian" (/purchase/po) must not stay active on the approval inbox
  // or the draft history: each has its own nav item.
  "approvals",
  "deleted-drafts",
  // "Daftar Gudang" (/warehouse) must not stay active on its /transfer and /stock-opname children.
  // Its /stock child is covered by the "stock" entry above.
  "transfer",
  "stock-opname",
]);

export function isPathActive(pathname: string, target: string) {
  if (
    (target === "/outlet/sales" || target === "/outlet/bardat") &&
    pathname.startsWith(target + "/upload")
  )
    return false;
  if (
    target === "/outlet/sales" &&
    pathname.startsWith("/outlet/sales/safety-stock")
  )
    return false;
  if (target === "/") return pathname === "/";
  if (pathname === target) return true;
  if (pathname.startsWith(target + "?")) return true;

  if (pathname.startsWith(target + "/")) {
    const segment = pathname.slice(target.length + 1).split("/")[0];
    return !BLOCKED_SUBMODULES.has(segment);
  }

  return false;
}

/** True when the location is the redirect target that `activeOn` names. */
export function isActiveOnTarget(item: SidebarItemConfig, pathname: string, search: unknown): boolean {
  return item.activeOn !== undefined && pathname === item.activeOn.path && item.activeOn.search(search);
}

/** Active state of a leaf link: its path (plus `match` and the RM group), or its `activeOn` target. */
export function isSidebarLeafActive(item: SidebarItemConfig, pathname: string, search: unknown): boolean {
  if (!item.url) return false;
  if (isActiveOnTarget(item, pathname, search)) return true;
  const pathActive =
    isPathActive(pathname, item.url) ||
    (item.match?.some((m) => isPathActive(pathname, m)) ?? false);
  return pathActive && (item.rmPlanningGroup === undefined || rmPlanningGroupActive(search, item.rmPlanningGroup));
}

/** Predicate supplied by the caller (wraps `usePermissions().hasAny`). */
export type PermPredicate = (perm: PermissionKey | PermissionKey[]) => boolean;

export interface SidebarFilterOptions {
  /** `can_start` of the act-as status: opens items marked `orActAsStart`. */
  canStartActAs?: boolean;
  /** True when the caller holds a scoped key of `base`: opens items marked `orScoped`. */
  holdsScoped?: (base: ScopedKeyBase) => boolean;
  /** `account.features.rm_issuance_enabled` of `/api/auth/me`: opens items marked `requiresRmIssuance`. Missing means false. */
  rmIssuanceEnabled?: boolean;
}

function isItemAllowed(item: SidebarItemConfig, can: PermPredicate, options: SidebarFilterOptions): boolean {
  if (item.requiresRmIssuance === true && options.rmIssuanceEnabled !== true) return false;
  return (
    (item.perm === undefined ||
      can(item.perm) ||
      (item.orActAsStart === true && options.canStartActAs === true) ||
      (item.orScoped !== undefined && options.holdsScoped?.(item.orScoped) === true)) &&
    (item.allOf === undefined || item.allOf.every((key) => can(key)))
  );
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
const TEMPORARY_RM_URL = "/forecast/rm-tmp";

/** While FG Forecast is active, a group with an RM master child reads "Rekomendasi"; the Sementara one stays distinct. */
function recommendationGroupTitle(group: SidebarItemConfig): string | undefined {
  const master = group.items?.find((child) => child.rmPlanningGroup === "ALL");
  if (!master) return group.title;
  return master.url === TEMPORARY_RM_URL ? "Rekomendasi Sementara" : "Rekomendasi";
}

export function filterSidebarItems(
  items: SidebarItemConfig[],
  can: PermPredicate,
  fgForecastActive = false,
  options: SidebarFilterOptions = {},
): SidebarItemConfig[] {
  const kept: SidebarItemConfig[] = [];

  for (const item of items) {
    if (item.label) {
      kept.push(item);
      continue;
    }
    if (!isItemAllowed(item, can, options)) continue;
    if (fgForecastActive && item.rmPlanningGroup === "ALL") continue;

    if (item.items?.length) {
      const children = filterSidebarItems(item.items, can, fgForecastActive, options);
      if (children.some((c) => c.url || c.items?.length)) {
        kept.push({
          ...item,
          title: fgForecastActive ? recommendationGroupTitle(item) : item.title,
          items: children,
        });
      }
      continue;
    }
    kept.push(item);
  }

  return pruneOrphanLabels(kept);
}

export const APPROVAL_INBOX_URL = "/purchase/po/approvals";

/**
 * Approval inbox visibility (UX only, BR14). The dedicated entry shows only after the settings read confirms that
 * approval is active. While the read loads or fails, and while approval is off, it stays hidden: the pending
 * filter of the main PO list still reaches every pending PO. A pending count above zero is the item badge;
 * `pendingCount` is `null` while the count loads or failed, and then the item has no badge.
 */
export function applyApprovalInbox(
  groups: SidebarGroupConfig[],
  state: { approvalActive: boolean; pendingCount: number | null },
): SidebarGroupConfig[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.flatMap((item) => {
        if (item.url !== APPROVAL_INBOX_URL) return [item];
        if (!state.approvalActive) return [];
        return [state.pendingCount !== null && state.pendingCount > 0 ? { ...item, badge: state.pendingCount } : item];
      }),
    }))
    .filter((group) => group.items.some((i) => i.url || i.items?.length));
}

const WAREHOUSE_TRANSFER_URL = "/warehouse/transfer";
const WAREHOUSE_STOCK_OPNAME_URL = "/warehouse/stock-opname";

/** Counts of "Perlu Tindakan Saya" (BR17). `null` means no value: loading, failed, or no read key. */
export interface MyTasksBadgeCounts {
  transfer: number | null;
  opname: number | null;
}

/**
 * Badges of "Transfer Stok" and "Stock Opname" (BR17, AC22). A count above zero is the badge.
 * Zero, `null`, and every other item stay unchanged. The PO inbox badge uses `applyApprovalInbox`.
 */
export function applyMyTasksBadges(groups: SidebarGroupConfig[], counts: MyTasksBadgeCounts): SidebarGroupConfig[] {
  const countFor = (item: SidebarItemConfig): number | null => {
    if (item.url === WAREHOUSE_TRANSFER_URL) return counts.transfer;
    if (item.url === WAREHOUSE_STOCK_OPNAME_URL) return counts.opname;
    return null;
  };
  const withBadge = (item: SidebarItemConfig): SidebarItemConfig => {
    const count = countFor(item);
    const badged = count !== null && count > 0 ? { ...item, badge: count } : item;
    return badged.items ? { ...badged, items: badged.items.map(withBadge) } : badged;
  };
  return groups.map((group) => ({ ...group, items: group.items.map(withBadge) }));
}

/** Apply `filterSidebarItems` across every group, dropping any that empty out. */
export function filterSidebarGroups(
  groups: SidebarGroupConfig[],
  can: PermPredicate,
  fgForecastActive = false,
  options: SidebarFilterOptions = {},
): SidebarGroupConfig[] {
  return groups
    .map((group) => ({
      ...group,
      items: filterSidebarItems(group.items, can, fgForecastActive, options),
    }))
    .filter((group) => group.items.some((i) => i.url || i.items?.length));
}
