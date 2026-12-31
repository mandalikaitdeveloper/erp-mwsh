import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import type { ResponseSupplierChangePreviewDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PO_BLOCKER_CAUSE_TEXT } from "@/features/purchase/po/po-blocker-text";
import { SUPPLIER_CHANGE_TARGET_EXISTING, SUPPLIER_CHANGE_TARGET_NEW, supplierChangeTargetChoice } from "../supplier-change-form.schema";
import { draftRowLabel } from "../draft-row-label";

type PreviewTarget = ResponseSupplierChangePreviewDTO["targets"][number];

export const SUPPLIER_CHANGE_NO_TARGET_TEXT = "Belum ada draft lain dari supplier ini";

interface SupplierChangeTargetSectionProps {
    /** The drafts of the preview; `undefined` while it loads. */
    targets: readonly PreviewTarget[] | undefined;
    /** The chosen draft, as the preview showed it when the user chose it. */
    picked: PreviewTarget | null;
    /** `NEW`, `EXISTING` (no draft chosen yet), or `EXISTING:<slug>`. */
    value: string;
    disabled: boolean;
    fieldError?: string;
    onChange: (choice: string, target: PreviewTarget | null) => void;
}

/** "Tujuan" (ui.md U7; BR6): a new draft, or a draft of the chosen supplier. A blocked draft shows disabled with its cause (AC9). */
export function SupplierChangeTargetSection({ targets, picked, value, disabled, fieldError, onChange }: SupplierChangeTargetSectionProps) {
    const [open, setOpen] = useState(false);
    const existing = value !== SUPPLIER_CHANGE_TARGET_NEW;
    const noDraft = targets !== undefined && targets.length === 0;
    return (
        <section aria-labelledby="supplier-change-target" className="flex flex-col gap-3">
            <h3 id="supplier-change-target" className="text-sm font-semibold">Tujuan</h3>
            <p className="text-sm text-muted-foreground">Qty yang dipilih pindah ke draft PO lain. Sisanya tetap di PO ini.</p>
            <RadioGroup
                aria-labelledby="supplier-change-target" value={existing ? SUPPLIER_CHANGE_TARGET_EXISTING : SUPPLIER_CHANGE_TARGET_NEW} disabled={disabled}
                onValueChange={(choice) => onChange(choice, null)} className="gap-2"
            >
                <div className="flex items-center gap-2">
                    <RadioGroupItem id="supplier-change-target-new" value={SUPPLIER_CHANGE_TARGET_NEW} />
                    <Label htmlFor="supplier-change-target-new" className="text-sm font-normal">Draft baru</Label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <RadioGroupItem id="supplier-change-target-existing" value={SUPPLIER_CHANGE_TARGET_EXISTING} disabled={noDraft && !existing} />
                    <Label htmlFor="supplier-change-target-existing" className="text-sm font-normal">Draft yang ada</Label>
                    {noDraft && <span className="text-xs text-muted-foreground">{SUPPLIER_CHANGE_NO_TARGET_TEXT}</span>}
                </div>
            </RadioGroup>
            {existing && (
                <Popover open={open} onOpenChange={setOpen}>
                    <PopoverTrigger asChild>
                        <Button
                            type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="Draft tujuan" aria-invalid={fieldError !== undefined}
                            disabled={disabled} className="h-9 w-full justify-between text-sm font-normal"
                        >
                            <span className="truncate">{picked ? draftRowLabel(picked) : "Pilih draft"}</span>
                            <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent className="p-0" align="start" style={{ width: "var(--radix-popover-trigger-width)" }}>
                        <Command label="Daftar draft">
                            <CommandInput placeholder="Cari draft..." />
                            <CommandList label="Draft">
                                <CommandEmpty>{targets === undefined ? "Memuat draft..." : "Draft tidak ditemukan"}</CommandEmpty>
                                <CommandGroup>
                                    {(targets ?? []).map((target) => (
                                        <CommandItem
                                            key={target.slug} value={`${target.label} ${target.slug}`} disabled={target.blocked_cause !== null}
                                            onSelect={() => { setOpen(false); onChange(supplierChangeTargetChoice(target.slug), target); }}
                                        >
                                            <span className="flex flex-col">
                                                <span>{draftRowLabel(target)}</span>
                                                {target.blocked_cause !== null && <span className="text-xs">{PO_BLOCKER_CAUSE_TEXT[target.blocked_cause]}</span>}
                                            </span>
                                        </CommandItem>
                                    ))}
                                </CommandGroup>
                            </CommandList>
                        </Command>
                    </PopoverContent>
                </Popover>
            )}
            {fieldError && <p role="alert" className="text-xs text-destructive">{fieldError}</p>}
        </section>
    );
}
