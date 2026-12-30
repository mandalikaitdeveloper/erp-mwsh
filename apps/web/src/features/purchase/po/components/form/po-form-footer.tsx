import { Ellipsis, Eye, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type PoFormFooterProps = {
    saveLabel: "Buat Draf" | "Simpan Draf";
    pending: boolean;
    blocked: boolean;
    canSubmit: boolean;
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
export function PoFormFooter({ saveLabel, pending, blocked, canSubmit, blockerCount, onCancel, onPreview, onSubmitApproval }: PoFormFooterProps) {
    const busy = pending || blocked;
    const needsWork = blockerCount > 0;
    return (
        <footer className={cn("sticky -bottom-4 z-10 -mx-4 -mb-4 flex min-w-0 flex-wrap items-center justify-end gap-2 border-t bg-card px-3 py-2 md:-bottom-6 md:-mx-6 md:-mb-6 md:px-6",
            // Leave room for the floating TanStack launcher on the local development server.
            import.meta.env.DEV && "pr-16 md:pr-16 max-[370px]:gap-1 max-[370px]:pl-1")}>
            {canSubmit && needsWork && (
                <Button type="button" variant="ghost" onClick={showRequirements} aria-controls="po-form-requirements"
                    className="mr-auto hidden h-10 gap-1.5 px-1 text-xs text-warning md:inline-flex">
                    <TriangleAlert aria-hidden /> {blockerCount} persyaratan
                </Button>
            )}
            <Button type="button" className="hidden md:inline-flex" variant="ghost" onClick={onCancel}>Batal</Button>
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
                    <DropdownMenuItem className="min-h-11 md:hidden" onSelect={onCancel}>Batal</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <Button type="submit" variant={!canSubmit || needsWork ? "success" : "outline"} disabled={busy}
                className="max-md:h-11 max-md:px-2 max-md:text-xs">{pending ? "Menyimpan..." : saveLabel}</Button>
            {canSubmit && <Button type="button" variant={needsWork ? "outline" : "default"} disabled={busy || needsWork}
                className="max-md:h-11 max-md:px-2 max-md:text-xs" onClick={onSubmitApproval}>
                Ajukan <span className="max-[410px]:sr-only">Persetujuan</span>
            </Button>}
        </footer>
    );
}
