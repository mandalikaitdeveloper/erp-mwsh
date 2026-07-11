import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import {
    ArrowLeft, Play, ArrowRight, XCircle, Download,
    Plus, User, Calendar, Store, Scale, AlertTriangle, CheckCircle2,
} from "lucide-react";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { cn } from "@/lib/utils";
import { useFGPicker } from "@/features/master/fg/use.fg-picker";
import { InfoTile } from "@/components/ui/info-tile";
import { InfoCard } from "@/components/ui/info-card";
import { StatusPill } from "@/components/ui/status-pill";
import {
    useOutletCountDetail,
    useFormOutletCount,
    useActionOutletCount,
} from "../use.outlet-count";
import { OutletCountStatusBadge } from "./table/columns";
import { OutletCountReconciling } from "./outlet-count-reconciling";
import { OutletCountReview } from "./outlet-count-review";
import {
    RequestAddItemRowSchema,
    type RequestAddItemRowDTO,
} from "../outlet-count.schema";

const VARIANCE_WARN_PCT = 20;

function varianceColor(variance: number | null, qtySystem: number): string {
    if (variance === null) return "";
    if (variance === 0) return "text-emerald-600";
    const pct = qtySystem > 0 ? Math.abs(variance / qtySystem) * 100 : 100;
    return pct >= VARIANCE_WARN_PCT ? "text-red-600 font-bold" : "text-amber-600";
}

