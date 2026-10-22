import type { QCHandoverStatusDTO } from "@erp/shared/enums";
import type { QCHandoverItemInputDTO, ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { keepRows } from "../qc-form";

export type HandoverItemRow = { lot_slug: string; expected_lot_version: number; qty: number | null };
export type HandoverActor = { id: string; email: string };
export type HandoverActions = {
  edit: boolean;
  submit: boolean;
  approveQc: boolean;
  approveRm: boolean;
  reject: boolean;
  receive: boolean;
  cancel: boolean;
  reverse: boolean;
  print: boolean;
};

// Statuses the API can revise or cancel; a revision returns the document to DRAFT.
const REVISABLE: readonly QCHandoverStatusDTO[] = ["DRAFT", "PENDING_QC_APPROVAL", "PENDING_RM_APPROVAL", "APPROVED", "REJECTED"];

// UI gates for the handover actions. They hide what the API will refuse; the API stays the authority
// for the maker-checker rule, the stage order, and the different actors of the two stages (QC-16).
export function handoverActions(
  handover: Pick<ResponseQCHandoverDTO, "status" | "pending_stage" | "created_by" | "revision" | "approvals">,
  actor: HandoverActor,
  has: (key: PermissionKey) => boolean,
): HandoverActions {
  const isCreator = handover.created_by.toLowerCase() === actor.email.toLowerCase();
  const qcApprover = (handover.approvals ?? []).find(
    (approval) => approval.effective && approval.stage === "QC" && approval.decision === "APPROVED" && approval.revision === handover.revision,
  );
  const stageKey = handover.pending_stage === "QC" ? PERMISSIONS.qc.handoverApproveQc : PERMISSIONS.qc.handoverApproveRm;
  const atStage = handover.pending_stage !== null && !isCreator && has(stageKey);
  const revisable = REVISABLE.includes(handover.status);
  return {
    edit: revisable && has(PERMISSIONS.qc.handoverWrite),
    submit: handover.status === "DRAFT" && has(PERMISSIONS.qc.handoverSubmit),
    approveQc: handover.status === "PENDING_QC_APPROVAL" && handover.pending_stage === "QC" && atStage,
    approveRm: handover.status === "PENDING_RM_APPROVAL" && handover.pending_stage === "RM" && atStage && qcApprover?.actor.id !== actor.id,
    reject: atStage,
    receive: handover.status === "APPROVED" && has(PERMISSIONS.qc.handoverReceive),
    cancel: revisable && has(PERMISSIONS.qc.handoverCancel),
    reverse: handover.status === "RECEIVED" && has(PERMISSIONS.qc.handoverReverse),
    print: has(PERMISSIONS.qc.handoverRead) && has(PERMISSIONS.qc.handoverPrint),
  };
}

// One QC source warehouse and one RM destination per document (contract §9); null when the lots differ.
export function handoverRoute(
  rows: ReadonlyArray<{ source_warehouse_slug: string; destination_warehouse_slug: string }>,
): { source: string; destination: string } | null {
  const [first] = rows;
  if (!first) return null;
  const same = rows.every((row) => row.source_warehouse_slug === first.source_warehouse_slug && row.destination_warehouse_slug === first.destination_warehouse_slug);
  return same ? { source: first.source_warehouse_slug, destination: first.destination_warehouse_slug } : null;
}

export const buildHandoverItems = (rows: readonly HandoverItemRow[]) =>
  keepRows(rows, (row) => row.qty !== null && row.qty !== 0, (row): QCHandoverItemInputDTO => ({
    lot_slug: row.lot_slug,
    expected_lot_version: row.expected_lot_version,
    qty: row.qty ?? 0,
  }));

// README handover-to-fg BR6: a lot that becomes FG takes whole quantities; returns the row indexes that break it.
export const fractionalFgRows = (rows: ReadonlyArray<{ qty: number | null; fg: unknown }>): number[] =>
  rows.flatMap((row, index) => (row.fg && row.qty !== null && !Number.isInteger(row.qty) ? [index] : []));

// What the RM officer checks against the physical goods (QC-18): the revision, the destination, and each lot
// with its quantity. A physical confirmation applies only to this value. The document version and the lot
// versions are not part of it: they change without a change to the goods.
export function handoverReceiptCheck(handover: Pick<ResponseQCHandoverDTO, "revision" | "destination_warehouse" | "items">): string {
  return JSON.stringify([
    handover.revision,
    handover.destination_warehouse.slug,
    (handover.items ?? []).map((item) => [item.lot.slug, item.qty]),
  ]);
}
