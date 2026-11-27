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

/**
 * The import page route. The route file comes with the import task, so its path is not in the router types yet.
 * The cast goes with that task.
 */
export const ISSUANCE_IMPORT_PATH = {
  fg: "/item/issuance/fg/import" as never,
  rm: "/item/issuance/rm/import" as never,
} as const;
