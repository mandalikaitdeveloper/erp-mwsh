import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { LOT_QUALITY_STATUS } from "../../components/qc-labels";
import { QCStatusBadge, qty } from "../../components/qc-ui";
import { isCountableLot } from "../incoming-count-forms";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

const undecided = (lot: Lot, uom: string | null) => `Belum diputuskan ${qty(lot.hold_qty, uom)}`;

/**
 * The status of one lot, and what still waits. Without a status it names the next work (BR50: only an open HOLD is "HOLD").
 * `direct` changes no text any more. T36 removes it from the lot table.
 */
export function IncomingLotStatus({ lot, uom }: { lot: Lot; uom: string | null; direct?: boolean }) {
  if (lot.quality_status) {
    const status = LOT_QUALITY_STATUS[lot.quality_status];
    return (
      <>
        <QCStatusBadge label={status.label} tone={status.tone} />
        {lot.hold_qty > 0 && <span className="block text-xs text-muted-foreground">{undecided(lot, uom)}</span>}
        {lot.outstanding_loan_qty > 0 && <span className="block text-xs text-muted-foreground">Menunggu pinjaman</span>}
      </>
    );
  }
  if (isCountableLot(lot)) return <QCStatusBadge label="Belum dihitung" tone="neutral" />;
  if (lot.counted_at === null) return <QCStatusBadge label="Penerimaan dikoreksi" tone="neutral" />;
  if (lot.hold_qty > 0) return <QCStatusBadge label={undecided(lot, uom)} tone="warning" />;
  if (lot.outstanding_loan_qty > 0) return <QCStatusBadge label="Menunggu pinjaman" tone="info" />;
  return <QCStatusBadge label="Selesai diperiksa" tone="success" />;
}
