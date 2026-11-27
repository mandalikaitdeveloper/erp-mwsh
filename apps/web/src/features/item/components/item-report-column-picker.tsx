import { Checkbox } from "@/components/ui/checkbox";
import { ITEM_REPORT_COLUMN_LABEL, type ItemReportColumnKey } from "./item-report-columns";

interface ItemReportColumnPickerProps {
  /** The column keys of the type, in order. */
  keys: ReadonlyArray<ItemReportColumnKey>;
  selected: ReadonlySet<ItemReportColumnKey>;
  onToggle: (key: ItemReportColumnKey) => void;
}

/** Column checkboxes of the report. The CSV export and the print use the same choice (BR25). */
export function ItemReportColumnPicker({ keys, selected, onToggle }: ItemReportColumnPickerProps) {
  return (
    <div role="group" aria-label="Kolom Laporan" className="grid gap-2 border-b border-border pb-3">
      <p className="text-xs font-semibold text-muted-foreground">Kolom Laporan</p>
      {keys.map((key) => (
        <label key={key} className="flex items-center gap-2 text-sm text-foreground">
          <Checkbox checked={selected.has(key)} onCheckedChange={() => onToggle(key)} />
          {ITEM_REPORT_COLUMN_LABEL[key]}
        </label>
      ))}
    </div>
  );
}
