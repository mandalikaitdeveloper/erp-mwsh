import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { genId } from "@/lib/mock";
import { fmtCurrency, journalTotalDebit, journalTotalKredit, type Journal, type JournalLine } from "../_types";

type Props = {
    open: boolean;
    onClose: () => void;
    onSave: (data: Omit<Journal, "id" | "status" | "created_at" | "ref_no">) => void;
};

type HeaderForm = { tanggal: string; keterangan: string };

const LABEL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INPUT = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

export function JournalFormDialog({ open, onClose, onSave }: Props) {
    const { register, handleSubmit, reset, formState: { errors } } = useForm<HeaderForm>({
        defaultValues: { tanggal: "", keterangan: "" },
    });
    const [lines, setLines] = useState<JournalLine[]>([]);
    const [lineErr, setLineErr] = useState("");

    const [selCode, setSelCode] = useState("");
    const [selName, setSelName] = useState("");
    const [selDebit, setSelDebit] = useState("0");
    const [selKredit, setSelKredit] = useState("0");
    const [selNotes, setSelNotes] = useState("");

    useEffect(() => {
        if (!open) {
            reset();
            setLines([]);
            setLineErr("");
            setSelCode(""); setSelName(""); setSelDebit("0"); setSelKredit("0"); setSelNotes("");
        }
    }, [open, reset]);

    function addLine() {
        if (!selCode || !selName) { setLineErr("Kode dan nama akun wajib diisi."); return; }
        const d = parseFloat(selDebit) || 0;
        const k = parseFloat(selKredit) || 0;
        if (d === 0 && k === 0) { setLineErr("Debit atau kredit harus diisi."); return; }
        if (d > 0 && k > 0) { setLineErr("Satu baris hanya boleh debit atau kredit, tidak keduanya."); return; }
        setLineErr("");
        setLines((prev) => [...prev, { id: genId(), account_code: selCode, account_name: selName, debit: d, kredit: k, notes: selNotes }]);
        setSelCode(""); setSelName(""); setSelDebit("0"); setSelKredit("0"); setSelNotes("");
    }

    const totalD = journalTotalDebit(lines);
    const totalK = journalTotalKredit(lines);
    const balanced = lines.length >= 2 && totalD > 0 && totalD === totalK;

    const onSubmit = handleSubmit((data) => {
        if (lines.length < 2) { setLineErr("Minimal 2 baris jurnal."); return; }
        if (!balanced) { setLineErr(`Jurnal tidak balance. Debit ${fmtCurrency(totalD)} ≠ Kredit ${fmtCurrency(totalK)}.`); return; }
        onSave({ tanggal: data.tanggal, keterangan: data.keterangan, lines });
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Input Jurnal</DialogTitle>
                </DialogHeader>
                <form onSubmit={onSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LABEL}>Tanggal <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("tanggal", { required: "Wajib diisi" })} className={cn(INPUT, errors.tanggal && "border-red-500")} />
                            {errors.tanggal && <p className="text-red-500 text-xs mt-1">{errors.tanggal.message}</p>}
                        </div>
                        <div />
                        <div className="col-span-2">
                            <label className={LABEL}>Keterangan <span className="text-red-500">*</span></label>
                            <Textarea {...register("keterangan", { required: "Wajib diisi" })} rows={2} className={cn("border-border shadow-none text-sm focus-visible:ring-1 focus-visible:ring-primary/40 resize-none", errors.keterangan && "border-red-500")} placeholder="Deskripsi jurnal..." />
                            {errors.keterangan && <p className="text-red-500 text-xs mt-1">{errors.keterangan.message}</p>}
                        </div>
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <p className={LABEL}>Baris Jurnal</p>
                            {lines.length >= 2 && (
                                <span className={cn("text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border", balanced ? "bg-emerald-100 text-emerald-700 border-emerald-200" : "bg-red-100 text-red-700 border-red-200")}>
                                    {balanced ? "✓ Balance" : "Tidak Balance"}
                                </span>
                            )}
                        </div>

                        {lines.length > 0 && (
                            <div className="border border-border rounded-md mb-3 overflow-hidden">
                                <table className="w-full text-xs">
                                    <thead className="bg-muted/50">
                                        <tr>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Kode</th>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Nama Akun</th>
                                            <th className="text-right px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Debit</th>
                                            <th className="text-right px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Kredit</th>
                                            <th className="w-8" />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {lines.map((l, idx) => (
                                            <tr key={l.id} className={cn("border-t border-border", idx % 2 === 1 && "bg-muted/20")}>
                                                <td className="px-3 py-2 font-mono font-bold">{l.account_code}</td>
                                                <td className="px-3 py-2">{l.account_name}</td>
                                                <td className="px-3 py-2 text-right font-mono text-emerald-700">{l.debit > 0 ? fmtCurrency(l.debit) : "-"}</td>
                                                <td className="px-3 py-2 text-right font-mono text-red-600">{l.kredit > 0 ? fmtCurrency(l.kredit) : "-"}</td>
                                                <td className="px-3 py-2">
                                                    <button type="button" onClick={() => setLines((p) => p.filter((x) => x.id !== l.id))} className="text-muted-foreground hover:text-red-500">
                                                        <X className="h-3.5 w-3.5" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                        <tr className="border-t-2 border-border bg-muted/30 font-bold">
                                            <td colSpan={2} className="px-3 py-2 text-right text-[10px] uppercase font-extrabold text-muted-foreground">Total</td>
                                            <td className="px-3 py-2 text-right font-mono text-emerald-700">{fmtCurrency(totalD)}</td>
                                            <td className="px-3 py-2 text-right font-mono text-red-600">{fmtCurrency(totalK)}</td>
                                            <td />
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="border border-dashed border-border rounded-md p-3 space-y-2">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Tambah Baris</p>
                            <div className="grid grid-cols-[80px_1fr] gap-2">
                                <Input placeholder="Kode" value={selCode} onChange={(e) => setSelCode(e.target.value)} className={INPUT} />
                                <Input placeholder="Nama akun..." value={selName} onChange={(e) => setSelName(e.target.value)} className={INPUT} />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="block text-[10px] font-extrabold text-muted-foreground mb-1">Debit (Rp)</label>
                                    <Input type="number" min="0" step="1" value={selDebit} onChange={(e) => setSelDebit(e.target.value)} className={cn(INPUT, "text-right")} />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-extrabold text-muted-foreground mb-1">Kredit (Rp)</label>
                                    <Input type="number" min="0" step="1" value={selKredit} onChange={(e) => setSelKredit(e.target.value)} className={cn(INPUT, "text-right")} />
                                </div>
                            </div>
                            <Input placeholder="Catatan baris (opsional)" value={selNotes} onChange={(e) => setSelNotes(e.target.value)} className={INPUT} />
                            {lineErr && <p className="text-red-500 text-xs">{lineErr}</p>}
                            <Button type="button" size="sm" variant="outline" onClick={addLine} className="h-8 text-xs">
                                <Plus className="h-3.5 w-3.5 mr-1" />Tambah Baris
                            </Button>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Simpan Jurnal</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
