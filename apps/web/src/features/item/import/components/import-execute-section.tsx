import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ITEM_IMPORT_MODE } from "@erp/shared/item/import/import.schema";
import { PERMISSIONS } from "@/shared/permissions";
import type { ItemImportMode, ItemImportRoute } from "../import.service";

interface ImportExecuteSectionProps {
  type: ItemImportRoute;
  mode: ItemImportMode;
  onModeChange: (mode: ItemImportMode) => void;
  canExecute: boolean;
  pending: boolean;
  onExecute: () => void;
}

const parseMode = (value: string): ItemImportMode | undefined => ITEM_IMPORT_MODE.find((mode) => mode === value);

/** Step 3 of the import page: choose the mode (BR23) and start the job. Execute needs the write key. */
export function ImportExecuteSection({
  type, mode, onModeChange, canExecute, pending, onExecute,
}: ImportExecuteSectionProps) {
  const writeKey = type === "fg" ? PERMISSIONS.item.fgWrite : PERMISSIONS.item.rmWrite;

  return (
    <section className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-4">
      <div className="grid min-w-40 gap-1.5">
        <Label htmlFor="import-mode">Mode Import</Label>
        <Select
          value={mode}
          onValueChange={(value) => {
            const next = parseMode(value);
            if (next) onModeChange(next);
          }}
        >
          <SelectTrigger id="import-mode" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="update">Perbarui</SelectItem>
            <SelectItem value="skip">Lewati</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Can perm={writeKey}>
        <Button type="button" disabled={!canExecute || pending} onClick={onExecute}>
          {pending ? "Menjalankan..." : "Jalankan Import"}
        </Button>
      </Can>
    </section>
  );
}
