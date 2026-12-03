import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ResponseFgRecommendationRowDTO } from "@erp/shared/forecast/fg-recommendation/fg-recommendation.schema";
import { CandidateWorkOrderPanel } from "@/features/purchase/po/candidates/components/candidate-work-order-panel";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";

export function FgRecommendationCorrectionDialog({ row, month, year, onOpenChange }: { row: ResponseFgRecommendationRowDTO | null; month: number; year: number; onOpenChange: (open: boolean) => void }) {
  if (!row?.rm_slug || !row.purchase_category) return null;
  const workOrder = row.work_order_id !== null && row.work_order_version !== null && row.work_order_quantity !== null && row.work_order_status !== null
    ? { id: row.work_order_id, version: row.work_order_version, status: row.work_order_status, quantity: row.work_order_quantity }
    : null;
  return <Dialog open onOpenChange={onOpenChange}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Koreksi rekomendasi {row.rm_name}</DialogTitle><DialogDescription>{formatForecastPeriod(month, year)} · Koreksi disimpan melalui konteks RM dan alur Purchase yang sama.</DialogDescription></DialogHeader><CandidateWorkOrderPanel scope={row.purchase_category} rmSlug={row.rm_slug} month={month} year={year} workOrder={workOrder} correction={row.correction} canApprove={false} uom={row.rm_unit} /></DialogContent></Dialog>;
}
