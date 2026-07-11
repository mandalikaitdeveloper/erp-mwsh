import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import {
    ArrowLeft, Play, Send, CheckCircle2, XCircle, Download,
    Plus, Trash2, AlertTriangle, User, Calendar, Scale,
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
import { useFGPicker } from "@/features/master/fg/use.fg-picker";
import { useRMPicker } from "@/features/master/rm/use.rm-picker";
import { InfoTile } from "@/components/ui/info-tile";
import { InfoCard } from "@/components/ui/info-card";
import { StatusPill } from "@/components/ui/status-pill";
import {
    useWarehouseCountDetail,
    useFormWarehouseCount,
    useActionWarehouseCount,
} from "../use.warehouse-count";
import { WAREHOUSE_COUNT_CONFIG } from "../warehouse-count.config";
import { WarehouseCountStatusBadge } from "./table/columns";
import {
    RequestRejectItemSchema, RequestAddItemRowSchema,
    type RequestRejectItemDTO, type RequestAddItemRowDTO,
    type ResponseWarehouseCountItemDTO, type WarehouseCountEntityTypeDTO,
} from "../warehouse-count.schema";

const VARIANCE_WARN_PCT = 20;

function varianceColor(variance: number | null, qtySystem: number) {
    if (variance === null) return "";
    if (variance === 0) return "text-green-600";
    const pct = qtySystem > 0 ? Math.abs(variance / qtySystem) * 100 : 100;
    return pct >= VARIANCE_WARN_PCT ? "text-red-600 font-bold" : "text-amber-600";
}

type EntityOption = { id: number; code: string; name: string };

// Entity (FG/RM) picker — both hooks run (rules-of-hooks); we select the active set.
// FG items carry `code`, RM items carry `barcode`; normalize to a common shape.
function useEntityOptions(entityType: WarehouseCountEntityTypeDTO): EntityOption[] {
    const fg = useFGPicker({ take: 500 });
    const rm = useRMPicker({ take: 500 });
    if (entityType === "FG") {
        return fg.options.map((o) => ({ id: o.id, code: o.code ?? "", name: o.name }));
    }
    return rm.options.map((o) => ({ id: o.id, code: o.barcode ?? "", name: o.name }));
}

// ── Add-item dialog ─────────────────────────────────────────────────────────
function AddItemDialog({
    entityType, open, onClose, sessionId,
}: {
    entityType: WarehouseCountEntityTypeDTO;
    open: boolean;
    onClose: () => void;
    sessionId: number;
}) {
    const cfg = WAREHOUSE_COUNT_CONFIG[entityType];
    const { addItemRow } = useFormWarehouseCount(entityType);
    const options = useEntityOptions(entityType);

    const form = useForm<RequestAddItemRowDTO>({ resolver: zodResolver(RequestAddItemRowSchema) });

    const onSubmit = form.handleSubmit(async (data) => {
        try {
            await addItemRow.mutateAsync({ id: sessionId, body: data });
            onClose();
            form.reset();
        } catch (err) {
            handleApiFormError(err, form.setError);
        }
    });

    const selectOptions = options.map((o) => ({ value: o.id, label: `${o.code} — ${o.name}` }));

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Tambah Item {cfg.entityNoun}</DialogTitle>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <SelectForm
                        control={form.control}
                        name="entity_id"
                        label={cfg.entityNoun}
                        placeholder={`Pilih ${cfg.entityNoun}...`}
                        options={selectOptions}
                    />
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground" disabled={addItemRow.isPending}>
                            {addItemRow.isPending ? "Menambah..." : "Tambah"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// ── Reject-item dialog ───────────────────────────────────────────────────────
function RejectItemDialog({
    entityType, open, item, sessionId, onClose,
}: {
    entityType: WarehouseCountEntityTypeDTO;
    open: boolean;
    item: ResponseWarehouseCountItemDTO | null;
    sessionId: number;
    onClose: () => void;
}) {
    const { rejectItem } = useActionWarehouseCount(entityType);
    const form = useForm<RequestRejectItemDTO>({ resolver: zodResolver(RequestRejectItemSchema) });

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
                            Item: <span className="font-mono font-bold text-foreground">{item.entity.code}</span> — {item.entity.name}
                        </p>
                    )}
                    <InputForm control={form.control} name="note" label="Alasan Reject" placeholder="Jelaskan alasan..." />
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" variant="destructive" disabled={rejectItem.isPending}>
                            {rejectItem.isPending ? "Mereject..." : "Reject Item"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// ── Cancel dialog ────────────────────────────────────────────────────────────
function CancelDialog({
    open, isPending, onClose, onConfirm,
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
                    <DialogTitle className="text-sm font-extrabold uppercase">Batalkan Opname</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                    <label className="block text-[10px] font-extrabold uppercase text-muted-foreground">Alasan Pembatalan</label>
                    <input
                        className="h-8 w-full rounded-md border border-border bg-background px-3 text-xs"
                        placeholder="Masukkan alasan..."
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                    />
                </div>
                <DialogFooter>
                    <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                    <Button size="sm" variant="destructive" disabled={isPending || !reason.trim()} onClick={() => onConfirm(reason)}>
                        {isPending ? "Memproses..." : "Batalkan"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// ── Main detail component ────────────────────────────────────────────────────
type Props = { entityType: WarehouseCountEntityTypeDTO; id: number };

export function WarehouseCountDetail({ entityType, id }: Props) {
    const cfg = WAREHOUSE_COUNT_CONFIG[entityType];
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);
    const { session, isLoading } = useWarehouseCountDetail(entityType, id);
    const { setItemQty, deleteItemRow } = useFormWarehouseCount(entityType);
    const actions = useActionWarehouseCount(entityType);

    const [addItemOpen, setAddItemOpen] = useState(false);
    const [rejectItem, setRejectItem] = useState<ResponseWarehouseCountItemDTO | null>(null);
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
    const isReview = s.status === "REVIEW";
    const hasRejected = s.items.some((it) => it.status === "REJECTED");

    const handleStartCounting = () => {
        actions.start.mutate(id, { onError: (err) => setError({ message: err.message || "Gagal memulai counting" }) });
    };

    const handleSubmit = () => {
        actions.submit.mutate(id, { onError: (err) => setError({ message: err.message || "Gagal submit" }) });
    };

    const handleApprove = () => {
        actions.approve.mutate(id, { onError: (err) => setError({ message: err.message || "Gagal approve" }) });
    };

    const handleExport = () => {
        actions.exportCsv.mutate(
            { location_id: s.location.id, status: "APPROVED" },
            { onError: (err) => setError({ message: err.message || "Gagal export" }) },
        );
    };

    const handleDeleteItem = (itemId: number) => {
        deleteItemRow.mutate({ id, itemId }, { onError: (err) => setError({ message: err.message || "Gagal hapus item" }) });
    };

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
                            onClick={() => navigate({ to: cfg.routePath })}
                        >
                            <ArrowLeft className="h-5 w-5 text-slate-600" />
                        </Button>
                        <div>
                            <div className="flex items-center gap-3 flex-wrap">
                                <h1 className="font-mono text-xl font-black text-slate-800 tracking-tight">{s.doc_number}</h1>
                                <WarehouseCountStatusBadge status={s.status} />
                                {s.revision_count > 0 && (
                                    <StatusPill className="bg-amber-100 text-amber-700 border-amber-200">Rev {s.revision_count}</StatusPill>
                                )}
                            </div>
                            <p className="text-[13px] text-slate-500 font-medium mt-1">
                                {cfg.subtitle} &middot; {s.location.name}
                            </p>
                        </div>
                    </div>

                    {/* Action buttons by state */}
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                        {s.status === "DRAFT" && (
                            <Button
                                size="sm"
                                className="h-9 px-4 gap-2 bg-primary text-primary-foreground font-bold rounded-lg shadow-sm"
                                onClick={handleStartCounting}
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
                                    onClick={handleSubmit}
                                    disabled={actions.submit.isPending}
                                >
                                    <Send className="h-4 w-4" />
                                    Submit Review
                                </Button>
                            </>
                        )}
                        {isReview && (
                            <Button
                                size="sm"
                                className="h-9 px-4 gap-2 bg-green-600 text-white font-bold rounded-lg shadow-sm hover:bg-green-700 border-none"
                                onClick={handleApprove}
                                disabled={actions.approve.isPending}
                                title={hasRejected ? "Item REJECTED tidak akan di-commit" : "Setujui & commit koreksi stok"}
                            >
                                <CheckCircle2 className="h-4 w-4" />
                                Setujui Opname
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
                        {(s.status === "DRAFT" || isCounting || isReview) && (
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
                        <span className="font-mono text-slate-900">
                            {s.items.filter((i) => i.qty_physical !== null).length} / {s.items.length}
                        </span>
                        <span className="ml-2 text-[10px] text-slate-400 font-black uppercase tracking-widest">SKU</span>
                    </InfoTile>
                    <InfoTile icon={<Scale className="h-3.5 w-3.5 text-emerald-500" />} label="Total Variance">
                        <span className={cn("font-mono", s.variance_total === 0 ? "text-emerald-600" : "text-red-600")}>
                            {s.variance_total > 0 ? "+" : ""}{s.variance_total.toLocaleString("id-ID")}
                        </span>
                        <span className="ml-2 text-[10px] text-slate-400 font-black uppercase tracking-widest">{cfg.qtyUnitLabel}</span>
                    </InfoTile>
                </div>
            </div>

            {/* Accuracy Row (Only if APPROVED) */}
            {s.status === "APPROVED" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <InfoCard icon={<CheckCircle2 className="h-4 w-4" />} label="Akurasi Kuantitas" accent="text-emerald-600">
                        <div className="flex items-end gap-3">
                            <span className="text-3xl font-black text-slate-800 font-mono">
                                {s.accuracy_qty !== null ? `${s.accuracy_qty.toFixed(1)}%` : "—"}
                            </span>
                            <span className="text-xs text-slate-400 font-bold pb-1">Match Rate</span>
                        </div>
                    </InfoCard>
                    <InfoCard icon={<CheckCircle2 className="h-4 w-4" />} label="Akurasi Item (SKU)" accent="text-blue-600">
                        <div className="flex items-end gap-3">
                            <span className="text-3xl font-black text-slate-800 font-mono">
                                {s.accuracy_item !== null ? `${s.accuracy_item.toFixed(1)}%` : "—"}
                            </span>
                            <span className="text-xs text-slate-400 font-bold pb-1">Match Rate</span>
                        </div>
                    </InfoCard>
                </div>
            )}

            {/* Notes */}
            {s.notes && (
                <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm italic">
                    <span className="font-black uppercase text-[10px] tracking-widest text-slate-400 not-italic block mb-1">Catatan Internal</span>
                    {s.notes}
                </p>
            )}

            {/* hasRejected warning */}
            {isReview && hasRejected && (
                <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                    <div className="p-2 bg-amber-100 rounded-lg">
                        <AlertTriangle className="h-5 w-5 text-amber-600" />
                    </div>
                    <div>
                        <p className="text-sm font-bold text-amber-900">Ada item REJECTED</p>
                        <p className="text-xs text-amber-700 mt-0.5">
                            Item yang di-reject tidak akan ikut dikoreksi saat opname disetujui.
                        </p>
                    </div>
                </div>
            )}

            {/* Items table */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                <div className="flex items-center gap-3 px-5 py-4 bg-slate-50 border-b border-slate-100">
                    <div className="p-2 bg-indigo-50 rounded-lg">
                        <Plus className="h-4 w-4 text-indigo-600" />
                    </div>
                    <span className="text-sm font-black text-slate-800 uppercase tracking-tight">Rincian Material Opname</span>
                    <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        {s.items.length} item total
                    </span>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/30">
                                <th className="px-5 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">{cfg.entityNounLong}</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Qty Sistem</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Qty Fisik</th>
                                <th className="px-5 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">Selisih</th>
                                <th className="px-5 py-3 text-center font-black uppercase tracking-widest text-slate-400 text-[9px]">Status</th>
                                {(isCounting || isReview) && (
                                    <th className="px-5 py-3 text-center font-black uppercase tracking-widest text-slate-400 text-[9px]">Aksi</th>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {s.items.map((item) => {
                                const pct = item.qty_system > 0 && item.variance !== null
                                    ? Math.abs(item.variance / item.qty_system) * 100
                                    : 0;
                                const isHighVariance = pct >= VARIANCE_WARN_PCT;
                                const isEditing = editingQty[item.id] !== undefined;

                                return (
                                    <tr
                                        key={item.id}
                                        className={cn(
                                            "border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors",
                                            isHighVariance && item.variance !== null && item.variance !== 0 ? "bg-amber-50/30" : "",
                                        )}
                                    >
                                        <td className="px-5 py-4">
                                            <div>
                                                <p className="font-mono font-black text-slate-800 text-[13px]">{item.entity.code}</p>
                                                <p className="text-slate-500 font-medium">{item.entity.name}</p>
                                                {item.entity.unit && (
                                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mt-1 block">{item.entity.unit.name}</span>
                                                )}
                                            </div>
                                        </td>

                                        <td className="px-5 py-4 text-right font-mono font-black text-slate-600 text-[13px]">
                                            {item.qty_system.toLocaleString("id-ID")}
                                        </td>

                                        <td className="px-5 py-4 text-right">
                                            {isCounting ? (
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={isEditing ? editingQty[item.id] : (item.qty_physical ?? "")}
                                                    onChange={(e) =>
                                                        setEditingQty((prev) => ({ ...prev, [item.id]: e.target.value }))
                                                    }
                                                    onBlur={() => commitQty(item.id)}
                                                    onKeyDown={(e) => { if (e.key === "Enter") commitQty(item.id); }}
                                                    className="h-8 w-24 rounded-lg border border-slate-200 bg-white px-3 text-right font-mono text-xs font-black focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                                                />
                                            ) : (
                                                <span className="font-mono font-black text-slate-900 text-[13px]">
                                                    {item.qty_physical !== null ? item.qty_physical.toLocaleString("id-ID") : "—"}
                                                </span>
                                            )}
                                        </td>

                                        <td className="px-5 py-4 text-right">
                                            <div className="flex items-center justify-end gap-1.5">
                                                {isHighVariance && item.variance !== null && item.variance !== 0 && (
                                                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                                                )}
                                                <span className={cn("font-mono font-black text-[13px]", varianceColor(item.variance, item.qty_system))}>
                                                    {item.variance !== null
                                                        ? `${item.variance > 0 ? "+" : ""}${item.variance.toLocaleString("id-ID")}`
                                                        : "—"}
                                                </span>
                                            </div>
                                        </td>

                                        <td className="px-5 py-4 text-center">
                                            <StatusPill
                                                className={cn(
                                                    item.status === "PENDING" && "bg-slate-100 text-slate-600 border-slate-200",
                                                    item.status === "COUNTED" && "bg-blue-100 text-blue-700 border-blue-200",
                                                    item.status === "APPROVED" && "bg-green-100 text-green-700 border-green-200",
                                                    item.status === "REJECTED" && "bg-red-100 text-red-700 border-red-200",
                                                )}
                                            >
                                                {item.status}
                                            </StatusPill>
                                        </td>

                                        {(isCounting || isReview) && (
                                            <td className="px-5 py-4 text-center">
                                                {isCounting && (
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-red-600 hover:bg-red-50 rounded-lg"
                                                        onClick={() => handleDeleteItem(item.id)}
                                                        disabled={deleteItemRow.isPending}
                                                        title="Hapus item"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                )}
                                                {isReview && item.status === "COUNTED" && (
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-red-600 hover:bg-red-50 rounded-lg"
                                                        onClick={() => setRejectItem(item)}
                                                        title="Reject"
                                                    >
                                                        <XCircle className="h-4 w-4" />
                                                    </Button>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Dialogs */}
            <AddItemDialog entityType={entityType} open={addItemOpen} onClose={() => setAddItemOpen(false)} sessionId={id} />

            <RejectItemDialog
                entityType={entityType}
                open={!!rejectItem}
                item={rejectItem}
                sessionId={id}
                onClose={() => setRejectItem(null)}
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
                                navigate({ to: cfg.routePath });
                            },
                            onError: (err) => setError({ message: err.message || "Gagal membatalkan" }),
                        },
                    );
                }}
            />
        </div>
    );
}
