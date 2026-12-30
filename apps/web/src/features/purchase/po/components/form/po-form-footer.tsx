import { Ellipsis, Eye, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type PoFormFooterProps = {
    summary?: string;
    exitLabel: "Batal" | "Lihat Detail";
    saveLabel: "Buat Draf" | "Simpan Draf";
    pending: boolean;
    blocked: boolean;
    canSubmit: boolean;
    publishing: boolean;
    policyPending?: boolean;
    blockerCount: number;
    onCancel: () => void;
    onPreview?: () => void;
    onSubmitApproval: () => void;
};

function showRequirements() {
    const section = document.getElementById("po-form-requirements");
    section?.focus({ preventScroll: true });
    const main = section?.closest("main");
    if (main && section) {
        main.scrollBy({ top: section.getBoundingClientRect().top - (main.querySelector("header")?.getBoundingClientRect().bottom ?? 0) - 16 });
    }
}

/** Only the draft save submits the form. Enter must never request approval. */
export function PoFormFooter({ summary, exitLabel, saveLabel, pending, blocked, canSubmit, publishing, policyPending, blockerCount, onCancel, onPreview, onSubmitApproval }: PoFormFooterProps) {
    const busy = pending || blocked;
    const needsWork = blockerCount > 0;
    const emphasizeSave = saveLabel === "Buat Draf" || !canSubmit || policyPending || needsWork;
    return (
        <footer className={cn("sticky -bottom-4 z-10 -mx-4 -mb-4 flex min-w-0 flex-wrap items-center justify-end gap-2 border-t bg-card px-3 py-2 md:-bottom-6 md:-mx-6 md:-mb-6 md:px-6",
            // Leave room for the floating TanStack launcher on the local development server.
            import.meta.env.DEV && "pr-16 md:pr-16 max-[370px]:gap-1 max-[370px]:pl-1")}>
            <div className="mr-auto hidden min-w-0 flex-1 items-center gap-3 md:flex">
                {summary && <span className="truncate text-sm font-semibold tabular-nums">{summary}</span>}
                {canSubmit && needsWork && (
                    <Button type="button" variant="ghost" onClick={showRequirements} aria-controls="po-form-requirements"
                        className="h-10 gap-1.5 px-1 text-xs text-warning">
                        <TriangleAlert aria-hidden /> {blockerCount} persyaratan
                    </Button>
                )}
            </div>
            <Button type="button" className="hidden md:inline-flex" variant="ghost" onClick={onCancel}>{exitLabel}</Button>
            <Button type="button" className="hidden xl:inline-flex" variant="outline" disabled={!onPreview} onClick={onPreview}>
                <Eye aria-hidden /> Pratinjau PO
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" size="icon" aria-label="Aksi draf lainnya" className="mr-auto size-11 md:mr-0 md:size-10 xl:hidden">
                        <Ellipsis aria-hidden />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" onCloseAutoFocus={(event) => {
                    if (document.activeElement?.id === "po-form-requirements") event.preventDefault();
                }}>
                    {canSubmit && needsWork && <DropdownMenuItem className="min-h-11 md:hidden" onSelect={showRequirements}>
                        Lihat {blockerCount} persyaratan
                    </DropdownMenuItem>}
                    <DropdownMenuItem className="min-h-11" disabled={!onPreview} onSelect={onPreview}>Pratinjau PO</DropdownMenuItem>
                    <DropdownMenuItem className="min-h-11 md:hidden" onSelect={onCancel}>{exitLabel}</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <Button type="submit" variant={emphasizeSave ? "default" : "outline"} disabled={busy}
                className="max-md:h-11 max-md:px-2 max-md:text-xs">{pending ? "Menyimpan..." : saveLabel}</Button>
            {canSubmit && <Button type="button" variant={emphasizeSave ? "outline" : "default"} disabled={busy || policyPending || needsWork}
                className="max-md:h-11 max-md:px-2 max-md:text-xs" onClick={onSubmitApproval}>
                {publishing ? "Terbitkan PO" : <>Ajukan <span className="max-[410px]:sr-only">Persetujuan</span></>}
            </Button>}
        </footer>
    );
}
