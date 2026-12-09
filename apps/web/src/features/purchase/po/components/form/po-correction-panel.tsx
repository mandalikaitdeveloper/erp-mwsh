import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    applyCorrectionPatch,
    correctionFieldLabel,
    formatCorrectionValue,
    liveCorrectionState,
    type CorrectionFormScope,
} from "@/features/purchase/po/po-corrections";
import { PoCorrectionOutcomeBadge } from "../po-correction-outcomes";
import { usePoCorrections } from "./po-correction-context";

const EDIT_PLACE: Record<CorrectionFormScope, string> = {
    PO_ITEM: "Ubah di Ubah Draf",
    PAYMENT_TERM: "Ubah di Termin",
    CHARGE: "Ubah di Biaya",
};

/** Summary of the approver's corrections at the top of an editor; states are live from the form. */
export function PoCorrectionPanel() {
    const context = usePoCorrections();
    const [open, setOpen] = useState(true);
    if (!context) return null;
    const { active, po, rows, slice, scopes, onApply } = context;
    const structured = active.corrections.filter((c) => !c.is_legacy);
    const legacy = active.corrections.filter((c) => c.is_legacy);
    const pending = structured.filter((c) => {
        const state = liveCorrectionState(c, rows);
        return state !== "APPLIED" && state !== "REMOVED";
    }).length;

    return (
        <section aria-label="Koreksi dari approver" className="flex flex-col gap-3 rounded-md border border-warning/25 bg-warning/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-warning/15 text-warning"><AlertTriangle className="size-4" aria-hidden /></span>
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground">Koreksi dari Approver · Pengajuan #{active.submissionNo}</p>
                        {active.decidedBy && <p className="text-[11px] text-muted-foreground">oleh {active.decidedBy}</p>}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <span className={pending > 0 ? "rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning" : "rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-success"}>
                        {pending > 0 ? `${pending} belum sesuai` : "Semua sesuai"}
                    </span>
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2" aria-expanded={open} aria-label={open ? "Sembunyikan koreksi" : "Tampilkan koreksi"} onClick={() => setOpen((current) => !current)}>
                        {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
                    </Button>
                </div>
            </div>
            {open && (
                <>
                    {active.reason && <p className="text-xs text-foreground">“{active.reason}”</p>}
                    <ul className="flex flex-col divide-y divide-border">
                        {structured.map((c) => {
                            const state = liveCorrectionState(c, rows);
                            const ownScope = c.scope !== "PO_HEADER" && scopes.includes(c.scope);
                            const patch = ownScope ? applyCorrectionPatch(c, slice, active.submissionNo) : [];
                            return (
                                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                                    <div className="min-w-0">
                                        <p className="font-bold text-foreground">{c.anchor_label}</p>
                                        <p className="text-[11px] text-muted-foreground">{correctionFieldLabel(c.field)}{c.reason ? ` · ${c.reason}` : ""}</p>
                                    </div>
                                    <p className="tabular-nums text-foreground">
                                        <span className="text-muted-foreground line-through">{formatCorrectionValue(c.field, c.previous_value, po.currency)}</span> → {formatCorrectionValue(c.field, c.suggested_value, po.currency)}
                                    </p>
                                    <div className="flex items-center gap-2">
                                        {state === "UNCHANGED" ? (
                                            <span className="rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Belum</span>
                                        ) : state ? <PoCorrectionOutcomeBadge outcome={state} /> : null}
                                        {state !== "APPLIED" && state !== "REMOVED" && patch.length > 0 && (
                                            <Button type="button" size="sm" variant="outline" className="h-6 border-warning/40 px-2 text-[11px] text-warning hover:bg-warning/10" onClick={() => patch.forEach(onApply)}>
                                                Terapkan
                                            </Button>
                                        )}
                                        {!ownScope && c.scope !== "PO_HEADER" && state !== "APPLIED" && state !== "REMOVED" && (
                                            <span className="text-[11px] text-muted-foreground">{EDIT_PLACE[c.scope]}</span>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                        {legacy.map((c) => (
                            <li key={c.id} className="py-2 text-xs">
                                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Koreksi (format lama)</p>
                                <p className="text-foreground">{c.reason ?? "—"}</p>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </section>
    );
}
