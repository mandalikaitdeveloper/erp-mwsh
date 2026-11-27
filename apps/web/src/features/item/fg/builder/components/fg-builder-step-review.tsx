import { Button } from "@/components/ui/button";
import { formatProductSize } from "@/lib/utils/product-size";
import { ITEM_GENDER_LABEL, ITEM_STATUS_LABEL } from "@/features/item/components/item-labels";
import type { FgBuilderFormValues } from "../builder.schema";

type EditableStep = "identitas" | "detail";

interface FgBuilderStepReviewProps {
  values: FgBuilderFormValues;
  /** Goes back to the step of one summary section. Nothing is saved here. */
  onEdit: (step: EditableStep) => void;
}

/** Step Tinjau: a read-only summary per section, each with Ubah back to its step. Tambah or Simpan saves it. */
export function FgBuilderStepReview({ values, onEdit }: FgBuilderStepReviewProps) {
  const identitas: Array<[string, string]> = [
    ["SKU", values.sku],
    ["Nama", values.name],
    ["Kategori", values.category],
    ["Satuan", values.unit],
  ];
  const detail: Array<[string, string]> = [
    ["Ukuran", formatProductSize(values.size)],
    ["Gender", values.gender ? ITEM_GENDER_LABEL[values.gender] : "—"],
    ["Others", values.is_others ? "Ya" : "Tidak"],
    ["Status", values.status ? ITEM_STATUS_LABEL[values.status] : "—"],
    ["Deskripsi", values.description || "—"],
  ];

  return (
    <section aria-label="Tinjau" className="flex flex-col gap-4">
      <ReviewSection title="Identitas" rows={identitas} onEdit={() => onEdit("identitas")} />
      <ReviewSection title="Detail" rows={detail} onEdit={() => onEdit("detail")} />
    </section>
  );
}

interface ReviewSectionProps {
  title: string;
  rows: Array<[string, string]>;
  onEdit: () => void;
}

function ReviewSection({ title, rows, onEdit }: ReviewSectionProps) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={onEdit}>Ubah</Button>
      </div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words text-sm font-medium text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
