import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ImportLoadFailedAlert } from "@/features/item/import/components/import-load-failed-alert";
import { RecipePageSearchSchema } from "@/features/production/recipe/recipe-search";
import type { ResponseProductionRecipeImportStatusDTO } from "@erp/shared/production/recipe/import/import.schema";

interface ImportResultSectionProps {
    status: ResponseProductionRecipeImportStatusDTO | undefined;
    loadFailed: boolean;
    onRetry: () => void;
    onRestart: () => void;
}

/** Step 3 and step 4 of the import: the progress of the job, then its counters and skipped groups (AC24, AC47, AC48). */
export function ImportResultSection({ status, loadFailed, onRetry, onRestart }: ImportResultSectionProps) {
    if (loadFailed) {
        return <ImportLoadFailedAlert title="Status import tidak dapat dimuat" onRetry={onRetry} />;
    }

    if (!status || status.state === "queued" || status.state === "active") {
        return (
            <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
                <h2 className="text-sm font-semibold text-foreground">Status Proses</h2>
                <Progress value={status?.progress ?? 0} aria-label="Progres import" aria-valuemin={0} aria-valuemax={100} />
                <p className="text-sm text-muted-foreground">{status?.state === "active" ? "Import sedang diproses" : "Menunggu antrean"}</p>
            </section>
        );
    }

    const result = status.result;
    const skippedGroups = result.groups.filter((group) => group.outcome === "skipped");

    return (
        <section className="grid gap-4 rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-semibold text-foreground">Ringkasan Hasil</h2>
            {status.state === "failed" && (
                <p role="alert" className="text-sm text-destructive">Import gagal. Sebagian data mungkin sudah diterapkan.</p>
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
                <ResultItem label="FG dibuat" value={result.created} />
                <ResultItem label="FG diganti" value={result.replaced} />
                <ResultItem label="FG ditambahkan" value={result.appended} />
                <ResultItem label="FG dilewati" value={result.skipped_fg} />
                <ResultItem label="Baris diterapkan" value={result.rows_applied} />
                <ResultItem label="Baris dilewati" value={result.rows_skipped} />
                <ResultItem label="Resep tidak dibuat (hanya baris pair)" value={result.not_created_pair_only} />
            </dl>
            {skippedGroups.length > 0 && (
                <div className="grid gap-2">
                    <h3 className="text-sm font-semibold text-foreground">Grup Dilewati</h3>
                    <ul className="grid gap-1 text-sm text-muted-foreground">
                        {skippedGroups.map((group) => (
                            <li key={group.fg_sku}>
                                {group.fg_sku}: {group.reasons.map((reason) => reason.message).join("; ")}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            <div className="flex flex-wrap gap-3">
                <Button variant="outline" asChild>
                    <Link to="/production/recipe" search={() => RecipePageSearchSchema.parse({})}>Kembali ke Resep</Link>
                </Button>
                <Button type="button" onClick={onRestart}>Import File Baru</Button>
            </div>
        </section>
    );
}

function ResultItem({ label, value }: { label: string; value: number }) {
    return (
        <div className="grid gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums text-foreground">{value}</dd>
        </div>
    );
}
