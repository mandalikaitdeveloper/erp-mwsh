import { useNavigate } from "@tanstack/react-router";
import { Check, Circle, FileUp, ListChecks, Play, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useRecipeImportWizard } from "../use.import";
import { UploadSection } from "./sections/upload-section";
import { PreviewSection } from "./sections/preview-section";
import { ExecuteSection } from "./sections/execute-section";
import { ResultSection } from "./sections/result-section";

export function RecipeImportWizard() {
    const wizard = useRecipeImportWizard();
    const navigate = useNavigate();
    const steps = [{ label: "Unggah CSV", icon: FileUp }, { label: "Tinjau & pilih mode", icon: ListChecks }, { label: "Proses", icon: Play }, { label: "Hasil", icon: Trophy }];
    const activeIndex = ["upload", "preview", "execute", "result"].indexOf(wizard.step);
    return <div className="flex w-full flex-col gap-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="space-y-1">
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Import Resep CSV</h1>
                <p className="text-sm font-medium text-muted-foreground">Unggah template resep, tinjau validasi, lalu pilih cara menerapkan bahan.</p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
                <Button variant="outline" size="sm" className="w-full font-bold shadow-none md:w-auto" onClick={() => { void navigate({ to: "/forecast/recipe", search: { tab: "recipes" } }); }}>
                    Kembali
                </Button>
            </div>
        </div>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{steps.map(({ label, icon: Icon }, index) => { const complete = index < activeIndex; const active = index === activeIndex; return <li key={label} className={`flex items-center gap-3 rounded-md border p-3 ${active ? "border-primary bg-primary/10" : complete ? "border-success/25 bg-success/10" : "border-border bg-muted/30"}`}><span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${active ? "bg-primary text-primary-foreground" : complete ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground"}`}>{complete ? <Check className="size-4" aria-hidden /> : active ? <Icon className="size-4" aria-hidden /> : <Circle className="size-4" aria-hidden />}</span><span className={`text-xs font-bold ${active ? "text-primary" : "text-foreground"}`}>{index + 1}. {label}</span></li>; })}</ol>
        <Card><CardContent className="space-y-4 p-4 md:p-6">
            {wizard.error && <p role="alert" className="text-destructive">{wizard.error}</p>}
            {wizard.step === "upload" && <UploadSection file={wizard.file} pending={wizard.pending} onFile={wizard.selectFile} onUpload={() => { void wizard.upload(); }} />}
            {wizard.step === "preview" && wizard.preview && <PreviewSection preview={wizard.preview} mode={wizard.mode} pending={wizard.pending} onMode={wizard.setMode} onExecute={() => { void wizard.execute(); }} onRestart={wizard.restart} />}
            {wizard.step === "execute" && <ExecuteSection status={wizard.status} />}
            {wizard.step === "result" && wizard.status.data && <ResultSection status={wizard.status.data} onRestart={wizard.restart} onBack={() => { void navigate({ to: "/forecast/recipe", search: { tab: "recipes" } }); }} />}
        </CardContent></Card>
    </div>;
}
