import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ProductionRecipeImportModeDTO } from "@erp/shared/production/recipe/import/import.schema";
import { RECIPE_IMPORT_MODE_LABEL } from "../import-view";

interface ImportExecuteSectionProps {
    mode: ProductionRecipeImportModeDTO | undefined;
    onModeChange: (mode: ProductionRecipeImportModeDTO) => void;
    canStart: boolean;
    pending: boolean;
    onExecute: () => void;
}

const parseMode = (value: string): ProductionRecipeImportModeDTO | undefined =>
    value === "replace" || value === "append" ? value : undefined;

/** Step 2 of the import, below the preview: choose the mode, then start the job. The mode has no default. */
export function ImportExecuteSection({ mode, onModeChange, canStart, pending, onExecute }: ImportExecuteSectionProps) {
    return (
        <section className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-4">
            <div className="grid min-w-56 gap-1.5">
                <Label htmlFor="recipe-import-mode">Mode Import</Label>
                <Select
                    value={mode ?? ""}
                    onValueChange={(value) => {
                        const next = parseMode(value);
                        if (next) onModeChange(next);
                    }}
                >
                    <SelectTrigger id="recipe-import-mode" className="w-full">
                        <SelectValue placeholder="Pilih mode" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="replace">{RECIPE_IMPORT_MODE_LABEL.replace}</SelectItem>
                        <SelectItem value="append">{RECIPE_IMPORT_MODE_LABEL.append}</SelectItem>
                    </SelectContent>
                </Select>
            </div>
            <Button type="button" disabled={!canStart || pending} onClick={onExecute}>
                {pending ? "Menjalankan..." : "Mulai Import"}
            </Button>
        </section>
    );
}
