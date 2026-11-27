import { Check } from "lucide-react";
import { FG_BUILDER_STEPS, type FgBuilderStep } from "../builder.utils";

const STEP_LABELS: Record<FgBuilderStep, string> = {
  identitas: "Identitas",
  detail: "Detail",
  review: "Review",
};

const STEP_DESCRIPTIONS: Record<FgBuilderStep, string> = {
  identitas: "SKU, nama, kategori, dan satuan",
  detail: "Ukuran, gender, dan status",
  review: "Periksa sebelum menyimpan",
};

interface FgBuilderStepListProps {
  current: FgBuilderStep;
}

/** The step list of the FG Builder (ui.md → FG Builder). It shows the state of each step only. */
export function FgBuilderStepList({ current }: FgBuilderStepListProps) {
  const currentIndex = FG_BUILDER_STEPS.indexOf(current);

  return (
    <ol aria-label="Langkah pembuatan produk" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {FG_BUILDER_STEPS.map((step, index) => {
        const isCurrent = index === currentIndex;
        const isDone = index < currentIndex;
        return (
          <li
            key={step}
            aria-current={isCurrent ? "step" : undefined}
            className={`flex min-w-0 items-center gap-3 rounded-md border p-3 ${isCurrent ? "border-primary bg-primary/5" : "border-border bg-card"}`}
          >
            <div className={`flex size-8 shrink-0 items-center justify-center rounded-md border text-sm font-bold ${
              isCurrent ? "border-primary bg-primary text-primary-foreground"
                : isDone ? "border-success/25 bg-success/10 text-success"
                  : "border-border bg-muted text-muted-foreground"}`}
            >
              {isDone ? <Check aria-label="Selesai" className="size-4" /> : index + 1}
            </div>
            <div className="min-w-0">
              <span className="text-sm font-bold text-foreground">{STEP_LABELS[step]}</span>
              <p className="text-xs text-muted-foreground">{STEP_DESCRIPTIONS[step]}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
