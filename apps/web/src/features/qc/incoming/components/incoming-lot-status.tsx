import { lotStage } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { LOT_QUALITY_STATUS } from "../../components/qc-labels";
import { QCStatusBadge } from "../../components/qc-ui";
import { qty } from "../../qc-format";
import { isCountableLot } from "../incoming-count-forms";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

const undecided = (lot: Lot, uom: string | null) => `Belum diputuskan ${qty(lot.hold_qty, uom)}`;

/** The status of one lot, and what still waits. Without a status it names the next work (BR50: only an open HOLD is "HOLD"). */
export function IncomingLotStatus({ lot, uom }: { lot: Lot; uom: string | null }) {
  const stage = lotStage(lot);
  // Checked before the quality status: a partly decided lot of the earlier flow can wait for its final decision too.
  if (stage === "FINAL") {
    return (
      <>
        <QCStatusBadge label="Menunggu keputusan akhir" tone="info" />
        <span className="block text-xs text-muted-foreground">{undecided(lot, uom)}</span>
      </>
    );
  }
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
  if (isCountableLot(lot)) {
    return stage === "COUNT_HOLD" ? <QCStatusBadge label="HOLD kuantitas" tone="warning" /> : <QCStatusBadge label="Belum dihitung" tone="neutral" />;
  }
  if (lot.counted_at === null) return <QCStatusBadge label="Penerimaan dikoreksi" tone="neutral" />;
  if (lot.hold_qty > 0) return <QCStatusBadge label={undecided(lot, uom)} tone="warning" />;
  if (lot.outstanding_loan_qty > 0) return <QCStatusBadge label="Menunggu pinjaman" tone="info" />;
  return <QCStatusBadge label="Selesai diperiksa" tone="success" />;
}
