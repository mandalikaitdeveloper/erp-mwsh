import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCStatusBadge, qty } from "../../components/qc-ui";
import { isCountableLot } from "../incoming-count-forms";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

function LotWork({ lot }: { lot: Lot }) {
  if (isCountableLot(lot)) return <QCStatusBadge label="Belum dihitung" tone="neutral" />;
  if (lot.counted_at === null) return <QCStatusBadge label="Penerimaan dikoreksi" tone="neutral" />;
  if (lot.hold_qty > 0) return <QCStatusBadge label="Siap dinilai" tone="warning" />;
  if (lot.outstanding_loan_qty > 0) return <QCStatusBadge label="Menunggu pinjaman" tone="info" />;
  return <QCStatusBadge label="Selesai diperiksa" tone="success" />;
}

/** The next work of one lot, and its quantity on HOLD. A DIRECT incoming has no HOLD balance (QA-B). */
export function IncomingLotStatus({ lot, uom, direct }: { lot: Lot; uom: string | null; direct: boolean }) {
  return (
    <>
      <LotWork lot={lot} />
      {lot.counted_at && lot.hold_qty > 0 && <span className="block text-xs text-muted-foreground">{qty(lot.hold_qty, uom)} {direct ? "Menunggu keputusan QC" : "HOLD"}</span>}
    </>
  );
}
