import { useEffect, useRef, useState, type PointerEvent } from "react";
import { History, PencilLine, Plus } from "lucide-react";
import type { ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/shared/permissions";
import { RmNoteDialog } from "./rm-note-dialog";
import { RmNoteHistoryDialog } from "./rm-note-history-dialog";

// "Catatan" cell of Master RM, the Recommendation groups, and the Discontinue material view (ui.md).
// The caller passes the read month: a row without a note has no period of its own (plan N8).
interface Props {
    itemId: string;
    sku: string;
    name: string;
    period: { month: number; year: number } | undefined;
    note: ResponseRmNoteDTO | null | undefined;
    readOnly?: boolean;
    onOpenNote?: (history:boolean) => void;
}

function RmNotePreview({ name, text }: { name: string; text: string }) {
    const [open, setOpen] = useState(false);
    const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const pointerType = useRef("");

    useEffect(() => () => clearTimeout(hoverTimer.current), []);

    function changeOpen(next: boolean) {
        clearTimeout(hoverTimer.current);
        setOpen(next);
    }

    function scheduleHover(event: PointerEvent, next: boolean) {
        if (event.pointerType !== "mouse") return;
        clearTimeout(hoverTimer.current);
        hoverTimer.current = setTimeout(() => setOpen(next), next ? 300 : 150);
    }

    return (
        <Popover open={open} onOpenChange={changeOpen}>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="link"
                    size="xs"
                    className="min-w-0 flex-1 justify-start px-0 text-left font-normal underline"
                    onPointerEnter={(event) => scheduleHover(event, true)}
                    onPointerLeave={(event) => scheduleHover(event, false)}
                    onPointerDown={(event) => { pointerType.current = event.pointerType; }}
                    onFocus={(event) => {
                        if (event.currentTarget.matches(":focus-visible")) changeOpen(true);
                    }}
                    onClick={(event) => {
                        if (event.detail > 0 && pointerType.current === "mouse") event.preventDefault();
                        pointerType.current = "";
                    }}
                >
                    <span className="truncate">{text}</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                aria-label={`Catatan ${name}`}
                onOpenAutoFocus={(event) => event.preventDefault()}
                onCloseAutoFocus={(event) => event.preventDefault()}
                onPointerEnter={() => clearTimeout(hoverTimer.current)}
                onPointerLeave={(event) => scheduleHover(event, false)}
                className="max-h-(--radix-popover-content-available-height) w-96 max-w-(--radix-popover-content-available-width) overflow-y-auto whitespace-pre-wrap text-sm wrap-anywhere"
            >
                {text}
            </PopoverContent>
        </Popover>
    );
}

export function RmNoteCell({ itemId, sku, name, period, note, readOnly = false, onOpenNote }: Props) {
    const [editOpen, setEditOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    if (!period) return <span className="text-xs text-muted-foreground">—</span>;
    const current = note ?? null;
    const editLabel = current ? "Ubah catatan" : "Tambah catatan";

    return <div className="flex min-w-44 max-w-64 items-center gap-1">
        {current ? (
            <RmNotePreview name={name} text={current.text} />
        ) : (
            <span className="flex-1 text-xs text-muted-foreground">—</span>
        )}
        {!readOnly && (
            <Can perm={PERMISSIONS.forecastRm.adjust}>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button type="button" size="icon" variant="ghost" aria-label={editLabel} onClick={() => onOpenNote ? onOpenNote(false) : setEditOpen(true)} className="size-7 shrink-0">
                            {current ? <PencilLine aria-hidden="true" className="size-3.5" /> : <Plus aria-hidden="true" className="size-3.5" />}
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>{editLabel}</TooltipContent>
                </Tooltip>
            </Can>
        )}
        <Tooltip>
            <TooltipTrigger asChild>
                <Button type="button" size="icon" variant="ghost" aria-label="Riwayat catatan" onClick={() => onOpenNote ? onOpenNote(true) : setHistoryOpen(true)} className="size-7 shrink-0">
                    <History aria-hidden="true" className="size-3.5" />
                </Button>
            </TooltipTrigger>
            <TooltipContent>Riwayat catatan</TooltipContent>
        </Tooltip>
        {editOpen && <RmNoteDialog open={editOpen} onOpenChange={setEditOpen} itemId={itemId} sku={sku} name={name} period={period} note={current} />}
        {historyOpen && <RmNoteHistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} itemId={itemId} sku={sku} name={name} period={period} />}
    </div>;
}
