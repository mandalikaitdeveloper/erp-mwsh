// apps/web/src/features/inventory/fg/stock/import/components/index.tsx
import { useState, useEffect, useRef } from "react";
import {
  ChevronLeft,
  Check,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { UploadStep } from "./steps/upload";
import { PreviewStep } from "./steps/preview";
import { ExecuteStep } from "./steps/execute";
import { ResultStep } from "./steps/result";
import {
  useFGStockImportActions,
  useFGStockImportPreview,
  useFGStockImportStatus,
} from "../use.import";

type Step = "upload" | "preview" | "execute" | "result";

export function FGStockImportWizard() {
  usePageTitle("Import Stok FG");
  const navigate = useNavigate();
  const setError = useSetAtom(errorAtom);
  const [step, setStep] = useState<Step>("upload");
  const [importId, setImportId] = useState<string | null>(null);

  const { preview, execute, downloadTemplate, invalidateFGStock } =
    useFGStockImportActions();
  const { data: previewData, isLoading: previewLoading } =
    useFGStockImportPreview(importId || "");
  const {
    data: statusData,
    done,
    progress,
    result,
  } = useFGStockImportStatus(importId || "");

  const [shown, setShown] = useState(0);
  const invalidated = useRef(new Set<string>());
  const transitioned = useRef(false);

  useEffect(() => {
    if (!importId || (statusData?.state !== "completed" && statusData?.state !== "failed") || invalidated.current.has(importId)) return;
    invalidated.current.add(importId);
    void invalidateFGStock();
  }, [importId, statusData?.state, invalidateFGStock]);

  useEffect(() => {
    if (step !== "execute") return;
    const id = setInterval(() => {
      setShown((cur) => {
        const ceiling = done ? 100 : Math.max(progress, Math.min(cur + 1, 90));
        if (cur >= ceiling) return cur;
        return Math.min(
          ceiling,
          cur + Math.max(1, Math.ceil((ceiling - cur) / 8)),
        );
      });
    }, 100);
    return () => clearInterval(id);
  }, [step, done, progress]);

  useEffect(() => {
    if (done && shown >= 100 && !transitioned.current) {
      transitioned.current = true;
      const t = setTimeout(() => setStep("result"), 600);
      return () => clearTimeout(t);
    }
  }, [done, shown]);

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement> | File) => {
    const selectedFile = e instanceof File ? e : e.target.files?.[0];
    if (!(e instanceof File) && e.target) e.target.value = "";
    if (!selectedFile) return;
    if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
      setError({ message: "Format tidak didukung. Unggah file CSV." });
      return;
    }
    try {
      const res = await preview.mutateAsync(selectedFile);
      setImportId(res.import_id);
      setStep("preview");
    } catch {
      // Error surfaced via preview mutation's onError
    }
  };

  const onExecute = async (period_month: string) => {
    if (!importId) return;
    transitioned.current = false;
    setShown(0);
    try {
      await execute.mutateAsync({ import_id: importId, period_month });
      setStep("execute");
    } catch {
      // Error surfaced via execute mutation's onError
    }
  };

  const renderHeader = () => {
    const steps = [
      { id: "upload", label: "Upload" },
      { id: "preview", label: "Preview" },
      { id: "execute", label: "Proses" },
      { id: "result", label: "Selesai" },
    ] as const;
    return (
      <div className="flex items-center justify-center w-full mb-8">
        {steps.map((s, i) => (
          <div key={s.id} className="flex items-center">
            <div className="flex flex-col items-center gap-2">
              <div
                className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                  step === s.id
                    ? "bg-primary text-primary-foreground scale-110 shadow-none border-2 border-primary"
                    : steps.findIndex((x) => x.id === step) > i
                      ? "bg-success text-success-foreground"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {steps.findIndex((x) => x.id === step) > i ? (
                  <Check className="w-4 h-4" />
                ) : (
                  i + 1
                )}
              </div>
              <span
                className={cn(
                  "text-[10px] font-black uppercase tracking-widest",
                  step === s.id ? "text-primary" : "text-muted-foreground",
                )}
              >
                {s.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div
                className={cn(
                  "w-12 md:w-24 h-0.5 mx-2 -mt-6",
                  steps.findIndex((x) => x.id === step) > i
                    ? "bg-success"
                    : "bg-muted",
                )}
              />
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 w-full py-4">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate({ to: "/inventory/fg/stock", search: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" } })}
          className="font-bold text-muted-foreground hover:bg-muted rounded-md transition-all"
        >
          <ChevronLeft className="h-4 w-4 mr-1" /> Kembali
        </Button>
        <h1 className="text-xl font-bold tracking-tight text-foreground uppercase bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">
          Import Stok FG
        </h1>
      </div>

      {renderHeader()}

      {step === "upload" && (
        <UploadStep
          onUpload={onUpload}
          isPending={preview.isPending}
          onDownloadTemplate={() => downloadTemplate.mutate()}
          isDownloadingTemplate={downloadTemplate.isPending}
        />
      )}

      {step === "preview" && (
        <PreviewStep
          previewData={previewData}
          previewLoading={previewLoading}
          onCancel={() => setStep("upload")}
          onExecute={onExecute}
          isPending={execute.isPending}
        />
      )}

      {step === "execute" && (
        <ExecuteStep
          shown={shown}
          statusData={statusData}
        />
      )}

      {step === "result" && (
        <ResultStep
          result={result}
          onClose={() => navigate({ to: "/inventory/fg/stock", search: { page: 1, take: 50, sortBy: "updated_at", sortOrder: "desc" } })}
        />
      )}
    </div>
  );
}
