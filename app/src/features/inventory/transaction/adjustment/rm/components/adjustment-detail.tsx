import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
    ArrowLeft, Send, CheckCircle2, XCircle, RotateCcw, Download,
    Plus, Trash2, User, AlertTriangle, FileText, Clock, Calendar,
    Package, TrendingUp, TrendingDown, MapPin,
} from "lucide-react";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { cn } from "@/lib/utils";
import { ParseDate } from "@/lib/utils";
import { InfoTile } from "@/components/ui/info-tile";
import { useRMPicker } from "@/features/master/rm/use.rm-picker";
import { useAdjustmentDetail, useFormAdjustment, useActionAdjustment } from "../use.adjustment";
import { AdjustmentStatusBadge } from "./table/columns";
import { ReasonDialog } from "./reason-dialog";
import {
    RequestAdjustmentItemSchema,
    type RequestAdjustmentItemDTO,
    type AdjustmentItemStatusDTO,
    type AdjustmentStatusDTO,
} from "../adjustment.schema";

const LIST_ROUTE = "/inventory/transaction/adjustment/rm";
const fmt = (n: number): string => n.toFixed(2);

const ITEM_STATUS_STYLE: Record<AdjustmentItemStatusDTO, string> = {
    PENDING:   "bg-zinc-100 text-zinc-600",
    SUBMITTED: "bg-blue-100 text-blue-700",
    APPROVED:  "bg-green-100 text-green-700",
    REJECTED:  "bg-red-100 text-red-700",
};

const VARIANCE_WARN_PCT = 20;

