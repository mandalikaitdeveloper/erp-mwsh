import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WIZARD_STEPS, type PurchaseOrderWizardStep } from "./po-wizard-steps";

type PoWizardStepperProps = { step: PurchaseOrderWizardStep };

export function PoWizardStepper({ step }: PoWizardStepperProps) {
    return (
        <nav aria-label="Langkah draf PO">
            <ol className="flex flex-wrap gap-x-5 gap-y-2 border-b border-border pb-3">
                {WIZARD_STEPS.map((item, index) => (
                    <li
                        key={item.id}
                        aria-current={item.id === step ? "step" : undefined}
                        className={cn("flex items-center gap-2 text-sm", item.id === step ? "font-bold text-primary" : "text-muted-foreground")}
                    >
                        <span className={cn("flex size-6 items-center justify-center rounded-full border text-xs", item.id === step ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{index + 1}</span>
                        {item.label}
                    </li>
                ))}
            </ol>
        </nav>
    );
}

/** Kembali and Lanjut move between steps. Only the summary saves, so Enter in a field never saves by accident. */
type PoWizardFooterProps = {
    step: PurchaseOrderWizardStep;
    onBack: () => void;
    onNext: () => void;
    saveLabel: string;
    pending: boolean;
    /** True while a stale-version notice waits for a reload. */
    blocked?: boolean;
};

export function PoWizardFooter({ step, onBack, onNext, saveLabel, pending, blocked = false }: PoWizardFooterProps) {
    return (
        <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="outline" onClick={onBack}>Kembali</Button>
            {step === "summary" ? (
                <Button type="submit" disabled={pending || blocked}>{pending ? "Menyimpan..." : saveLabel}</Button>
            ) : (
                <Button type="button" onClick={onNext}>Lanjut</Button>
            )}
        </div>
    );
}
