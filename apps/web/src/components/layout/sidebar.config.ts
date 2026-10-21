import {
  Home,
  Settings,
  Boxes,
  Warehouse,
  Recycle,
  Database,
  FlaskConical,
  TruckElectric,
  Store,
  History,
  MapPin,
  User,
  ClipboardList,
  PackageSearch,
  FileEdit,
  TrendingUp,
  TrendingUpDown,
  Users,
  Upload,
  RadioTower,
  ShieldCheck,
  PlugZap,
  ShoppingCart,
  BookOpen,
  CheckCircle2,
  type LucideIcon,
  Logs,
  Receipt,
  FileText,
} from "lucide-react";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { anyPurchaseApprovePermission } from "@/features/purchase/po/po-permissions";
import { RBAC_READ_PERMISSIONS } from "@/features/rbac/rbac-access";
import type { RmNavigationGroup } from "@/features/forecast/rm/planning-navigation";

/** Opens /settings (Struktur Organisasi). Same keys as BE READ_ANY (spec §8). */
export const SYSTEM_ADMIN_PERMS: PermissionKey[] = [...RBAC_READ_PERMISSIONS];

export type SidebarItemConfig = {
  title?: string;
  /** Section divider label rendered as an uppercase heading, not a link. */
  label?: string;
  url?: string;
  rmPlanningGroup?: RmNavigationGroup;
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
  /** Every listed permission is required in addition to the existing any-of `perm` gate. */
  allOf?: readonly PermissionKey[];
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
        title: "Gudang",
        url: "/warehouse",
        icon: Warehouse,
        perm: PERMISSIONS.warehouse.read,
      },
      {
        title: "Toko / Outlet",
        icon: Store,
        // Branch shows for any outlet permission; the children do not
        // require the master outlet:read key (per spec).
        perm: [
          PERMISSIONS.outlet.read,
          PERMISSIONS.outlet.salesRead,
          PERMISSIONS.outlet.bardatRead,
          PERMISSIONS.outlet.salesUpload,
          PERMISSIONS.outlet.bardatUpload,
          PERMISSIONS.outlet.stockRead,
        ],
        items: [
          {
            title: "Daftar Outlet",
            url: "/outlet",
            icon: Store,
            perm: PERMISSIONS.outlet.read,
          },
          {
            title: "Stok Outlet",
            url: "/outlet/stock",
            icon: Boxes,
            perm: PERMISSIONS.outlet.stockRead,
          },
          {
            title: "Sales",
            icon: TrendingUp,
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
      {
        title: "Daftar Produk",
        url: "/inventory/fg",
        icon: ClipboardList,
        perm: PERMISSIONS.inventory.fgRead,
      },
      {
        title: "Daftar RM",
        url: "/inventory/rm",
        icon: Recycle,
        perm: PERMISSIONS.inventory.rmRead,
      },
    ],
  },
  {
    label: "Inventory",
    items: [
      {
        title: "Inventory",
        icon: Boxes,
        // Real registry keys only — the legacy inventory:view key never
        // existed in the BE registry, so gating on it hid this group
        // from users who actually hold fg/rm read access.
        perm: [
          PERMISSIONS.inventory.fgRead,
          PERMISSIONS.inventory.rmRead,
          PERMISSIONS.inventory.fgStockRead,
          PERMISSIONS.inventory.rmStockRead,
          PERMISSIONS.inventory.fgIssuanceRead,
          PERMISSIONS.inventory.rmIssuanceRead,
          PERMISSIONS.inventory.issuanceChannelManage,
        ],
        items: [
          {
            title: "Produk Jadi (FG)",
            icon: Boxes,
            perm: [
              PERMISSIONS.inventory.fgRead,
              PERMISSIONS.inventory.fgStockRead,
            ],
            items: [
              { label: "Monitoring" },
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
              {
                title: "Import Stok FG",
                url: "/inventory/fg/stock/import",
                icon: Upload,
                perm: PERMISSIONS.inventory.fgStockWrite,
              },
            ],
          },
          {
            title: "Bahan Baku (RM)",
            icon: Recycle,
            perm: [
              PERMISSIONS.inventory.rmRead,
              PERMISSIONS.inventory.rmStockRead,
            ],
            items: [
              { label: "BAHAN BAKU" },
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
              {
                title: "Import Stok RM",
                url: "/inventory/rm/stock/import",
                icon: Upload,
                perm: PERMISSIONS.inventory.rmStockWrite,
              },
            ],
          },
          {
            title: "Satuan UOM",
            url: "/master/unit",
            icon: Database,
            perm: PERMISSIONS.master.unitRead,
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
          //     {
          //       title: "Import Stok FG",
          //       url: "/inventory/fg/stock/import",
          //       icon: Upload,
          //       perm: PERMISSIONS.inventory.fgWrite,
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
          //     {
          //       title: "Import Stok RM",
          //       url: "/inventory/rm/stock/import",
          //       icon: Upload,
          //       perm: PERMISSIONS.inventory.rmWrite,
          //     },
          //   ],
          // },
          {
            title: "Issuance",
            icon: ClipboardList,
            perm: [
              PERMISSIONS.inventory.fgIssuanceRead,
              PERMISSIONS.inventory.rmIssuanceRead,
              PERMISSIONS.inventory.issuanceChannelManage,
            ],
            items: [
              {
                title: "Finished Good",
                url: "/inventory/issuance/fg",
                icon: Boxes,
                perm: PERMISSIONS.inventory.fgIssuanceRead,
              },
              {
                title: "Raw Material",
                url: "/inventory/issuance/rm",
                icon: Recycle,
                perm: PERMISSIONS.inventory.rmIssuanceRead,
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
    ],
  },
  {
    label: "PPIC",
    items: [
      {
        title: "Forecast",
        icon: TrendingUp,
        perm: [
          PERMISSIONS.forecast.read,
          PERMISSIONS.forecastRm.read,
          PERMISSIONS.forecastRecipe.read,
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
          // {
          //   title: "Forecast RM",
          //   url: "/forecast/rm",
          //   icon: TrendingUpDown,
          //   perm: PERMISSIONS.forecastRm.read,
          // },
          {
            title: "Resep (BOM)",
            url: "/forecast/recipe",
            icon: FlaskConical,
            perm: PERMISSIONS.forecastRecipe.read,
          },
        ],
      },

      {
        title: "Forecast RM",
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
    ],
  },
  {
    label: "Purchasing",
    items: [
      {
        title: "Suppliers",
        icon: TruckElectric,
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
        title: "Purchase",
        icon: ShoppingCart,
        perm: [
          PERMISSIONS.purchase.fragranceRead,
          PERMISSIONS.purchase.importRead,
          PERMISSIONS.purchase.localRead,
          ...anyPurchaseApprovePermission(),
          // Accounting may manage charge categories without any PO permission.
          PERMISSIONS.master.chargeCategoryRead,
        ],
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
            title: "Purchase Draft",
            icon: FileEdit,
            perm: [
              PERMISSIONS.purchase.fragranceRead,
              PERMISSIONS.purchase.importRead,
              PERMISSIONS.purchase.localRead,
            ],
            items: [
              {
                title: "Fragrance",
                url: "/purchase/draft/fragrance",
                icon: FlaskConical,
                perm: PERMISSIONS.purchase.fragranceRead,
              },
              {
                title: "Import",
                url: "/purchase/draft/import",
                icon: TruckElectric,
                perm: PERMISSIONS.purchase.importRead,
              },
              {
                title: "Local",
                url: "/purchase/draft/local",
                icon: Store,
                perm: PERMISSIONS.purchase.localRead,
              },
            ],
          },
          {
            title: "Purchase Order",
            icon: ClipboardList,
            perm: [
              PERMISSIONS.purchase.fragranceRead,
              PERMISSIONS.purchase.importRead,
              PERMISSIONS.purchase.localRead,
            ],
            items: [
              {
                title: "Fragrance",
                url: "/purchase/po/fragrance",
                icon: FlaskConical,
                perm: PERMISSIONS.purchase.fragranceRead,
              },
              {
                title: "Import",
                url: "/purchase/po/import",
                icon: TruckElectric,
                perm: PERMISSIONS.purchase.importRead,
              },
              {
                title: "Local",
                url: "/purchase/po/local",
                icon: Store,
                perm: PERMISSIONS.purchase.localRead,
              },
            ],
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
          {
            title: "Jenis Biaya PO",
            url: "/master/charge-category",
            icon: Receipt,
            perm: PERMISSIONS.master.chargeCategoryRead,
          },
          {
            title: "Panduan Purchase",
            url: "/purchase/docs",
            icon: BookOpen,
            perm: [
              PERMISSIONS.purchase.fragranceRead,
              PERMISSIONS.purchase.importRead,
              PERMISSIONS.purchase.localRead,
            ],
          },
        ],
      },
      {
        title: "QC",
        icon: CheckCircle2,
        perm: [
          PERMISSIONS.qc.incomingRead,
          PERMISSIONS.qc.issueRead,
          PERMISSIONS.qc.handoverRead,
        ],
        items: [
          {
            title: "Incoming",
            url: "/qc/incoming",
            icon: TruckElectric,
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
            icon: Warehouse,
            perm: PERMISSIONS.qc.handoverRead,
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
    ],
  },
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
      },
      {
        title: "Struktur Organisasi",
        url: "/settings",
        icon: ShieldCheck,
        perm: SYSTEM_ADMIN_PERMS,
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
  {
    label: "Pengaturan",
    items: [
      {
        title: "Pengaturan Forecast",
        url: "/forecast/settings",
        icon: Settings,
        perm: PERMISSIONS.forecast.read,
      },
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
  // "Daftar Outlet" (/outlet) must not stay active on the Sales/BARDAT upload
  // child routes — each upload has its own nav item.
  "sales",
  "bardat",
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

/** Predicate supplied by the caller (wraps `usePermissions().hasAny`). */
export type PermPredicate = (perm: PermissionKey | PermissionKey[]) => boolean;

function isItemAllowed(item: SidebarItemConfig, can: PermPredicate): boolean {
  return (
    (item.perm === undefined || can(item.perm)) &&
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
export function filterSidebarItems(
  items: SidebarItemConfig[],
  can: PermPredicate,
  fgForecastActive = false,
): SidebarItemConfig[] {
  const kept: SidebarItemConfig[] = [];

  for (const item of items) {
    if (item.label) {
      kept.push(item);
      continue;
    }
    if (!isItemAllowed(item, can)) continue;
    if (fgForecastActive && item.rmPlanningGroup === "ALL") continue;

    if (item.items?.length) {
      const children = filterSidebarItems(item.items, can, fgForecastActive);
      if (children.some((c) => c.url || c.items?.length)) {
        kept.push({
          ...item,
          title:
            fgForecastActive &&
            item.items.some((child) => child.rmPlanningGroup === "ALL")
              ? "Rekomendasi"
              : item.title,
          items: children,
        });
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
  fgForecastActive = false,
): SidebarGroupConfig[] {
  return groups
    .map((group) => ({
      ...group,
      items: filterSidebarItems(group.items, can, fgForecastActive),
    }))
    .filter((group) => group.items.some((i) => i.url || i.items?.length));
}
