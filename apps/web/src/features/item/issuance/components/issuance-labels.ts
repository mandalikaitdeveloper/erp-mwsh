import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { PERMISSIONS } from "@/shared/permissions";
import type { ItemIssuanceType } from "../issuance.service";

export interface IssuancePeriod {
  year: number;
  month: number;
}

export const ISSUANCE_TITLE: Record<ItemIssuanceType, string> = {
  fg: "Issuance Finish Goods",
  rm: "Issuance Raw Material",
};

/** The permission keys of each type (BR14). The routes and the menus use the same keys. */
export const ISSUANCE_PERMS = {
  fg: {
    read: PERMISSIONS.item.fgIssuanceRead,
    write: PERMISSIONS.item.fgIssuanceWrite,
    lock: PERMISSIONS.item.fgIssuanceLock,
    export: PERMISSIONS.item.fgIssuanceExport,
    import: PERMISSIONS.item.fgIssuanceImport,
  },
  rm: {
    read: PERMISSIONS.item.rmIssuanceRead,
    write: PERMISSIONS.item.rmIssuanceWrite,
    lock: PERMISSIONS.item.rmIssuanceLock,
    export: PERMISSIONS.item.rmIssuanceExport,
    import: PERMISSIONS.item.rmIssuanceImport,
  },
} as const;

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
] as const;
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

/** "Oktober 2026" */
export const periodLabel = ({ year, month }: IssuancePeriod) => `${MONTH_NAMES[month - 1] ?? month} ${year}`;
/** "Okt/26" */
export const periodShortLabel = ({ year, month }: IssuancePeriod) => `${MONTH_SHORT[month - 1] ?? month}/${String(year).slice(-2)}`;

const LIST_RANGE_MONTHS = 7;
const toIndex = ({ year, month }: IssuancePeriod) => year * 12 + month - 1;
const fromIndex = (index: number): IssuancePeriod => ({ year: Math.floor(index / 12), month: (index % 12) + 1 });

/** The default range of the list: 7 months that end at the latest closed period (BR10). The server applies the same range. */
export function defaultListRange(): { start: IssuancePeriod; end: IssuancePeriod } {
  const end = latestClosedPeriod();
  return { start: fromIndex(toIndex(end) - (LIST_RANGE_MONTHS - 1)), end };
}

/** The import page route of each type (T17). */
export const ISSUANCE_IMPORT_PATH = {
  fg: "/item/issuance/fg/import",
  rm: "/item/issuance/rm/import",
} as const;

/** The default list state: a link to a list route sets each key, as the tabs do (an empty `sortBy` would not parse). */
export const ISSUANCE_LIST_SEARCH = { page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" } as const;

/** The "Semua Channel" option of a channel select. No channel code can take it: channel codes are user data (BR6, BR7). */
export const ALL_CHANNELS_VALUE = "__all__";

/** An issuance quantity: whole for FG, up to 2 decimals for RM (BR5). Locale id-ID. */
export function formatIssuanceQty(type: ItemIssuanceType, value: number): string {
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: type === "rm" ? 2 : 0,
  }).format(value);
}
