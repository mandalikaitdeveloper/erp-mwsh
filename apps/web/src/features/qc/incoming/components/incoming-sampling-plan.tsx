import { Link } from "@tanstack/react-router";
import type { QCSamplingPlanDTO, QCSamplingPlanStoredDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatNumber } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { FULL_INSPECTION_REASON, samplingPlanReason } from "@/features/qc/components/qc-labels";
import { QCStatusBadge } from "@/features/qc/components/qc-ui";
import { qcQty, type QCItemFields } from "@/features/qc/components/qc-item-display";
import { samplingVersionName } from "../incoming-decision-plans";

type ApplicablePlan = Extract<QCSamplingPlanDTO, { state: "APPLICABLE" }>;

export function samplingLimits(plan: ApplicablePlan) {
  return `Ac ${formatNumber(plan.ac)} / Re ${formatNumber(plan.re)}`;
}

const versionLabel = (plan: ApplicablePlan) => samplingVersionName(plan.standard);

// "Riwayat" (BR13, AC17, AC31): the stored version, the mark "Default" when it was the default at the decision, and the
// reason of a chosen version. A later move of the default does not change them; an old plan has no mark.
export function SamplingDecisionSummary({ plan }: { plan: QCSamplingPlanStoredDTO }) {
  return <> · Sampel {formatNumber(plan.sample_size)} pcs · {samplingLimits(plan)} · {versionLabel(plan)}
    {plan.was_default && <> <QCStatusBadge label="Default" tone="success" /></>}
    {plan.chosen_reason && <> · Alasan standar: {plan.chosen_reason}</>}</>;
}

// BR16 (AC17): the plan counts the lot in PCS. When the lot is kept in another line unit, "Qty Lot" shows its quantity in
// that unit; a provisional plan (no count yet) takes the received quantity.
type PlanLot = QCItemFields & { received_qty: number; accepted_qty: number; counted_at: Date | null };
const lotQtyField = (lot: PlanLot | undefined) => {
  if (!lot?.unit || !lot.item_unit || lot.unit.id === lot.item_unit.id) return [];
  return [{ label: "Qty Lot", value: qcQty(lot, lot.counted_at === null ? lot.received_qty : lot.accepted_qty), numeric: true }];
};

function SamplingSteps({ plan, result, lot }: { plan: ApplicablePlan; result: string; lot?: PlanLot | undefined }) {
  const range = plan.lot_max === null
    ? `${formatNumber(plan.lot_min)} dan seterusnya`
    : `${formatNumber(plan.lot_min)}–${formatNumber(plan.lot_max)}`;
  const fields = [
    { label: "Jumlah Lot", value: `${formatNumber(plan.lot_qty)} pcs`, numeric: true },
    ...lotQtyField(lot),
    { label: "Sumber", value: plan.is_provisional ? "Terima fisik, sementara" : "Hasil hitung" },
    { label: "Standar", value: versionLabel(plan) },
    { label: "Kode Dokumen", value: plan.standard.document_code },
    { label: "Revisi", value: plan.standard.revision },
    { label: "Level Inspeksi", value: `Level ${plan.level}` },
    { label: "Rentang Lot", value: range, numeric: true },
    { label: "Nilai Sel", value: `n ${formatNumber(plan.cell_sample_size)} · Ac ${formatNumber(plan.cell_ac)}`, numeric: true },
    { label: "Hasil", value: result, numeric: true },
  ];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs">Langkah Hitung</Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Langkah Hitung" align="end"
        className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto text-sm">
        <h4 className="font-semibold">Langkah Hitung</h4>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
          {fields.map(({ label, value, numeric }) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className={numeric ? "text-right tabular-nums" : "break-words"}>{value}</dd>
            </div>
          ))}
        </dl>
        {plan.full_inspection && <p>{FULL_INSPECTION_REASON[plan.full_inspection]}</p>}
        {plan.ac < plan.cell_ac && <p>Ac dibatasi di bawah jumlah sampel.</p>}
        <p>Terima bila cacat paling banyak {formatNumber(plan.ac)}. Tolak bila cacat {formatNumber(plan.re)} atau lebih.</p>
        {/* The version page needs qc:sampling-standard:read; a reader of the Incoming alone keeps the name (AC23). */}
        <Can allOf={[PERMISSIONS.qc.samplingStandardRead]}>
          <Button asChild variant="link" size="sm" className="px-0">
            <Link to="/qc/sampling-standard/$slug" params={{ slug: plan.standard.slug }} preload={false}>Lihat Standar</Link>
          </Button>
        </Can>
      </PopoverContent>
    </Popover>
  );
}

export function IncomingSamplingPlan({ plan, lot }: { plan?: QCSamplingPlanDTO | undefined; lot?: PlanLot | undefined }) {
  if (!plan) return <>—</>;
  if (plan.state === "NOT_APPLICABLE") {
    return <div className="text-right">Tidak berlaku<span className="block text-xs text-muted-foreground">{samplingPlanReason(plan)}</span></div>;
  }
  const size = formatNumber(plan.sample_size);
  const result = `${size} pcs${plan.full_inspection ? " (100%)" : ""} · ${samplingLimits(plan)}`;
  return (
    <div className="space-y-1">
      <p className="text-right tabular-nums">{result}</p>
      <div className="flex flex-wrap items-center justify-end gap-1">
        {plan.is_provisional && <QCStatusBadge label="Sementara" tone="info" />}
        <span className="text-xs text-muted-foreground">{versionLabel(plan)}</span>
        <SamplingSteps plan={plan} result={result} lot={lot} />
      </div>
    </div>
  );
}
