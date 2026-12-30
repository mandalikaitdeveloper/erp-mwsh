import type { ResponseSupplierChangePreviewDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PO_BLOCKER_CAUSE_TEXT } from "@/features/purchase/po/po-blocker-text";
import { SUPPLIER_CHANGE_TARGET_NEW, supplierChangeTargetChoice } from "../supplier-change-form.schema";

type PreviewTarget = ResponseSupplierChangePreviewDTO["targets"][number];

interface SupplierChangeTargetSectionProps {
    targets: readonly PreviewTarget[];
    value: string;
    disabled: boolean;
    onChange: (choice: string, target: PreviewTarget | null) => void;
}

/** "Tujuan" (ui.md; BR2, BR22): a new draft, or a draft of the new supplier. A blocked draft shows disabled with its cause (AC38). */
export function SupplierChangeTargetSection({ targets, value, disabled, onChange }: SupplierChangeTargetSectionProps) {
    return (
        <section aria-labelledby="supplier-change-target" className="flex flex-col gap-3">
            <h2 id="supplier-change-target" className="text-sm font-semibold">Tujuan</h2>
            <p className="text-sm text-muted-foreground">Item yang dipilih akan pindah ke draft PO lain. Item lainnya tetap di PO ini.</p>
            <RadioGroup
                value={value}
                disabled={disabled}
                onValueChange={(choice) => onChange(choice, targets.find((target) => supplierChangeTargetChoice(target.slug) === choice) ?? null)}
            >
                <div className="flex items-center gap-2">
                    <RadioGroupItem id="supplier-change-target-new" value={SUPPLIER_CHANGE_TARGET_NEW} />
                    <Label htmlFor="supplier-change-target-new" className="text-sm font-normal">Buat Draft PO baru</Label>
                </div>
                {targets.map((target) => {
                    const id = `supplier-change-target-${target.slug}`;
                    const blocked = target.blocked_cause !== null;
                    return (
                        <div key={target.slug} className="flex flex-wrap items-center gap-2">
                            <RadioGroupItem id={id} value={supplierChangeTargetChoice(target.slug)} disabled={blocked} />
                            <Label htmlFor={id} className="text-sm font-normal">{blocked ? target.label : `Gabungkan ke ${target.label}`}</Label>
                            {target.blocked_cause !== null && <span className="text-xs text-muted-foreground">{PO_BLOCKER_CAUSE_TEXT[target.blocked_cause]}</span>}
                        </div>
                    );
                })}
            </RadioGroup>
        </section>
    );
}