// ── Add-item dialog ─────────────────────────────────────────────────────────
function AddItemDialog({
    open,
    onClose,
    sessionId,
}: {
    open: boolean;
    onClose: () => void;
    sessionId: number;
}) {
    const { addItemRow } = useFormOutletCount();
    const { options: fgOptions } = useFGPicker({ take: 500 });

    const form = useForm<RequestAddItemRowDTO>({
        resolver: zodResolver(RequestAddItemRowSchema),
    });

    const onSubmit = form.handleSubmit(async (data) => {
        try {
            await addItemRow.mutateAsync({ id: sessionId, body: data });
            onClose();
            form.reset();
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    const fgSelectOptions = fgOptions.map((f) => ({
        value: f.id,
        label: `${f.code} — ${f.name}`,
    }));

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Tambah Item FG</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <SelectForm
                        control={form.control}
                        name="fg_id"
                        label="FG"
                        placeholder="Pilih FG..."
                        options={fgSelectOptions}
                    />
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            className="bg-primary text-primary-foreground"
                            disabled={addItemRow.isPending}
                        >
                            {addItemRow.isPending ? "Menambah..." : "Tambah"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// ── Cancel dialog ────────────────────────────────────────────────────────────
function CancelDialog({
    open,
    isPending,
    onClose,
    onConfirm,
}: {
    open: boolean;
    isPending: boolean;
    onClose: () => void;
    onConfirm: (reason: string) => void;
}) {
    const [reason, setReason] = useState("");

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">
                        Batalkan Opname
                    </DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                    <label className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                        Alasan Pembatalan
                    </label>
                    <input
                        className="h-8 w-full rounded-md border border-border bg-background px-3 text-xs"
                        placeholder="Masukkan alasan..."
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                    />
                </div>
                <DialogFooter>
                    <Button type="button" variant="outline" size="sm" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        size="sm"
                        variant="destructive"
                        disabled={isPending || !reason.trim()}
                        onClick={() => onConfirm(reason)}
                    >
                        {isPending ? "Memproses..." : "Batalkan"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// ── Main detail ──────────────────────────────────────────────────────────────
type Props = { id: number };

export function OutletCountDetail({ id }: Props) {
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);
    const { session, isLoading } = useOutletCountDetail(id);
    const { setItemQty } = useFormOutletCount();
    const actions = useActionOutletCount();

    const [addItemOpen, setAddItemOpen] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);
    const [editingQty, setEditingQty] = useState<Record<number, string>>({});

    if (isLoading) {
        return (
            <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                    <div key={i} className="h-16 animate-pulse rounded-md bg-muted" />
                ))}
            </div>
        );
    }

    if (!session) {
        return <p className="text-sm text-muted-foreground">Session tidak ditemukan.</p>;
    }

    const s = session;
    const isCounting = s.status === "COUNTING";
    const isReconciling = s.status === "RECONCILING";
    const isReview = s.status === "REVIEW";
    const isFinished = s.status === "APPROVED" || s.status === "CANCELLED";

    const allCounted = s.items.every((it) => it.status !== "PENDING");

    const commitQty = (itemId: number) => {
        const raw = editingQty[itemId];
        if (raw === undefined) return;
        const val = parseInt(raw, 10);
        if (isNaN(val) || val < 0) return;
        setItemQty.mutate(
            { id, itemId, body: { qty_physical: val } },
            { onError: (err) => setError({ message: err.message || "Gagal simpan qty" }) },
        );
        setEditingQty((prev) => {
            const next = { ...prev };
            delete next[itemId];
            return next;
        });
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="bg-slate-50/50 border border-slate-200 rounded-2xl p-5 mb-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                    <div className="flex items-center gap-4">
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-10 w-10 rounded-xl bg-white shadow-sm border-slate-200 hover:bg-slate-50 transition-colors"
                            onClick={() => navigate({ to: "/inventory/count/outlet" })}
                        >
                            <ArrowLeft className="h-5 w-5 text-slate-600" />
                        </Button>
                        <div>
                            <div className="flex items-center gap-3 flex-wrap">
                                <h1 className="font-mono text-xl font-black text-slate-800 tracking-tight">{s.doc_number}</h1>
                                <OutletCountStatusBadge status={s.status} />
                                {s.revision_count > 0 && (
                                    <StatusPill className="bg-amber-100 text-amber-700 border-amber-200">Rev {s.revision_count}</StatusPill>
                                )}
                            </div>
                            <p className="text-[13px] text-slate-500 font-medium mt-1">
                                Opname Stok Outlet (POS MOKA) &middot; {s.location.code} — {s.location.name}
                            </p>
                        </div>
                    </div>

                    {/* Action buttons by state */}
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                        {s.status === "DRAFT" && (
                            <Button
                                size="sm"
                                className="h-9 px-4 gap-2 bg-primary text-primary-foreground font-bold rounded-lg shadow-sm"
                                onClick={() =>
                                    actions.start.mutate(id, {
                                        onError: (err) =>
                                            setError({ message: err.message || "Gagal memulai counting" }),
                                    })
                                }
                                disabled={actions.start.isPending}
                            >
                                <Play className="h-4 w-4" />
                                Mulai Counting
                            </Button>
                        )}
                        {isCounting && (
                            <>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-9 px-4 gap-2 font-bold rounded-lg bg-white border-slate-200"
                                    onClick={() => setAddItemOpen(true)}
                                >
                                    <Plus className="h-4 w-4" />
                                    Tambah Item
                                </Button>
                                <Button
                                    size="sm"
                                    className="h-9 px-4 gap-2 bg-primary text-primary-foreground font-bold rounded-lg shadow-sm"
                                    onClick={() =>
                                        actions.moveToReconciling.mutate(id, {
                                            onError: (err) =>
                                                setError({
                                                    message: err.message || "Gagal lanjut ke rekonsiliasi",
                                                }),
                                        })
                                    }
                                    disabled={actions.moveToReconciling.isPending || !allCounted}
                                    title={!allCounted ? "Semua item harus dihitung dulu" : undefined}
                                >
                                    <ArrowRight className="h-4 w-4" />
                                    Lanjut → Rekonsiliasi
                                </Button>
                            </>
                        )}
                        {isFinished && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-9 px-4 gap-2 font-bold rounded-lg bg-white border-slate-200"
                                onClick={() =>
                                    actions.exportCsv.mutate(id, {
                                        onError: (err) =>
                                            setError({ message: err.message || "Gagal export" }),
                                    })
                                }
                                disabled={actions.exportCsv.isPending}
                            >
                                <Download className="h-4 w-4" />
                                Export CSV
                            </Button>
                        )}
                        {(s.status === "DRAFT" || isCounting || isReconciling || isReview) && (
                            <Button
                                size="sm"
                                variant="ghost"
                                className="h-9 px-4 gap-2 font-bold rounded-lg text-red-600 hover:bg-red-50"
                                onClick={() => setCancelOpen(true)}
                            >
                                <XCircle className="h-4 w-4" />
                                Batalkan
                            </Button>
                        )}
                    </div>
                </div>

                {/* Stats Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-blue-500" />} label="Tgl Terjadwal">
                        {s.scheduled_for ? format(s.scheduled_for, "dd MMM yyyy") : "-"}
                    </InfoTile>
                    <InfoTile icon={<User className="h-3.5 w-3.5 text-indigo-500" />} label="PIC Pelaksana">
                        {s.pic_account?.name || s.pic_account?.email || "-"}
                    </InfoTile>
                    <InfoTile icon={<AlertTriangle className="h-3.5 w-3.5 text-amber-500" />} label="Progress Count">
                        <span className="font-mono text-slate-900 tabular-nums">
                            {s.counted_count} / {s.items_count}
                        </span>
                        <span className="ml-2 text-[10px] text-slate-400 font-black uppercase tracking-widest">SKU</span>
                    </InfoTile>
                    <InfoTile icon={<Scale className="h-3.5 w-3.5 text-emerald-500" />} label="Total Selisih">
                        <span className={cn("font-mono tabular-nums", s.variance_total === 0 ? "text-emerald-600" : "text-red-600")}>
                            {s.variance_total > 0 ? "+" : ""}{s.variance_total.toLocaleString("id-ID")}
                        </span>
                        <span className="ml-2 text-[10px] text-slate-400 font-black uppercase tracking-widest">PCS</span>
                    </InfoTile>
                </div>
            </div>

            {/* Accuracy Row (Only if APPROVED) */}
            {s.status === "APPROVED" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <InfoCard icon={<CheckCircle2 className="h-4 w-4" />} label="Akurasi Opname" accent="text-emerald-600">
                        <div className="flex items-end gap-3">
                            <span className="text-3xl font-black text-slate-800 font-mono">
                                {s.accuracy_rate !== null ? `${s.accuracy_rate.toFixed(1)}%` : "—"}
                            </span>
                            <span className="text-xs text-slate-400 font-bold pb-1">Match Rate</span>
                        </div>
                    </InfoCard>
                </div>
            )}

            {/* POS MOKA active banner — COUNTING + RECONCILING */}
            {(isCounting || isReconciling) && (
                <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                    <div className="relative p-2 bg-amber-100 rounded-lg">
                        <span className="absolute right-1 top-1 flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
                        </span>
                        <Store className="h-5 w-5 text-amber-600" />
                    </div>
                    <div>
                        <p className="text-sm font-bold text-amber-900">POS MOKA tetap aktif</p>
                        <p className="text-xs text-amber-700 mt-0.5">Counting sedang berjalan — penjualan masih tercatat.</p>
                    </div>
                </div>
            )}

            {/* Notes */}
            {s.notes && (
                <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm italic">
                    <span className="font-black uppercase text-[10px] tracking-widest text-slate-400 not-italic block mb-1">Catatan Internal</span>
                    {s.notes}
                </p>
            )}

            {/* State-specific content */}
            {isReconciling && <OutletCountReconciling id={id} session={s} />}
            {isReview && <OutletCountReview id={id} session={s} />}

            {/* COUNTING: inline qty table */}
            {isCounting && (
                <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                    <div className="flex items-center gap-3 px-5 py-4 bg-slate-50 border-b border-slate-100">
                        <div className="p-2 bg-indigo-50 rounded-lg">
                            <Plus className="h-4 w-4 text-indigo-600" />
                        </div>
                        <span className="text-sm font-black text-slate-800 uppercase tracking-tight">Daftar Item Opname</span>
                        <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                            {s.items.length} item total
                        </span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="border-b border-slate-100 bg-slate-50/30">
                                    <th className="px-5 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">Produk (FG)</th>
                                    <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Qty Sistem</th>
                                    <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Qty Fisik</th>
                                    <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Selisih</th>
                                    <th className="px-5 py-3 text-center font-black uppercase tracking-widest text-slate-400 text-[9px]">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {s.items.map((item) => {
                                    const physicalVal =
                                        editingQty[item.id] !== undefined
                                            ? parseInt(editingQty[item.id], 10)
                                            : item.qty_physical;
                                    const previewVariance =
                                        physicalVal !== null && !isNaN(physicalVal as number)
                                            ? (physicalVal as number) - item.qty_system_start
                                            : null;
                                    const pct = item.qty_system_start > 0 && previewVariance !== null
                                        ? Math.abs(previewVariance / item.qty_system_start) * 100
                                        : 0;
                                    const isHighVariance = pct >= VARIANCE_WARN_PCT;
                                    return (
                                        <tr
                                            key={item.id}
                                            className={cn(
                                                "border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors",
                                                isHighVariance && previewVariance !== null && previewVariance !== 0 ? "bg-amber-50/30" : "",
                                            )}
                                        >
                                            <td className="px-5 py-4">
                                                <p className="font-mono font-black text-slate-800 text-[13px]">{item.fg.code}</p>
                                                <p className="text-slate-500 font-medium">{item.fg.name}</p>
                                            </td>
                                            <td className="px-5 py-4 text-right font-mono font-black text-slate-600 text-[13px] tabular-nums">
                                                {item.qty_system_start.toLocaleString("id-ID")}
                                            </td>
                                            <td className="px-5 py-4 text-right">
                                                <input
                                                    type="number"
                                                    step="1"
                                                    min={0}
                                                    value={
                                                        editingQty[item.id] !== undefined
                                                            ? editingQty[item.id]
                                                            : (item.qty_physical ?? "")
                                                    }
                                                    onChange={(e) =>
                                                        setEditingQty((prev) => ({
                                                            ...prev,
                                                            [item.id]: e.target.value,
                                                        }))
                                                    }
                                                    onBlur={() => commitQty(item.id)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter") commitQty(item.id);
                                                    }}
                                                    className="h-8 w-24 rounded-lg border border-slate-200 bg-white px-3 text-right font-mono text-xs font-black focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                                                />
                                            </td>
                                            <td className="px-5 py-4 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {isHighVariance && previewVariance !== null && previewVariance !== 0 && (
                                                        <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                                                    )}
                                                    <span className={cn("font-mono font-black text-[13px] tabular-nums", varianceColor(previewVariance, item.qty_system_start))}>
                                                        {previewVariance === null
                                                            ? "—"
                                                            : `${previewVariance > 0 ? "+" : ""}${previewVariance.toLocaleString("id-ID")}`}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-5 py-4 text-center">
                                                <StatusPill
                                                    className={cn(
                                                        item.status === "PENDING" && "bg-slate-100 text-slate-600 border-slate-200",
                                                        item.status === "COUNTED" && "bg-blue-100 text-blue-700 border-blue-200",
                                                    )}
                                                >
                                                    {item.status}
                                                </StatusPill>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* APPROVED/CANCELLED: read-only table with all columns */}
            {isFinished && (
                <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                    <div className="flex items-center gap-3 px-5 py-4 bg-slate-50 border-b border-slate-100">
                        <div className="p-2 bg-indigo-50 rounded-lg">
                            <Plus className="h-4 w-4 text-indigo-600" />
                        </div>
                        <span className="text-sm font-black text-slate-800 uppercase tracking-tight">Rincian Hasil Opname</span>
                        <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                            {s.items.length} item total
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
                                </tr>
                            </thead>
                            <tbody>
                                {s.items.map((item) => {
                                    const pct = item.qty_system_start > 0 && item.qty_variance !== null
                                        ? Math.abs(item.qty_variance / item.qty_system_start) * 100
                                        : 0;
                                    const isHighVariance = pct >= VARIANCE_WARN_PCT;
                                    return (
                                        <tr
                                            key={item.id}
                                            className={cn(
                                                "border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors",
                                                isHighVariance && item.qty_variance !== null && item.qty_variance !== 0 ? "bg-amber-50/30" : "",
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
                                                    {isHighVariance && item.qty_variance !== null && item.qty_variance !== 0 && (
                                                        <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                                                    )}
                                                    <span className={cn("font-mono font-black text-[13px] tabular-nums", varianceColor(item.qty_variance, item.qty_system_start))}>
                                                        {item.qty_variance === null
                                                            ? "—"
                                                            : `${item.qty_variance > 0 ? "+" : ""}${item.qty_variance.toLocaleString("id-ID")}`}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-5 py-4 text-center">
                                                <StatusPill
                                                    className={cn(
                                                        item.status === "APPROVED" && "bg-green-100 text-green-700 border-green-200",
                                                        item.status === "REJECTED" && "bg-red-100 text-red-700 border-red-200",
                                                        item.status === "RECONCILED" && "bg-purple-100 text-purple-700 border-purple-200",
                                                        item.status === "COUNTED" && "bg-blue-100 text-blue-700 border-blue-200",
                                                        item.status === "PENDING" && "bg-slate-100 text-slate-600 border-slate-200",
                                                    )}
                                                >
                                                    {item.status}
                                                </StatusPill>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <AddItemDialog
                open={addItemOpen}
                onClose={() => setAddItemOpen(false)}
                sessionId={id}
            />

            <CancelDialog
                open={cancelOpen}
                isPending={actions.cancel.isPending}
                onClose={() => setCancelOpen(false)}
                onConfirm={(reason) => {
                    actions.cancel.mutate(
                        { id, body: { reason } },
                        {
                            onSuccess: () => {
                                setCancelOpen(false);
                                navigate({ to: "/inventory/count/outlet" });
                            },
                            onError: (err) =>
                                setError({ message: err.message || "Gagal membatalkan" }),
                        },
                    );
                }}
            />
        </div>
    );
}
