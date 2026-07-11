import { BookCheck, RotateCcw, Trash2, Calendar, History, FileText, LayoutList } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { InfoTile } from "@/components/ui/info-tile";
import { JOURNAL_STATUS_CLS, JOURNAL_STATUS_LBL, fmtDate, fmtCurrency, journalTotalDebit, journalTotalKredit, type Journal } from "../_types";

type Props = {
    journal: Journal | null;
    onClose: () => void;
    onPost: (id: number) => void;
    onReverse: (id: number) => void;
    onDelete: (id: number) => void;
};

export function JournalDetailDialog({ journal, onClose, onPost, onReverse, onDelete }: Props) {
    if (!journal) return null;

    const totalD = journalTotalDebit(journal.lines);
    const totalK = journalTotalKredit(journal.lines);
    const canPost = journal.status === "DRAFT";
    const canReverse = journal.status === "POSTED";
    const canDelete = journal.status === "DRAFT";

    return (
        <Dialog open={!!journal} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                {/* Header */}
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <DialogTitle className="text-base font-black text-slate-800 font-mono tracking-tight">
                                {journal.ref_no}
                            </DialogTitle>
                            <p className="text-[10px] text-slate-400 font-medium mt-0.5 uppercase tracking-wider">
                                Jurnal Umum &middot; {fmtDate(journal.tanggal)}
                            </p>
                        </div>
                        <StatusPill className={JOURNAL_STATUS_CLS[journal.status]}>
                            {JOURNAL_STATUS_LBL[journal.status]}
                        </StatusPill>
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    {/* Core Info */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                        <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-blue-500" />} label="Tgl Jurnal">
                            {fmtDate(journal.tanggal)}
                        </InfoTile>
                        <InfoTile icon={<History className="h-3.5 w-3.5 text-slate-400" />} label="Dibuat">
                            {new Date(journal.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                        </InfoTile>
                        <InfoTile icon={<FileText className="h-3.5 w-3.5 text-primary" />} label="Keterangan" className="md:col-span-2">
                            <span className="text-xs text-slate-500 font-medium leading-relaxed italic line-clamp-2">
                                {journal.keterangan || "-"}
                            </span>
                        </InfoTile>
                    </div>

                    {/* Table section */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="flex items-center gap-3 px-4 py-3 bg-slate-50 border-b border-slate-100">
                            <div className="p-1.5 bg-indigo-50 rounded-lg">
                                <LayoutList className="h-3.5 w-3.5 text-indigo-600" />
                            </div>
                            <span className="text-xs font-bold text-slate-800">Baris Entri Jurnal</span>
                            <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                {journal.lines.length} Baris
                            </span>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-sm min-w-[600px]">
                                <thead>
                                    <tr className="border-b border-slate-100 bg-white">
                                        <th className="py-2.5 px-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 pl-4">Akun</th>
                                        <th className="py-2.5 px-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Debit</th>
                                        <th className="py-2.5 px-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Kredit</th>
                                        <th className="py-2.5 px-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 pr-4">Catatan</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-50">
                                    {journal.lines.map((l) => (
                                        <tr key={l.id} className="hover:bg-slate-50/50 transition-colors">
                                            <td className="py-3 px-3 pl-4">
                                                <div className="font-mono text-[11px] font-black text-primary leading-none mb-1">{l.account_code}</div>
                                                <div className="font-bold text-slate-800 text-xs">{l.account_name}</div>
                                            </td>
                                            <td className="py-3 px-3 text-right">
                                                {l.debit > 0 ? (
                                                    <span className="font-black text-emerald-600 font-mono text-xs">{fmtCurrency(l.debit)}</span>
                                                ) : <span className="text-slate-200">-</span>}
                                            </td>
                                            <td className="py-3 px-3 text-right">
                                                {l.kredit > 0 ? (
                                                    <span className="font-black text-red-600 font-mono text-xs">{fmtCurrency(l.kredit)}</span>
                                                ) : <span className="text-slate-200">-</span>}
                                            </td>
                                            <td className="py-3 px-3 text-xs text-slate-400 italic pr-4">
                                                {l.notes || "-"}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="bg-slate-50/50 border-t-2 border-slate-100">
                                    <tr className="font-black text-slate-900">
                                        <td className="py-3 px-3 pl-4 text-right text-[10px] uppercase tracking-widest text-slate-400">Total</td>
                                        <td className="py-3 px-3 text-right font-mono text-emerald-700">{fmtCurrency(totalD)}</td>
                                        <td className="py-3 px-3 text-right font-mono text-red-700">{fmtCurrency(totalK)}</td>
                                        <td className="pr-4" />
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex gap-2">
                        {canDelete && (
                            <Button 
                                size="sm" 
                                variant="outline" 
                                className="text-red-500 border-red-200 hover:bg-red-50 rounded-lg h-9 font-bold text-xs" 
                                onClick={() => { onDelete(journal.id); onClose(); }}
                            >
                                <Trash2 className="h-3.5 w-3.5 mr-1.5" />Hapus Jurnal
                            </Button>
                        )}
                    </div>
                    <div className="flex gap-2">
                        <Button 
                            size="sm" 
                            variant="outline" 
                            className="rounded-lg h-9 font-bold text-xs px-5 border-slate-200" 
                            onClick={onClose}
                        >
                            Tutup
                        </Button>
                        {canReverse && (
                            <Button 
                                size="sm" 
                                variant="outline" 
                                className="text-red-600 border-red-200 hover:bg-red-50 rounded-lg h-9 font-bold text-xs" 
                                onClick={() => { onReverse(journal.id); onClose(); }}
                            >
                                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />Balik Jurnal
                            </Button>
                        )}
                        {canPost && (
                            <Button 
                                size="sm" 
                                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg h-9 font-bold text-xs px-5" 
                                onClick={() => { onPost(journal.id); onClose(); }}
                            >
                                <BookCheck className="h-3.5 w-3.5 mr-1.5" />Posting Jurnal
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
