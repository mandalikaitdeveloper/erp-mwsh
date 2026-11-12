import { useState } from "react";
import { History, PencilLine, Plus } from "lucide-react";
import type { ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/shared/permissions";
import { RmNoteDialog } from "./rm-note-dialog";
import { RmNoteHistoryDialog } from "./rm-note-history-dialog";

// "Catatan" cell of Master RM, the Recommendation groups, and the Discontinue material view (ui.md).
// The caller passes the read month: a row without a note has no period of its own (plan N8).
interface Props {
    rmSlug: string;
    rmName: string;
    rmCode: string | null;
    period: { month: number; year: number } | undefined;
    note: ResponseRmNoteDTO | null | undefined;
    readOnly?: boolean;
}

export function RmNoteCell({ rmSlug, rmName, rmCode, period, note, readOnly = false }: Props) {
    const [editOpen, setEditOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    if (!period) return <span className="text-xs text-muted-foreground">—</span>;
    const current = note ?? null;

    return <div className="flex max-w-64 items-start gap-1">
        {current ? (
            <Tooltip>
                <TooltipTrigger asChild>
                    <span tabIndex={0} className="line-clamp-2 min-w-0 flex-1 whitespace-pre-wrap text-xs text-foreground [overflow-wrap:anywhere]">{current.text}</span>
                </TooltipTrigger>
                <TooltipContent variant="light" sideOffset={6} className="max-w-sm whitespace-pre-wrap px-3 py-2 text-xs [overflow-wrap:anywhere]">{current.text}</TooltipContent>
            </Tooltip>
        ) : (
            <span className="flex-1 text-xs text-muted-foreground">—</span>
        )}
        {!readOnly && (
            <Can perm={PERMISSIONS.forecastRm.adjust}>
                <Button type="button" size="icon" variant="ghost" aria-label={current ? "Ubah catatan" : "Tambah catatan"} onClick={() => setEditOpen(true)} className="size-7 shrink-0">
                    {current ? <PencilLine className="size-3.5" /> : <Plus className="size-3.5" />}
                </Button>
            </Can>
        )}
        <Button type="button" size="icon" variant="ghost" aria-label="Riwayat catatan" onClick={() => setHistoryOpen(true)} className="size-7 shrink-0">
            <History className="size-3.5" />
        </Button>
        {editOpen && <RmNoteDialog open={editOpen} onOpenChange={setEditOpen} rmSlug={rmSlug} rmName={rmName} rmCode={rmCode} period={period} note={current} />}
        {historyOpen && <RmNoteHistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} rmSlug={rmSlug} rmName={rmName} period={period} />}
    </div>;
}