// ── Lifecycle stepper ────────────────────────────────────────────────────────
function LifecycleStepper({ status }: { status: AdjustmentStatusDTO }) {
    const isRejected = status === "REJECTED";
    const isCancelled = status === "CANCELLED";
    const activeIndex = status === "DRAFT" ? 0 : status === "PENDING" ? 1 : 2;
    const steps = [
        { label: "Draft", icon: FileText },
        { label: "Menunggu", icon: Clock },
        { label: isRejected ? "Ditolak" : "Disetujui", icon: isRejected ? XCircle : CheckCircle2 },
    ];
    return (
        <div className="flex items-center gap-1.5">
            {steps.map((step, i) => {
                const reached = !isCancelled && i <= activeIndex;
                const danger = isRejected && i === 2;
                const Icon = step.icon;
                return (
                    <div key={step.label} className="flex items-center gap-1.5">
                        <div
                            className={cn(
                                "flex items-center gap-1.5 rounded-full border px-2.5 py-1",
                                danger
                                    ? "border-red-200 bg-red-50 text-red-600"
                                    : reached
                                        ? "border-primary/30 bg-primary/10 text-primary"
                                        : "border-slate-200 bg-white text-slate-400",
                            )}
                        >
                            <Icon className="h-3 w-3" />
                            <span className="text-[10px] font-black uppercase tracking-widest">{step.label}</span>
                        </div>
                        {i < steps.length - 1 && (
                            <span
                                className={cn(
                                    "h-px w-4",
                                    !isCancelled && i < activeIndex ? "bg-primary/40" : "bg-slate-200",
                                )}
                            />
                        )}
                    </div>
                );
            })}
            {isCancelled && (
                <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    <XCircle className="h-3 w-3" /> Dibatalkan
                </span>
            )}
        </div>
    );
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
    const { addItem } = useFormAdjustment();
    const { options: rmOptions } = useRMPicker({ take: 500 });

    const form = useForm<RequestAdjustmentItemDTO>({
        resolver: zodResolver(RequestAdjustmentItemSchema),
        defaultValues: { item_reason: "" },
    });

    const onSubmit = form.handleSubmit(async (data) => {
        try {
            await addItem.mutateAsync({
                id: sessionId,
                body: { ...data, item_reason: data.item_reason?.trim() ? data.item_reason : undefined },
            });
            onClose();
            form.reset({ item_reason: "" });
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    const rmSelectOptions = rmOptions.map((r) => ({
        value: r.id,
        label: r.barcode ? `${r.barcode} — ${r.name}` : r.name,
    }));

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Tambah Item RM</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <SelectForm
                        control={form.control}
                        name="entity_id"
                        label="Raw Material"
                        placeholder="Pilih RM..."
                        options={rmSelectOptions}
                    />
                    <InputForm
                        control={form.control}
                        name="qty_after"
                        label="Qty Target"
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder="0.00"
                    />
                    <InputForm
                        control={form.control}
                        name="item_reason"
                        label="Alasan Item (opsional)"
                        placeholder="Keterangan item..."
                    />
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button
                            type="submit"
                            size="sm"
                            className="bg-primary text-primary-foreground"
                            disabled={addItem.isPending}
                        >
                            {addItem.isPending ? "Menambah..." : "Tambah"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// ── Main detail component ────────────────────────────────────────────────────
type Props = { id: number };

export function AdjustmentDetail({ id }: Props) {
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);
    const { session, isLoading } = useAdjustmentDetail(id);
    const { updateItem, removeItem } = useFormAdjustment();
    const actions = useActionAdjustment();

    const [addItemOpen, setAddItemOpen] = useState(false);
    const [rejectOpen, setRejectOpen] = useState(false);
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
        return <p className="text-sm text-muted-foreground">Sesi tidak ditemukan.</p>;
    }

    const s = session;
    const isDraft = s.status === "DRAFT";
    const isPending = s.status === "PENDING";
    const isRejected = s.status === "REJECTED";
    const canCancel = isDraft || isPending || isRejected;

    const goBack = () => navigate({ to: LIST_ROUTE });

    const handleSubmit = () =>
        actions.submit.mutate(id, {
            onError: (err) => setError({ message: err.message || "Gagal submit" }),
        });

    const handleApprove = () =>
        actions.approve.mutate(id, {
            onError: (err) => setError({ message: err.message || "Gagal approve" }),
        });

    const handleRevise = () =>
        actions.revise.mutate(id, {
            onError: (err) => setError({ message: err.message || "Gagal revisi" }),
        });

    const handleExport = () =>
        actions.exportCsv.mutate(
            { id, code: s.code },
            { onError: (err) => setError({ message: err.message || "Gagal export" }) },
        );

    const handleRemoveItem = (itemId: number) =>
        removeItem.mutate(
            { id, itemId },
            { onError: (err) => setError({ message: err.message || "Gagal hapus item" }) },
        );

    const commitQty = (itemId: number, currentReason: string | null) => {
        const raw = editingQty[itemId];
        if (raw === undefined) return;
        const val = parseFloat(raw);
        setEditingQty((prev) => {
            const next = { ...prev };
            delete next[itemId];
            return next;
        });
        if (isNaN(val) || val < 0) return;
        updateItem.mutate(
            { id, itemId, body: { qty_after: val, item_reason: currentReason ?? undefined } },
            { onError: (err) => setError({ message: err.message || "Gagal simpan qty" }) },
        );
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="bg-slate-50/50 border border-slate-200 rounded-2xl p-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-10 w-10 rounded-xl bg-white shadow-sm border-slate-200 hover:bg-slate-50 transition-colors"
                            onClick={goBack}
                        >
                            <ArrowLeft className="h-5 w-5 text-slate-600" />
                        </Button>
                        <div>
                            <div className="flex items-center gap-3 flex-wrap">
                                <h1 className="font-mono text-xl font-black text-slate-800 tracking-tight">{s.code}</h1>
                                <AdjustmentStatusBadge status={s.status} />
                                {s.revision_count > 0 && (
                                    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-100 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-700">
                                        Rev {s.revision_count}
                                    </span>
                                )}
                            </div>
                            <p className="text-[13px] text-slate-500 font-medium mt-1">
                                Penyesuaian Stok &middot; {s.location.name}
                            </p>
                        </div>
                    </div>

                    {/* Action buttons by state */}
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                        {isDraft && (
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
                                    onClick={handleSubmit}
                                    disabled={actions.submit.isPending || s.items.length === 0}
                                    title={s.items.length === 0 ? "Tambah minimal 1 item" : undefined}
                                >
                                    <Send className="h-4 w-4" />
                                    Submit
                                </Button>
                            </>
                        )}
                        {isPending && (
                            <>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-9 px-4 gap-2 font-bold rounded-lg border-red-300 text-red-600 hover:bg-red-50"
                                    onClick={() => setRejectOpen(true)}
                                    disabled={actions.reject.isPending}
                                >
                                    <XCircle className="h-4 w-4" />
                                    Tolak
                                </Button>
                                <Button
                                    size="sm"
                                    className="h-9 px-4 gap-2 bg-green-600 text-white font-bold rounded-lg shadow-sm hover:bg-green-700 border-none"
                                    onClick={handleApprove}
                                    disabled={actions.approve.isPending}
                                >
                                    <CheckCircle2 className="h-4 w-4" />
                                    Setujui
                                </Button>
                            </>
                        )}
                        {isRejected && (
                            <Button
                                size="sm"
                                className="h-9 px-4 gap-2 bg-primary text-primary-foreground font-bold rounded-lg shadow-sm"
                                onClick={handleRevise}
                                disabled={actions.revise.isPending}
                            >
                                <RotateCcw className="h-4 w-4" />
                                Revisi
                            </Button>
                        )}
                        {s.status === "APPROVED" && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-9 px-4 gap-2 font-bold rounded-lg bg-white border-slate-200"
                                onClick={handleExport}
                                disabled={actions.exportCsv.isPending}
                            >
                                <Download className="h-4 w-4" />
                                Export CSV
                            </Button>
                        )}
                        {canCancel && (
                            <Button
                                size="sm"
                                variant="ghost"
                                className="h-9 px-4 gap-2 font-bold rounded-lg text-red-600 hover:bg-red-50 hover:text-red-700"
                                onClick={() => setCancelOpen(true)}
                            >
                                <XCircle className="h-4 w-4" />
                                Batalkan
                            </Button>
                        )}
                    </div>
                </div>

                {/* Lifecycle stepper */}
                <div className="mt-5">
                    <LifecycleStepper status={s.status} />
                </div>

                {/* Metadata tiles */}
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <InfoTile icon={<MapPin className="h-3.5 w-3.5 text-blue-500" />} label="Lokasi">
                        <span className="font-mono">{s.location.code}</span>
                        <span className="ml-2 font-medium text-slate-500">{s.location.name}</span>
                    </InfoTile>
                    <InfoTile icon={<User className="h-3.5 w-3.5 text-indigo-500" />} label="Dibuat Oleh">
                        {s.created_by}
                    </InfoTile>
                    <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-amber-500" />} label="Tgl Dibuat">
                        {ParseDate(s.created_at)}
                    </InfoTile>
                </div>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <InfoTile icon={<Package className="h-3.5 w-3.5 text-slate-500" />} label="Total Item">
                    <span className="font-mono text-lg">{s.items_count}</span>
                </InfoTile>
                <InfoTile icon={<TrendingUp className="h-3.5 w-3.5 text-emerald-500" />} label="Delta IN">
                    <span className="font-mono text-lg text-emerald-600">+{fmt(s.total_delta_in)}</span>
                </InfoTile>
                <InfoTile icon={<TrendingDown className="h-3.5 w-3.5 text-red-500" />} label="Delta OUT">
                    <span className="font-mono text-lg text-red-600">-{fmt(s.total_delta_out)}</span>
                </InfoTile>
            </div>

            {/* Reason / notes */}
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2">
                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Alasan</p>
                <p className="text-xs text-foreground">{s.reason}</p>
                {s.notes && <p className="mt-1 text-xs text-muted-foreground">{s.notes}</p>}
            </div>

            {/* Reject reason banner */}
            {isRejected && s.reject_reason && (
                <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2">
                    <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                    <div>
                        <p className="text-[10px] font-extrabold uppercase text-red-700">Ditolak</p>
                        <p className="text-xs text-red-700">{s.reject_reason}</p>
                        {s.rejected_at && (
                            <p className="text-[10px] text-red-500">{ParseDate(s.rejected_at)}</p>
                        )}
                    </div>
                </div>
            )}

            {/* Cancel reason banner */}
            {s.status === "CANCELLED" && s.cancel_reason && (
                <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                    <XCircle className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                        <p className="text-[10px] font-extrabold uppercase text-slate-600">Dibatalkan</p>
                        <p className="text-xs text-slate-600">{s.cancel_reason}</p>
                    </div>
                </div>
            )}

            {/* Items table */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                <div className="flex items-center gap-3 px-5 py-4 bg-slate-50 border-b border-slate-100">
                    <div className="p-2 bg-indigo-50 rounded-lg">
                        <Package className="h-4 w-4 text-indigo-600" />
                    </div>
                    <span className="text-sm font-black text-slate-800 uppercase tracking-tight">Daftar Item</span>
                    <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        {s.items.length} item total
                    </span>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/30">
                                <th className="px-5 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">Item</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Qty Sistem</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Qty Target</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Delta</th>
                                <th className="px-5 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">Alasan</th>
                                <th className="px-5 py-3 text-center font-black uppercase tracking-widest text-slate-400 text-[9px]">Status</th>
                                {isDraft && (
                                    <th className="px-5 py-3 text-center font-black uppercase tracking-widest text-slate-400 text-[9px]">Aksi</th>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {s.items.length === 0 && (
                                <tr>
                                    <td colSpan={isDraft ? 7 : 6} className="px-5 py-10 text-center text-slate-400">
                                        Belum ada item. {isDraft && "Klik \"Tambah Item\" untuk menambah."}
                                    </td>
                                </tr>
                            )}
                            {s.items.map((item) => {
                                const isEditing = editingQty[item.id] !== undefined;
                                const pct = item.qty_before > 0 ? Math.abs(item.delta / item.qty_before) * 100 : 0;
                                const isHighVariance = pct >= VARIANCE_WARN_PCT;
                                return (
                                    <tr
                                        key={item.id}
                                        className={cn(
                                            "border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors",
                                            isHighVariance && item.delta !== 0 ? "bg-amber-50/30" : "",
                                        )}
                                    >
                                        <td className="px-5 py-4">
                                            <p className="font-bold text-slate-800">{item.entity.name}</p>
                                            {item.entity.code && (
                                                <p className="font-mono text-[10px] text-slate-400">{item.entity.code}</p>
                                            )}
                                            {item.entity.unit && (
                                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">{item.entity.unit}</span>
                                            )}
                                        </td>

                                        <td className="px-5 py-4 text-right font-mono font-black text-slate-600 text-[13px]">
                                            {fmt(item.qty_before)}
                                        </td>

                                        <td className="px-5 py-4 text-right">
                                            {isDraft ? (
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min={0}
                                                    value={isEditing ? editingQty[item.id] : item.qty_after}
                                                    onChange={(e) =>
                                                        setEditingQty((prev) => ({
                                                            ...prev,
                                                            [item.id]: e.target.value,
                                                        }))
                                                    }
                                                    onBlur={() => commitQty(item.id, item.item_reason)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter") commitQty(item.id, item.item_reason);
                                                    }}
                                                    className="h-8 w-24 rounded-lg border border-slate-200 bg-white px-3 text-right font-mono text-xs font-black focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                                                />
                                            ) : (
                                                <span className="font-mono font-black text-slate-900 text-[13px]">{fmt(item.qty_after)}</span>
                                            )}
                                        </td>

                                        <td className="px-5 py-4 text-right">
                                            <div className="flex items-center justify-end gap-1.5">
                                                {isHighVariance && item.delta !== 0 && (
                                                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                                                )}
                                                <span
                                                    className={cn(
                                                        "font-mono font-black text-[13px]",
                                                        item.mode === "IN" ? "text-emerald-600" : "text-red-600",
                                                    )}
                                                >
                                                    {item.delta > 0 ? "+" : ""}{fmt(item.delta)}
                                                </span>
                                                <span
                                                    className={cn(
                                                        "inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-black uppercase",
                                                        item.mode === "IN" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700",
                                                    )}
                                                >
                                                    {item.mode}
                                                </span>
                                            </div>
                                        </td>

                                        <td className="px-5 py-4 text-left text-slate-500">
                                            {item.item_reason ?? "—"}
                                        </td>

                                        <td className="px-5 py-4 text-center">
                                            <span
                                                className={cn(
                                                    "inline-flex items-center rounded px-2 py-0.5 text-[10px] font-black uppercase",
                                                    ITEM_STATUS_STYLE[item.status],
                                                )}
                                            >
                                                {item.status}
                                            </span>
                                        </td>

                                        {isDraft && (
                                            <td className="px-5 py-4 text-center">
                                                <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-8 w-8 text-red-600 hover:bg-red-50 rounded-lg"
                                                    onClick={() => handleRemoveItem(item.id)}
                                                    disabled={removeItem.isPending}
                                                    title="Hapus item"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            <AddItemDialog open={addItemOpen} onClose={() => setAddItemOpen(false)} sessionId={id} />

            <ReasonDialog
                open={rejectOpen}
                title="Tolak Adjustment"
                label="Alasan Penolakan"
                confirmLabel="Tolak"
                pendingLabel="Memproses..."
                isPending={actions.reject.isPending}
                onClose={() => setRejectOpen(false)}
                onConfirm={(reason) =>
                    actions.reject.mutate(
                        { id, body: { reason } },
                        {
                            onSuccess: () => setRejectOpen(false),
                            onError: (err) => setError({ message: err.message || "Gagal menolak" }),
                        },
                    )
                }
            />

            <ReasonDialog
                open={cancelOpen}
                title="Batalkan Adjustment"
                label="Alasan Pembatalan"
                confirmLabel="Batalkan"
                pendingLabel="Memproses..."
                isPending={actions.cancel.isPending}
                onClose={() => setCancelOpen(false)}
                onConfirm={(reason) =>
                    actions.cancel.mutate(
                        { id, body: { reason } },
                        {
                            onSuccess: () => {
                                setCancelOpen(false);
                                goBack();
                            },
                            onError: (err) => setError({ message: err.message || "Gagal membatalkan" }),
                        },
                    )
                }
            />
        </div>
    );
}
