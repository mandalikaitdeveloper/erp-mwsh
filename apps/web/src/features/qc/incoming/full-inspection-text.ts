import type { QCFullInspectionCheckDTO } from "@erp/shared/enums";
import { FULL_INSPECTION_NAME } from "@/features/qc/components/qc-labels";
import { formatAuditTime } from "@/features/qc/qc-format";
import type { IncomingLot } from "./incoming-decision-forms";

/** The order of a full inspection on a HOLD. A check from before the change has none (full-inspection AC21). */
type Order = IncomingLot["decisions"][number]["full_inspection"];

/** "Sortir 100%" or "Hitung 100%" when QC chose it in the check. A move is not an action of the check, so its BA line stays empty (AC16). */
export const checkAction = (order: Order, check: QCFullInspectionCheckDTO): string | null => (order?.at_check ? FULL_INSPECTION_NAME[check] : null);

/** The later move of a HOLD, with its account, its time, and its reason (AC16). */
export const moveText = (order: Order, check: QCFullInspectionCheckDTO): string | null =>
  order && !order.at_check
    ? [`Dipindahkan ke ${FULL_INSPECTION_NAME[check]}`, order.created_by, formatAuditTime(order.created_at), order.reason && `Alasan: ${order.reason}`].filter(Boolean).join(" · ")
    : null;
