import type { RMStockConditionDTO } from "@erp/shared/enums";
import type { QCIssueEventItemInputDTO, QCIssueItemInputDTO, ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { keepRows } from "../qc-form";

// Form rows of the issue dialogs. Number inputs give null when blank.
export type IssueRow = { lot_slug: string; expected_lot_version: number; source_condition: RMStockConditionDTO; qty: number | null };
export type EventRow = { issue_item_slug: string; expected_lot_version: number; qty: number | null };

type LotBalance = { hold_qty: number; free_good_qty: number; reject_qty: number };

// Quantity of one lot condition that a new issue can take. GOOD held by a handover document is not free.
// The API rechecks the balance under lock.
export const issueLotAvailable = (lot: LotBalance, condition: RMStockConditionDTO): number =>
  condition === "GOOD" ? lot.free_good_qty : condition === "HOLD" ? lot.hold_qty : lot.reject_qty;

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

// A loan is not settled when its due date passes; it only shows as overdue until a return or settlement.
export const loanOverdue = (
  issue: Pick<ResponseQCIssueDTO, "type" | "due_date"> & { outstanding_qty: number },
  today: string,
): boolean => issue.type === "LOAN" && issue.due_date !== null && issue.outstanding_qty > 0 && issue.due_date < today;
