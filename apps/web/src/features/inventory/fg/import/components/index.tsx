import { useState, useEffect, useRef } from "react";
import { Check, ChevronLeft } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { useFGImportActions, useFGImportPreview, useFGImportStatus } from "../use.import";
import type { ImportMode } from "../import.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { UploadSection } from "./sections/upload-section";
import { PreviewSection } from "./sections/preview-section";
import { ExecuteSection } from "./sections/execute-section";
import { ResultSection } from "./sections/result-section";

type Step = "upload" | "preview" | "execute" | "result";

const STEPS = [
    { id: "upload", label: "Upload" },
    { id: "preview", label: "Preview" },
    { id: "execute", label: "Proses" },
    { id: "result", label: "Selesai" },
] as const;

function StepHeader({ current }: { current: Step }) {
    return (
        <div className="flex items-center justify-center w-full mb-8">
            {STEPS.map((s, i) => (
                <div key={s.id} className="flex items-center">
                    <div className="flex flex-col items-center gap-2">
                        <div className={cn(
                            "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                            current === s.id ? "bg-primary text-primary-foreground scale-110 shadow-none border-2 border-primary" :
                            STEPS.findIndex(x => x.id === current) > i ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground"
                        )}>
                            {STEPS.findIndex(x => x.id === current) > i ? <Check className="w-4 h-4" /> : i + 1}
                        </div>
                        <span className={cn(
                            "text-[10px] font-black uppercase tracking-widest",
                            current === s.id ? "text-primary" : "text-muted-foreground"
                        )}>{s.label}</span>
                    </div>
                    {i < STEPS.length - 1 && (
                        <div className={cn(
                            "w-12 md:w-24 h-0.5 mx-2 -mt-6",
                            STEPS.findIndex(x => x.id === current) > i ? "bg-success" : "bg-muted"
                        )} />
                    )}
                </div>
            ))}
        </div>
    );
}

export function FGImportWizard() {
    const { hasAll } = usePermissions();
    const canWriteParameters = hasAll([PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgForecastWrite]);
    usePageTitle("Import Finished Goods");
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);
    const [step, setStep] = useState<Step>("upload");
    const [importId, setImportId] = useState<string | null>(null);
    const [mode, setMode] = useState<ImportMode>("update");
    const [isDragging, setIsDragging] = useState(false);

    const { preview, execute, invalidateFG } = useFGImportActions();
    const { data: previewData, isLoading: previewLoading } = useFGImportPreview(importId || "");
    const { data: statusData, done, progress, result } = useFGImportStatus(importId || "");

    const [shown, setShown] = useState(0);
    const transitioned = useRef(false);

    useEffect(() => {
        if (step !== "execute") return;
        const id = setInterval(() => {
            setShown((cur) => {
                const ceiling = done ? 100 : Math.max(progress, Math.min(cur + 1, 90));
                if (cur >= ceiling) return cur;
                return Math.min(ceiling, cur + Math.max(1, Math.ceil((ceiling - cur) / 8)));
            });
        }, 100);
        return () => clearInterval(id);
    }, [step, done, progress]);

    useEffect(() => {
        if (done && shown >= 100 && !transitioned.current) {
            transitioned.current = true;
            invalidateFG();
            const t = setTimeout(() => setStep("result"), 600);
            return () => clearTimeout(t);
        }
    }, [done, shown, invalidateFG]);

    const onUpload = async (e: React.ChangeEvent<HTMLInputElement> | File) => {
        const selectedFile = e instanceof File ? e : e.target.files?.[0];
        if (!(e instanceof File)) e.target.value = "";
        if (!selectedFile) return;
        if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
            setError({ message: "Format tidak didukung. Unggah file CSV." });
            return;
        }
        try {
            const res = await preview.mutateAsync(selectedFile);
            setImportId(res.import_id);
            setStep("preview");
        } catch { /* error surfaced via toast */ }
    };

    const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); };
    const handleDragLeave = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); };
    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault(); e.stopPropagation(); setIsDragging(false);
        const droppedFile = e.dataTransfer.files?.[0];
        if (droppedFile) onUpload(droppedFile);
    };

    const onExecute = async () => {
        if (!importId || !canWriteParameters) return;
        transitioned.current = false;
        setShown(0);
        try {
            await execute.mutateAsync({ importId, mode });
            setStep("execute");
        } catch { /* error surfaced via toast */ }
    };

    return (
        <div className="flex flex-col gap-6 w-full py-4">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/inventory/fg" })} className="font-bold text-muted-foreground hover:bg-muted rounded-md transition-all">
                    <ChevronLeft className="h-4 w-4 mr-1" /> Kembali
                </Button>
                <div>
                    <h1 className="text-xl font-bold tracking-tight text-foreground uppercase bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">Import Finished Goods</h1>
                </div>
            </div>

            <StepHeader current={step} />
            {!canWriteParameters && <p role="status" className="rounded-md border border-info/25 bg-info/5 p-3 text-xs text-muted-foreground">Eksekusi import FG membutuhkan izin Tambah/edit Finish Good dan Edit parameter forecast FG karena file juga memperbarui parameter Forecast.</p>}

            {step === "upload" && (
                <UploadSection
                    isDragging={isDragging}
                    isPending={preview.isPending}
                    onUpload={onUpload}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                />
            )}

            {step === "preview" && (
                <PreviewSection
                    data={previewData}
                    isLoading={previewLoading}
                    mode={mode}
                    isPending={execute.isPending}
                    canExecute={!!previewData?.valid && canWriteParameters}
                    onChangeMode={setMode}
                    onExecute={onExecute}
                    onBack={() => setStep("upload")}
                />
            )}

            {step === "execute" && (
                <ExecuteSection shown={shown} statusState={statusData?.state} />
            )}

            {step === "result" && (
                <ResultSection result={result} />
            )}
        </div>
    );
}
