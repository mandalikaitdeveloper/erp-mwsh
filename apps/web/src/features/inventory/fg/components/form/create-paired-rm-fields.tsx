import { useFormContext } from "react-hook-form";
import { Link2 } from "lucide-react";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePermissions } from "@/features/auth/use.permissions";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
import { useDebounce } from "@/shared/hooks";
import { PERMISSIONS } from "@/shared/permissions";
import type { RequestFGDTO } from "@/features/inventory/fg/fg.schema";
import { useFGPairedRmProposal } from "@/features/inventory/fg/use.fg";
import { FGFormSection } from "./fg-form-section";
import { proposalBlockReason } from "./paired-rm-section";

// FG README PC1 and ui.md "RM pasangan in Tambah Produk": the pair saves with the FG in one request.
// The choice is not a form field: it is read from `paired_rm` and writes it (no effect, FT05).

type PairChoice = "NONE" | "EXISTING" | "NEW";

// The RM barcode limit of QueryRMSchema and RequestRMSchema (README P4).
const RM_BARCODE_MAX_LENGTH = 50;
// The server gives an FG without a unit the unit PCS (FG create).
const DEFAULT_UNIT = "PCS";

export function CreatePairedRmFields() {
    const { hasAll } = usePermissions();
    const canPair = hasAll([PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.rmWrite, PERMISSIONS.forecastRecipe.write]);
    const canReadRm = hasAll([PERMISSIONS.inventory.rmRead]);
    const form = useFormContext<RequestFGDTO>();
    const code = form.watch("code") ?? "";
    const unit = form.watch("unit")?.trim() || DEFAULT_UNIT;
    const pairedRm = form.watch("paired_rm");
    const choice: PairChoice = pairedRm?.mode ?? "NONE";
    const debouncedCode = useDebounce(code.trim(), 400);
    const proposal = useFGPairedRmProposal(debouncedCode, canPair && canReadRm && choice === "EXISTING");

    if (!canPair) return null;

    const codeTooLong = code.trim().length > RM_BARCODE_MAX_LENGTH;
    const proposed: ResponseRMDTO | undefined = choice === "EXISTING" ? proposal.data?.items[0] : undefined;
    const blockReason = proposed ? proposalBlockReason(proposed, unit) : null;
    const errorMessage = form.getFieldState("paired_rm", form.formState).error?.message
        ?? form.getFieldState("paired_rm.rm_slug", form.formState).error?.message;

    const setPair = (next: RequestFGDTO["paired_rm"]) => {
        form.setValue("paired_rm", next, { shouldDirty: true });
        form.clearErrors("paired_rm");
    };
    const onChoice = (next: string) => {
        if (next === "NEW") setPair({ mode: "NEW" });
        else if (next === "EXISTING") setPair({ mode: "EXISTING", rm_slug: "" });
        else setPair(undefined);
    };

    return (
        <FGFormSection title="RM Pasangan" description="Opsional. Pasangkan RM saat produk dibuat.">
            <div className="space-y-2">
                <Label htmlFor="create-fg-paired-rm">RM Pasangan</Label>
                <Select value={choice} onValueChange={onChoice}>
                    <SelectTrigger id="create-fg-paired-rm" aria-label="RM Pasangan" className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="NONE">Tanpa RM pasangan</SelectItem>
                        {canReadRm && <SelectItem value="EXISTING">Hubungkan RM yang ada</SelectItem>}
                        <SelectItem value="NEW" disabled={codeTooLong}>Buat RM dari FG</SelectItem>
                    </SelectContent>
                </Select>
                {codeTooLong && <p className="text-xs text-muted-foreground">Kode FG lebih dari 50 karakter; hubungkan RM yang ada</p>}
            </div>

            {choice === "EXISTING" && proposed && blockReason === null && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span>RM dengan barcode {debouncedCode} ditemukan: <span className="font-semibold">{proposed.name}</span></span>
                    <Button type="button" size="sm" variant="outline" onClick={() => setPair({ mode: "EXISTING", rm_slug: proposed.slug })}>
                        <Link2 className="h-3.5 w-3.5" /> Pakai RM ini
                    </Button>
                </div>
            )}
            {choice === "EXISTING" && proposed && blockReason !== null && (
                <p className="text-xs text-muted-foreground">
                    RM <span className="font-semibold">{proposed.name}</span> ({proposed.barcode ?? "-"}) ditemukan, tetapi {blockReason}.
                </p>
            )}
            {choice === "EXISTING" && pairedRm?.mode === "EXISTING" && (
                <RmPicker
                    value={pairedRm.rm_slug}
                    onChange={(slug) => setPair({ mode: "EXISTING", rm_slug: slug })}
                    paired={false}
                    showUnit
                    placeholder="Pilih RM tanpa pasangan"
                />
            )}
            {choice === "NEW" && <p className="text-xs text-muted-foreground">RM baru memakai nama, unit, dan kode produk ini sebagai barcode.</p>}
            {choice !== "NONE" && <p className="text-xs text-muted-foreground">RM akan ditambahkan ke resep dengan jumlah 1.</p>}
            {errorMessage && <p className="text-xs text-destructive">{errorMessage}</p>}
        </FGFormSection>
    );
}
