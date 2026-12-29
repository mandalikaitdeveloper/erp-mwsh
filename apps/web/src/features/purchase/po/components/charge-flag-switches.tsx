import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { chargeFlagAvailability, type FlagCharge, type PoChargeFlags } from "../po-flags";

type PoChargeFlagSwitchesProps = {
    flags: PoChargeFlags;
    charges: readonly FlagCharge[];
    onChange: (next: PoChargeFlags) => void;
    idPrefix?: string;
    /** A waiting revision locks the charge settings (the server refuses them, PO_REVISION_PENDING). */
    disabled?: boolean;
};

/**
 * "Tanpa biaya tambahan" and "Non-PPN" (BR11). A switch is disabled while a charge would conflict with it; the form
 * turns it off when the user adds such a charge (`reconcileChargeFlags`). Shared by the draft editor and the amend drawer.
 */
export function PoChargeFlagSwitches({ flags, charges, onChange, idPrefix = "po", disabled = false }: PoChargeFlagSwitchesProps) {
    const availability = chargeFlagAvailability(charges);
    return (
        <div role="group" aria-label="Pilihan biaya" className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-3 sm:flex-row sm:gap-6">
            <div className="flex items-start gap-2">
                <Switch
                    id={`${idPrefix}-no-additional-charges`}
                    checked={flags.noAdditionalCharges}
                    disabled={disabled || availability.noAdditionalChargesDisabled}
                    onCheckedChange={(checked) => onChange({ ...flags, noAdditionalCharges: checked })}
                />
                <div className="flex flex-col gap-0.5">
                    <Label htmlFor={`${idPrefix}-no-additional-charges`} className="text-xs font-semibold">Tanpa biaya tambahan</Label>
                    {availability.noAdditionalChargesDisabled && <p className="text-[10px] text-muted-foreground">Hapus semua biaya untuk mengaktifkan.</p>}
                </div>
            </div>
            <div className="flex items-start gap-2">
                <Switch
                    id={`${idPrefix}-vat-exempt`}
                    checked={flags.vatExempt}
                    disabled={disabled || availability.vatExemptDisabled}
                    onCheckedChange={(checked) => onChange({ ...flags, vatExempt: checked })}
                />
                <div className="flex flex-col gap-0.5">
                    <Label htmlFor={`${idPrefix}-vat-exempt`} className="text-xs font-semibold">Non-PPN</Label>
                    {availability.vatExemptDisabled && <p className="text-[10px] text-muted-foreground">Hapus biaya PPN masukan untuk mengaktifkan.</p>}
                </div>
            </div>
        </div>
    );
}
