import { useState } from "react";
import { CreditCard, Trash2, Building2, Calendar, DollarSign, Wallet, History, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusPill } from "@/components/ui/status-pill";
import { InfoTile } from "@/components/ui/info-tile";
import { cn } from "@/lib/utils";
import { INVOICE_STATUS_CLS, INVOICE_STATUS_LBL, fmtDate, fmtCurrency, invoiceSisa, resolveInvoiceStatus, type APInvoice, type InvoiceStatus } from "../_types";

type Props = {
    ap: APInvoice | null;
    onClose: () => void;
    onPay: (id: number, newPaid: number, newStatus: InvoiceStatus) => void;
    onDelete: (id: number) => void;
};

export function APDetailDialog({ ap, onClose, onPay, onDelete }: Props) {
    const [payAmt, setPayAmt] = useState("");
    const [payErr, setPayErr] = useState("");

    if (!ap) return null;

    const sisa = invoiceSisa(ap);
    const canPay = ap.status !== "LUNAS";
    const canDelete = ap.status === "BELUM_BAYAR";

    function handlePay() {
        if (!ap) return;
        const amt = parseFloat(payAmt);
        if (!amt || amt <= 0) { setPayErr("Nominal harus > 0."); return; }
        if (amt > sisa) { setPayErr(`Melebihi sisa hutang ${fmtCurrency(sisa)}.`); return; }
        const newPaid = ap.paid_amount + amt;
        const newStatus = resolveInvoiceStatus(newPaid, ap.total_amount, ap.jatuh_tempo);
        onPay(ap.id, newPaid, newStatus);
        setPayAmt("");
        setPayErr("");
        onClose();
    }

    return (
        <Dialog open={!!ap} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                {/* Header */}
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <DialogTitle className="text-base font-black text-slate-800 font-mono tracking-tight">
                                {ap.ref_no}
                            </DialogTitle>
                            <p className="text-[10px] text-slate-400 font-medium mt-0.5 uppercase tracking-wider">
                                Invoice Hutang &middot; {fmtDate(ap.tgl_invoice)}
                            </p>
                        </div>
                        <StatusPill className={INVOICE_STATUS_CLS[ap.status]}>
                            {INVOICE_STATUS_LBL[ap.status]}
                        </StatusPill>
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    {/* Core Info */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <InfoTile icon={<Building2 className="h-3.5 w-3.5 text-primary" />} label="Supplier" className="md:col-span-2">
                            {ap.supplier}
                        </InfoTile>
                        <InfoTile icon={<Calendar className={cn("h-3.5 w-3.5", ap.status === "JATUH_TEMPO" ? "text-red-500" : "text-blue-500")} />} label="Jatuh Tempo">
                            <span className={ap.status === "JATUH_TEMPO" ? "text-red-600" : ""}>{fmtDate(ap.jatuh_tempo)}</span>
                        </InfoTile>
                    </div>

                    {/* Financial Info */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <InfoTile icon={<DollarSign className="h-3.5 w-3.5 text-slate-400" />} label="Total Invoice">
                            <span className="text-lg font-black font-mono text-slate-900">{fmtCurrency(ap.total_amount)}</span>
                        </InfoTile>
                        <InfoTile icon={<History className="h-3.5 w-3.5 text-emerald-500" />} label="Telah Dibayar">
                            <span className="text-lg font-black font-mono text-emerald-600">{fmtCurrency(ap.paid_amount)}</span>
                        </InfoTile>
                        <InfoTile 
                            icon={<Wallet className={cn("h-3.5 w-3.5", sisa > 0 ? "text-red-500" : "text-slate-300")} />} 
                            label="Sisa Hutang"
                            className={cn(sisa > 0 && "border-red-100 bg-red-50/30")}
                        >
                            <span className={cn("text-lg font-black font-mono", sisa > 0 ? "text-red-600" : "text-slate-400")}>
                                {fmtCurrency(sisa)}
                            </span>
                        </InfoTile>
                    </div>

                    {ap.notes && (
                        <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 flex items-start gap-3">
                            <FileText className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                            <p className="text-sm text-slate-600 leading-relaxed italic">{ap.notes}</p>
                        </div>
                    )}

                    {canPay && (
                        <div className="border border-amber-100 bg-amber-50/30 rounded-xl p-5">
                            <div className="flex items-center gap-2 mb-4">
                                <div className="p-1.5 bg-amber-100 rounded-lg">
                                    <CreditCard className="h-3.5 w-3.5 text-amber-600" />
                                </div>
                                <span className="text-xs font-bold text-amber-900 uppercase tracking-tight">Catat Pembayaran Baru</span>
                            </div>
                            
                            <div className="flex flex-col sm:flex-row gap-3">
                                <div className="flex-1">
                                    <Input
                                        type="number"
                                        min="0"
                                        step="1"
                                        placeholder={`Maks. ${fmtCurrency(sisa)}`}
                                        value={payAmt}
                                        onChange={(e) => { setPayAmt(e.target.value); setPayErr(""); }}
                                        className="h-10 text-sm border-slate-200 bg-white rounded-lg px-4"
                                    />
                                    {payErr && <p className="text-red-500 text-[10px] font-bold mt-1.5 ml-1 uppercase">{payErr}</p>}
                                </div>
                                <Button 
                                    className="h-10 px-6 bg-primary text-primary-foreground font-bold rounded-lg shadow-sm"
                                    onClick={handlePay}
                                >
                                    Konfirmasi Bayar
                                </Button>
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex gap-2">
                        {canDelete && (
                            <Button 
                                size="sm" 
                                variant="outline" 
                                className="text-red-500 border-red-200 hover:bg-red-50 rounded-lg h-9 font-bold text-xs" 
                                onClick={() => { onDelete(ap.id); onClose(); }}
                            >
                                <Trash2 className="h-3.5 w-3.5 mr-1.5" />Hapus Hutang
                            </Button>
                        )}
                    </div>
                    <Button 
                        size="sm" 
                        variant="outline" 
                        className="rounded-lg h-9 font-bold text-xs px-5 border-slate-200" 
                        onClick={onClose}
                    >
                        Tutup
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
