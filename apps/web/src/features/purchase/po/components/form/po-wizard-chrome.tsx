import { Button } from "@/components/ui/button";
import { Stepper } from "@/components/ui/stepper";
import { WIZARD_STEPS, type PurchaseOrderWizardStep } from "./po-wizard-steps";

type PoWizardStepperProps = { step: PurchaseOrderWizardStep };

/** The shared Stepper over the three wizard steps; the current step comes from the wizard state. */
export function PoWizardStepper({ step }: PoWizardStepperProps) {
    // `relative` makes this scroll area the containing block of the Stepper's sr-only labels (position: absolute). Without it they
    // sit against the page and widen the document on a narrow screen (QA Q3).
    return (
        <nav aria-label="Langkah draf PO" className="relative overflow-x-auto border-b border-border pb-3">
            <Stepper steps={WIZARD_STEPS} current={WIZARD_STEPS.findIndex((item) => item.id === step)} className="min-w-max justify-start gap-6" />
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
    /** A click on the Save button, the only intent that may submit. */
    onSaveIntent?: () => void;
};

export function PoWizardFooter({ step, onBack, onNext, saveLabel, pending, blocked = false, onSaveIntent }: PoWizardFooterProps) {
    return (
        // Match the sticky inset to the shell's responsive main padding so the footer meets the scrollport edge.
        <footer className="sticky -bottom-4 z-10 -mb-4 flex w-full min-w-0 items-center justify-between gap-2 border-t border-border bg-background px-4 py-3 md:-bottom-6 md:-mb-6">
            <Button type="button" variant="outline" onClick={onBack}>Kembali</Button>
            {/* Two keyed elements, never one button that changes its type: the browser runs a click's default action after the
                re-render, so a Lanjut node that turned into the submit button would submit on the same click (QA Q1). */}
            {step === "summary" ? (
                <Button key="wizard-save" type="submit" disabled={pending || blocked} onClick={onSaveIntent}>{pending ? "Menyimpan..." : saveLabel}</Button>
            ) : (
                <Button key="wizard-next" type="button" onClick={onNext}>Lanjut</Button>
            )}
        </footer>
    );
}
