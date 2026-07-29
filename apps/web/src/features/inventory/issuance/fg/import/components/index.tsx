import { useState, useCallback } from "react";
import { Check, ChevronLeft } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { UploadPanel } from "./upload-panel";
import { PreviewTable } from "./preview-table";
import { ProgressPanel } from "./progress-panel";
import type { ResponseFGIssuanceImportPreviewDTO } from "@erp/shared/inventory/issuance/fg/import/import.schema";

type Step = "upload" | "preview" | "execute" | "result";

const STEPS = [
    { id: "upload", label: "Upload" },
    { id: "preview", label: "Preview" },
    { id: "execute", label: "Proses" },
    { id: "result", label: "Selesai" },
] as const;

function StepHeader({ current }: { current: Step }) {
    return (
        <div className="flex items-center justify-center w-full">
            {STEPS.map((s, i) => {
                const currentIdx = STEPS.findIndex((x) => x.id === current);
                const isActive = current === s.id;
                const isCompleted = currentIdx > i;

                return (
                    <div key={s.id} className="flex items-center">
                        <div
                            aria-current={isActive ? "step" : undefined}
                            aria-label={`${s.label}${isCompleted ? ", selesai" : isActive ? ", aktif" : ""}`}
                            className="flex flex-col items-center gap-2"
                        >
                            <div
                                className={cn(
                                    "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-all",
                                    isActive && "border-2 border-primary bg-primary text-primary-foreground shadow-none",
                                    isCompleted && "bg-success text-success-foreground",
                                    !isActive && !isCompleted && "bg-muted text-muted-foreground",
                                )}
                            >
                                {isCompleted ? <Check className="h-4 w-4" /> : i + 1}
                            </div>
                            <span
                                className={cn(
                                    "text-[10px] font-black uppercase tracking-widest",
                                    isActive && "text-primary",
                                    isCompleted && "text-success",
                                    !isActive && !isCompleted && "text-muted-foreground",
                                )}
                            >
                                {s.label}
                            </span>
                        </div>
                        {i < STEPS.length - 1 && (
                            <div
                                className={cn(
                                    "mx-2 -mt-6 h-0.5 w-8 sm:w-12 md:w-24",
                                    isCompleted ? "bg-success" : "bg-muted",
                                )}
                            />
                        )}
                    </div>
                );
            })}
        </div>
    );
}

export function IssuanceImport() {
    usePageTitle("Import Pengeluaran FG");
    const navigate = useNavigate();
    const [step, setStep] = useState<Step>("upload");
    const [preview, setPreview] = useState<ResponseFGIssuanceImportPreviewDTO | null>(null);
    const [importId, setImportId] = useState<string | null>(null);

    const handlePreview = (data: ResponseFGIssuanceImportPreviewDTO) => {
        setPreview(data);
        setStep("preview");
    };

    const handleExecuted = (nextImportId: string) => {
        setImportId(nextImportId);
        setPreview(null);
        setStep("execute");
    };

    const handleCompleted = useCallback(() => setStep("result"), []);

    const restart = useCallback(() => {
        setPreview(null);
        setImportId(null);
        setStep("upload");
    }, []);

    const backToIssuance = useCallback(() => {
        navigate({
            to: "/inventory/issuance/fg",
            search: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
        });
    }, [navigate]);

    return (
        <div className="flex w-full flex-col gap-6 py-4">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={backToIssuance}
                    className="rounded-md font-bold text-muted-foreground hover:bg-muted"
                >
                    <ChevronLeft className="mr-1 h-4 w-4" /> Kembali
                </Button>
                <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-xl font-bold uppercase tracking-tight text-transparent md:text-2xl">
                    Import Pengeluaran FG
                </h1>
            </div>
            <StepHeader current={step} />
            {step === "upload" && <UploadPanel onPreview={handlePreview} />}
            {step === "preview" && preview && (
                <PreviewTable preview={preview} onExecuted={handleExecuted} onChangeFile={restart} />
            )}
            {importId && (step === "execute" || step === "result") && (
                <ProgressPanel
                    importId={importId}
                    phase={step}
                    onCompleted={handleCompleted}
                    onRestart={restart}
                    onBack={backToIssuance}
                />
            )}
        </div>
    );
}
