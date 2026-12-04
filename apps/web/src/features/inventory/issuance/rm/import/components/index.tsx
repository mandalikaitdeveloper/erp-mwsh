import { useState, useCallback } from "react";
import { Check, ChevronLeft } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { RMIssuanceDisabled } from "@/features/auth/components/rm-issuance-disabled";
import { RMUploadPanel } from "./upload-panel";
import { RMPreviewTable } from "./preview-table";
import { RMProgressPanel } from "./progress-panel";
import type { ResponseRMIssuanceImportPreviewDTO } from "../use.import";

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

export function RMIssuanceImport() {
    usePageTitle("Import Pengeluaran RM");
    const enabled = useRmIssuanceEnabled();
    const navigate = useNavigate();
    const [step, setStep] = useState<Step>("upload");
    const [preview, setPreview] = useState<ResponseRMIssuanceImportPreviewDTO | null>(null);
    const [importId, setImportId] = useState<string | null>(null);

    const handlePreview = (data: ResponseRMIssuanceImportPreviewDTO) => {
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
            to: "/inventory/issuance/rm",
            search: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
        });
    }, [navigate]);

    // BR4, AC12: while FG Forecast is active the page is the info page. An import that was already queued keeps its read-only
    // progress panel, and its final result stays until the user leaves (AC36).
    if (!enabled && !importId) return <RMIssuanceDisabled title="Pengeluaran RM" />;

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
                    Import Pengeluaran RM
                </h1>
            </div>
            <StepHeader current={step} />
            {step === "upload" && <RMUploadPanel onPreview={handlePreview} />}
            {step === "preview" && preview && (
                <RMPreviewTable preview={preview} onExecuted={handleExecuted} onChangeFile={restart} />
            )}
            {importId && (step === "execute" || step === "result") && (
                <RMProgressPanel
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
