import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { CheckCircle2, XCircle, RotateCcw, AlertTriangle, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/ui/status-pill";
import { useActionOutletCount } from "../use.outlet-count";
import {
    RequestRejectItemSchema,
    type RequestRejectItemDTO,
    type ResponseOutletCountDTO,
    type ResponseOutletCountItemDTO,
} from "../outlet-count.schema";

const VARIANCE_WARN_PCT = 20;

function varianceColor(variance: number | null, qtySystem: number): string {
    if (variance === null) return "";
    if (variance === 0) return "text-emerald-600";
    const pct = qtySystem > 0 ? Math.abs(variance / qtySystem) * 100 : 100;
    return pct >= VARIANCE_WARN_PCT ? "text-red-600 font-bold" : "text-amber-600";
}

type Props = {
    id: number;
    session: ResponseOutletCountDTO;
};

function RejectItemDialog({
    open,
    item,
    sessionId,
    onClose,
}: {
    open: boolean;
    item: ResponseOutletCountItemDTO | null;
    sessionId: number;
    onClose: () => void;
}) {
    const { rejectItem } = useActionOutletCount();
    const form = useForm<RequestRejectItemDTO>({
        resolver: zodResolver(RequestRejectItemSchema),
    });

    const onSubmit = form.handleSubmit(async (data) => {
        if (!item) return;
        try {
            await rejectItem.mutateAsync({ id: sessionId, itemId: item.id, body: data });
            onClose();
            form.reset();
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Reject Item</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    {item && (
                        <p className="text-xs text-muted-foreground">
                            FG:{" "}
                            <span className="font-bold text-foreground">
                                {item.fg.code} — {item.fg.name}
                            </span>
                        </p>
                    )}
                    <InputForm
                        control={form.control}
                        name="note"
                        label="Alasan Reject"
                        placeholder="Jelaskan alasan..."
                    />
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            variant="destructive"
                            disabled={rejectItem.isPending}
                        >
                            {rejectItem.isPending ? "Mereject..." : "Reject Item"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

export function OutletCountReview({ id, session }: Props) {
    const setError = useSetAtom(errorAtom);
    const actions = useActionOutletCount();
    const [rejectTarget, setRejectTarget] = useState<ResponseOutletCountItemDTO | null>(null);

    const hasRejected = session.items.some((it) => it.status === "REJECTED");

    const handleApproveItem = (itemId: number) => {
        actions.approveItem.mutate(
            { id, itemId },
            { onError: (err) => setError({ message: err.message || "Gagal approve item" }) },
        );
    };

    const handleApproveAll = () => {
        actions.approveAll.mutate(id, {
            onError: (err) => setError({ message: err.message || "Gagal approve all" }),
        });
    };

    const handleReturnForRecount = () => {
        actions.returnForRecount.mutate(id, {
            onError: (err) => setError({ message: err.message || "Gagal return for recount" }),
        });
    };

    return (
        <div className="space-y-4">
            {hasRejected && (
                <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                    <div className="p-2 bg-amber-100 rounded-lg">
                        <AlertTriangle className="h-5 w-5 text-amber-600" />
                    </div>
                    <div>
                        <p className="text-sm font-bold text-amber-900">Ada item REJECTED</p>
                        <p className="text-xs text-amber-700 mt-0.5">
                            Approve All dinonaktifkan — gunakan Return for Recount atau approve item satu per satu.
                        </p>
                    </div>
                </div>
            )}

            <div className="flex items-center gap-2 flex-wrap justify-end">
                <Button
                    size="sm"
                    variant="outline"
                    className={cn(
                        "h-9 px-4 gap-2 font-bold rounded-lg bg-white border-slate-200",
                        hasRejected && "border-amber-400 text-amber-700 hover:bg-amber-50",
                    )}
                    onClick={handleReturnForRecount}
                    disabled={actions.returnForRecount.isPending}
                >
                    <RotateCcw className="h-4 w-4" />
                    Return for Recount
                    {hasRejected && <AlertTriangle className="h-4 w-4 text-amber-500" />}
                </Button>
                <Button
                    size="sm"
                    className="h-9 px-4 gap-2 bg-green-600 text-white font-bold rounded-lg shadow-sm hover:bg-green-700 border-none"
                    onClick={handleApproveAll}
                    disabled={actions.approveAll.isPending || hasRejected}
                    title={hasRejected ? "Resolve semua REJECTED sebelum Approve All" : undefined}
                >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve All
                </Button>
            </div>

            <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                <div className="flex items-center gap-3 px-5 py-4 bg-slate-50 border-b border-slate-100">
                    <div className="p-2 bg-indigo-50 rounded-lg">
                        <ClipboardCheck className="h-4 w-4 text-indigo-600" />
                    </div>
                    <span className="text-sm font-black text-slate-800 uppercase tracking-tight">Review Item Opname</span>
                    <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        {session.items.length} item total
                    </span>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/30">
                                <th className="px-5 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">Produk (FG)</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Qty Sistem</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-purple-500 text-[9px]">POS Jual</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Ekspektasi</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Qty Fisik</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Selisih</th>
                                <th className="px-5 py-3 text-center font-black uppercase tracking-widest text-slate-400 text-[9px]">Status</th>
                                <th className="px-5 py-3 text-center font-black uppercase tracking-widest text-slate-400 text-[9px]">Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {session.items.map((item) => {
                                const variance = item.qty_variance;
                                const isApproved = item.status === "APPROVED";
                                const pct = item.qty_system_start > 0 && variance !== null
                                    ? Math.abs(variance / item.qty_system_start) * 100
                                    : 0;
                                const isHighVariance = pct >= VARIANCE_WARN_PCT;
                                return (
                                    <tr
                                        key={item.id}
                                        className={cn(
                                            "border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors",
                                            isApproved && "bg-primary/5",
                                            item.status === "REJECTED" && "bg-red-50/60",
                                            item.status !== "REJECTED" && !isApproved && isHighVariance && variance !== null && variance !== 0 && "bg-amber-50/30",
                                        )}
                                    >
                                        <td className="px-5 py-4">
                                            <p className="font-mono font-black text-slate-800 text-[13px]">{item.fg.code}</p>
                                            <p className="text-slate-500 font-medium">{item.fg.name}</p>
                                        </td>
                                        <td className="px-5 py-4 text-right font-mono font-black text-slate-600 text-[13px] tabular-nums">{item.qty_system_start.toLocaleString("id-ID")}</td>
                                        <td className="px-5 py-4 text-right font-mono font-black text-purple-600 text-[13px] tabular-nums">{item.qty_pos_sold !== null ? item.qty_pos_sold.toLocaleString("id-ID") : "—"}</td>
                                        <td className="px-5 py-4 text-right font-mono font-black text-slate-600 text-[13px] tabular-nums">{item.qty_expected !== null ? item.qty_expected.toLocaleString("id-ID") : "—"}</td>
                                        <td className="px-5 py-4 text-right font-mono font-black text-slate-900 text-[13px] tabular-nums">{item.qty_physical !== null ? item.qty_physical.toLocaleString("id-ID") : "—"}</td>
                                        <td className="px-5 py-4 text-right">
                                            <div className="flex items-center justify-end gap-1.5">
                                                {isHighVariance && variance !== null && variance !== 0 && (
                                                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                                                )}
                                                <span className={cn("font-mono font-black text-[13px] tabular-nums", varianceColor(variance, item.qty_system_start))}>
                                                    {variance === null
                                                        ? "—"
                                                        : `${variance > 0 ? "+" : ""}${variance.toLocaleString("id-ID")}`}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-5 py-4 text-center">
                                            <StatusPill
                                                className={cn(
                                                    item.status === "RECONCILED" && "bg-purple-100 text-purple-700 border-purple-200",
                                                    item.status === "COUNTED" && "bg-blue-100 text-blue-700 border-blue-200",
                                                    item.status === "APPROVED" && "bg-green-100 text-green-700 border-green-200",
                                                    item.status === "REJECTED" && "bg-red-100 text-red-700 border-red-200",
                                                    item.status === "PENDING" && "bg-slate-100 text-slate-600 border-slate-200",
                                                )}
                                            >
                                                {item.status}
                                            </StatusPill>
                                            {item.reject_reason && (
                                                <p className="mt-1 text-[9px] text-red-500">{item.reject_reason}</p>
                                            )}
                                        </td>
                                        <td className="px-5 py-4 text-center">
                                            {(item.status === "COUNTED" || item.status === "RECONCILED") && (
                                                <div className="flex items-center justify-center gap-1">
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-green-600 hover:bg-green-50 rounded-lg"
                                                        onClick={() => handleApproveItem(item.id)}
                                                        disabled={actions.approveItem.isPending}
                                                        title="Approve"
                                                    >
                                                        <CheckCircle2 className="h-4 w-4" />
                                                    </Button>
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-red-600 hover:bg-red-50 rounded-lg"
                                                        onClick={() => setRejectTarget(item)}
                                                        title="Reject"
                                                    >
                                                        <XCircle className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            <RejectItemDialog
                open={!!rejectTarget}
                item={rejectTarget}
                sessionId={id}
                onClose={() => setRejectTarget(null)}
            />
        </div>
    );
}
