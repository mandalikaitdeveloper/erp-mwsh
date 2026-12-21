import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { LOT_QUALITY_STATUS } from "@/features/qc/components/qc-labels";
import { QCStatusBadge } from "@/features/qc/components/qc-ui";
import { qty } from "@/features/qc/qc-format";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

/** The result of a lot without open work, and what still waits (lot-inspection BR50). incoming-lot-work.tsx shows the open checks. */
export function IncomingLotStatus({ lot, uom }: { lot: Lot; uom: string | null }) {
  const status = lot.quality_status && LOT_QUALITY_STATUS[lot.quality_status];
  return (
    <>
      {status && <QCStatusBadge label={status.label} tone={status.tone} />}
      {lot.hold_qty > 0 && <span className="block text-xs text-muted-foreground">Belum diputuskan {qty(lot.hold_qty, uom)}</span>}
      {lot.outstanding_loan_qty > 0 && <span className="block text-xs text-muted-foreground">Menunggu pinjaman</span>}
      {!status && lot.hold_qty <= 0 && lot.outstanding_loan_qty <= 0 && <QCStatusBadge label="Selesai diperiksa" tone="success" />}
    </>
  );
}
