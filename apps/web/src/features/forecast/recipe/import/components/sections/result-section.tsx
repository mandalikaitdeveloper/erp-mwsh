import type { ResponseFGRecipeImportStatusDTO } from "@erp/shared/forecast/recipe/import/import.schema";
import { Button } from "@/components/ui/button";
import { ArrowLeft, FileUp } from "lucide-react";

export function ResultSection({ status, onRestart, onBack }: { status: ResponseFGRecipeImportStatusDTO; onRestart: () => void; onBack: () => void }) {
    const result = status.result;
    return <section className="space-y-4" aria-live="polite">
        <h2 className="text-base font-bold">4. Hasil Import</h2>
        <p className="font-bold">{status.state === "failed" ? "Import gagal; sebagian data mungkin sudah diterapkan" : result.rows_skipped > 0 ? "Import selesai dengan data yang dilewati" : "Import selesai"}</p>
        {status.failed_reason && <p role="alert" className="text-destructive">{status.failed_reason}</p>}
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">{[["FG dibuat", result.created], ["FG diganti", result.replaced], ["FG ditambahkan", result.appended], ["FG dilewati", result.skipped_fg], ["Baris diterapkan", result.rows_applied], ["Baris dilewati", result.rows_skipped]].map(([label, count]) => <div key={label} className="rounded-md border border-border bg-muted/30 p-3"><dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</dt><dd className="mt-1 text-xl font-bold tabular-nums text-foreground">{count}</dd></div>)}</dl>
        {(result.skipped_fg > 0 || result.orphan_errors.length > 0) && (
            <div className="rounded-md border border-destructive/25 bg-destructive/5 p-4">
                <h3 className="mb-2 text-sm font-bold text-destructive">Detail Data Tidak Valid (Dilewati)</h3>
                <div className="max-h-60 overflow-y-auto">
                    <ul className="space-y-1 text-sm text-destructive">
                        {result.groups.filter(group => group.outcome === "skipped").map(group => (
                            <li key={group.fg_code}>
                                <span className="font-bold">{group.fg_code}</span>: {group.reasons.map(issue => `Baris ${issue.row_number}: ${issue.message}`).join("; ")}
                            </li>
                        ))}
                        {result.orphan_errors.map((issue, index) => (
                            <li key={`orphan-${index}`}>Baris {issue.row_number}: {issue.message}</li>
                        ))}
                    </ul>
                </div>
            </div>
        )}
        <div className="flex flex-wrap gap-2"><Button type="button" onClick={onBack}><ArrowLeft className="size-4" aria-hidden />Kembali ke Recipes</Button><Button type="button" variant="outline" onClick={onRestart}><FileUp className="size-4" aria-hidden />Import File Baru</Button></div>
    </section>;
}
