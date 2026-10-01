import type { useRecipeImportStatus } from "../../use.import";
import { Button } from "@/components/ui/button";

export function ExecuteSection({ status }: { status: ReturnType<typeof useRecipeImportStatus> }) {
    return <section className="space-y-4" aria-live="polite">
        <h2 className="text-base font-bold">3. Proses Import</h2>
        <p>{status.data?.state === "active" ? "Import sedang diproses" : "Menunggu antrean"} · {status.progress}%</p>
        <progress className="w-full" max={100} value={status.progress} aria-label="Progres import" />
        {status.isError && <div role="alert"><p className="text-destructive">Status belum dapat dimuat. Import mungkin masih berjalan.</p><Button type="button" variant="outline" onClick={() => { void status.refetch(); }}>Periksa Status</Button></div>}
    </section>;
}
