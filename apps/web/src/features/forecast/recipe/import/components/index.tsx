import { useNavigate } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { useRecipeImportWizard } from "../use.import";
import { UploadSection } from "./sections/upload-section";
import { PreviewSection } from "./sections/preview-section";
import { ExecuteSection } from "./sections/execute-section";
import { ResultSection } from "./sections/result-section";

export function RecipeImportWizard() {
    const wizard = useRecipeImportWizard();
    const navigate = useNavigate();
    return <div className="flex w-full flex-col gap-5">
        <h1 className="text-2xl font-bold tracking-tight">Import Resep CSV</h1>
        <ol className="flex flex-wrap gap-4 text-sm">{["Unggah CSV", "Tinjau dan pilih mode", "Proses", "Hasil"].map((label, index) => <li key={label} className="rounded-md border border-border px-3 py-2">{index + 1}. {label}</li>)}</ol>
        <Card><CardContent className="space-y-4 p-4 md:p-6">
            {wizard.error && <p role="alert" className="text-destructive">{wizard.error}</p>}
            {wizard.step === "upload" && <UploadSection file={wizard.file} pending={wizard.pending} onFile={wizard.selectFile} onUpload={() => { void wizard.upload(); }} />}
            {wizard.step === "preview" && wizard.preview && <PreviewSection preview={wizard.preview} mode={wizard.mode} pending={wizard.pending} onMode={wizard.setMode} onExecute={() => { void wizard.execute(); }} onRestart={wizard.restart} />}
            {wizard.step === "execute" && <ExecuteSection status={wizard.status} />}
            {wizard.step === "result" && wizard.status.data && <ResultSection status={wizard.status.data} onRestart={wizard.restart} onBack={() => { void navigate({ to: "/forecast/recipe" }); }} />}
        </CardContent></Card>
    </div>;
}
