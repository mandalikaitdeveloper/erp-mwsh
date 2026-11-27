import { formatProductSize } from "@/lib/utils/product-size";
import { ITEM_GENDER_LABEL, ITEM_STATUS_LABEL } from "@/features/item/components/item-labels";
import type { FgBuilderFormValues } from "../builder.schema";

interface FgBuilderStepReviewProps {
  values: FgBuilderFormValues;
}

/** Step Review: a read-only summary of every field the editor enters. Simpan sends it. */
export function FgBuilderStepReview({ values }: FgBuilderStepReviewProps) {
  const rows: Array<[string, string]> = [
    ["SKU", values.sku],
    ["Nama", values.name],
    ["Kategori", values.category],
    ["Satuan", values.unit],
    ["Ukuran", formatProductSize(values.size)],
    ["Gender", values.gender ? ITEM_GENDER_LABEL[values.gender] : "—"],
    ["Others", values.is_others ? "Ya" : "Tidak"],
    ["Status", values.status ? ITEM_STATUS_LABEL[values.status] : "—"],
    ["Deskripsi", values.description || "—"],
  ];

  return (
    <section aria-label="Review" className="rounded-md border border-border bg-card p-4">
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words text-sm font-medium text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
