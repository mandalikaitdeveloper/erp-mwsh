import type { ResponseFGRecipeImportStatusDTO } from "@erp/shared/forecast/recipe/import/import.schema";
import { Button } from "@/components/ui/button";

export function ResultSection({ status, onRestart, onBack }: { status: ResponseFGRecipeImportStatusDTO; onRestart: () => void; onBack: () => void }) {
    const result = status.result;
    return <section className="space-y-4" aria-live="polite">
        <h2 className="text-base font-bold">4. Hasil Import</h2>
        <p className="font-bold">{status.state === "failed" ? "Import gagal; sebagian data mungkin sudah diterapkan" : result.rows_skipped > 0 ? "Import selesai dengan data yang dilewati" : "Import selesai"}</p>
        {status.failed_reason && <p role="alert" className="text-destructive">{status.failed_reason}</p>}
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">{[["FG dibuat", result.created], ["FG diganti", result.replaced], ["FG ditambahkan", result.appended], ["FG dilewati", result.skipped_fg], ["Baris diterapkan", result.rows_applied], ["Baris dilewati", result.rows_skipped]].map(([label, count]) => <div key={label} className="rounded-md border border-border p-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-bold tabular-nums">{count}</dd></div>)}</dl>
        <details><summary>Detail kelompok dan baris dilewati</summary><ul className="space-y-2 p-4">{result.groups.filter(group => group.outcome === "skipped").map(group => <li key={group.fg_code}>{group.fg_code}: {group.reasons.map(issue => `Baris ${issue.row_number}: ${issue.message}`).join("; ")}</li>)}{result.orphan_errors.map((issue, index) => <li key={`orphan-${index}`}>Baris {issue.row_number}: {issue.message}</li>)}</ul></details>
        <div className="flex flex-wrap gap-2"><Button type="button" onClick={onBack}>Kembali ke Recipes</Button><Button type="button" variant="outline" onClick={onRestart}>Import File Baru</Button></div>
    </section>;
}
