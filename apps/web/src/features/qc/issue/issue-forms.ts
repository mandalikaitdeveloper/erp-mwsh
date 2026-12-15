import type {
  QCIssueEventItemInputDTO,
  QCIssueItemInputDTO,
  QCIssueSourceConditionDTO,
  ResponseQCIssueDTO,
} from "@erp/shared/qc/issue/issue.schema";
import { formatQuantity } from "@/lib/utils";
import { keepRows } from "../qc-form";

// Form rows of the issue dialogs. Number inputs give null when blank.
export type IssueRow = { lot_slug: string; expected_lot_version: number; source_condition: QCIssueSourceConditionDTO; qty: number | null };
export type EventRow = { issue_item_slug: string; expected_lot_version: number; qty: number | null };

/**
 * A goods issue of an item lot takes the remaining GOOD only (BR33, BR39, AC43). Null when the quantity fits, else the
 * message for the field. UX only: the API answers 400 STOCK_INSUFFICIENT under lock.
 */
export function issueGoodCapMessage(remainingGood: number, quantity: number | null, lineUnit: string | null): string | null {
  if (quantity === null || quantity <= remainingGood) return null;
  return `Jumlah melebihi sisa GOOD lot (${formatQuantity(remainingGood)}${lineUnit ? ` ${lineUnit}` : ""})`;
}

const filled = (value: number | null): value is number => value !== null && value !== 0;

export const buildIssueItems = (rows: readonly IssueRow[]) =>
  keepRows(rows, (row) => filled(row.qty), (row): QCIssueItemInputDTO => ({
    lot_slug: row.lot_slug,
    expected_lot_version: row.expected_lot_version,
    source_condition: row.source_condition,
    qty: row.qty ?? 0,
  }));

// Return and settlement rows (LOAN only) become event_items.
export const buildEventItems = (rows: readonly EventRow[]) =>
  keepRows(rows, (row) => filled(row.qty), (row): QCIssueEventItemInputDTO => ({
    issue_item_slug: row.issue_item_slug,
    expected_lot_version: row.expected_lot_version,
    qty: row.qty ?? 0,
  }));

type ReleaseLine = Pick<NonNullable<ResponseQCIssueDTO["items"]>[number], "returned_qty" | "released_qty">;

/** Returned − released of one issue line, in the line unit: the maximum of a release (BR48). UX only; the API checks under lock. */
export const releasableQty = (line: ReleaseLine): number => Math.max(0, Math.round((line.returned_qty - (line.released_qty ?? 0)) * 100) / 100);

/** "Lepas ke Good" shows on a LOAN line with a returned quantity not released yet, while the issue is not reversed (BR48). */
export const canReleaseLine = (issue: Pick<ResponseQCIssueDTO, "type" | "status">, line: ReleaseLine): boolean =>
  issue.type === "LOAN" && issue.status !== "REVERSED" && releasableQty(line) > 0;

/** Null when the quantity fits the maximum, else the message for the field. */
export function releaseCapMessage(maximum: number, quantity: number | null, lineUnit: string | null): string | null {
  if (quantity === null || quantity <= maximum) return null;
  return `Jumlah melebihi sisa yang dapat dilepas (${formatQuantity(maximum)}${lineUnit ? ` ${lineUnit}` : ""})`;
}

// A loan is not settled when its due date passes; it only shows as overdue until a return or settlement.
export const loanOverdue = (
  issue: Pick<ResponseQCIssueDTO, "type" | "due_date"> & { outstanding_qty: number },
  today: string,
): boolean => issue.type === "LOAN" && issue.due_date !== null && issue.outstanding_qty > 0 && issue.due_date < today;
