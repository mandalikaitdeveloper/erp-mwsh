import { CheckCircle2, Info, ChevronLeft } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Card, CardHeader, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface ImportResult {
    total?: number;
    created?: number;
    updated?: number;
    skipped?: number;
    warnings?: string[];
}

interface ResultSectionProps {
    result?: ImportResult | null;
}

export function ResultSection({ result }: ResultSectionProps) {
    const navigate = useNavigate();

    return (
        <Card className="animate-in fade-in slide-in-from-top-4 rounded-md border-slate-200 shadow-none bg-white overflow-hidden">
            <CardHeader className="text-center pb-0 pt-10">
                <div className="mx-auto p-5 bg-emerald-50 rounded-full w-fit mb-6 border border-emerald-100">
                    <CheckCircle2 className="w-12 h-12 text-emerald-600" />
                </div>
                <h2 className="text-2xl font-bold text-slate-800 uppercase tracking-tight">Import Selesai!</h2>
                <p className="text-sm text-slate-500 mt-1 font-medium">Berhasil memproses seluruh baris data ke sistem.</p>
            </CardHeader>
            <CardContent className="py-10">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="p-5 bg-slate-50 rounded-md border border-slate-100 text-center transition-all hover:bg-white hover:shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Total</p>
                        <p className="text-3xl font-black text-slate-800">{result?.total}</p>
                    </div>
                    <div className="p-5 bg-emerald-50 rounded-md border border-emerald-100 text-center transition-all hover:bg-emerald-100/50 hover:shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700 mb-2">Dibuat</p>
                        <p className="text-3xl font-black text-emerald-700">{result?.created}</p>
                    </div>
                    <div className="p-5 bg-blue-50 rounded-md border border-blue-100 text-center transition-all hover:bg-blue-100/50 hover:shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-blue-700 mb-2">Diupdate</p>
                        <p className="text-3xl font-black text-blue-700">{result?.updated}</p>
                    </div>
                    <div className="p-5 bg-amber-50 rounded-md border border-amber-100 text-center transition-all hover:bg-amber-100/50 hover:shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 mb-2">Skipped</p>
                        <p className="text-3xl font-black text-amber-700">{result?.skipped}</p>
                    </div>
                </div>

                {result?.warnings && result.warnings.length > 0 && (
                    <div className="mt-8 p-5 bg-amber-50 border border-amber-200 rounded-md">
                        <div className="flex items-center gap-2 mb-4">
                            <div className="p-1 bg-amber-200/50 rounded-md">
                                <Info className="w-4 h-4 text-amber-800" />
                            </div>
                            <h4 className="text-[11px] font-black text-amber-900 uppercase tracking-widest">Peringatan Sistem ({result.warnings.length})</h4>
                        </div>
                        <div className="space-y-2 max-h-[150px] overflow-auto pr-2 custom-scrollbar">
                            {result.warnings.map((w, i) => (
                                <p key={i} className="text-xs text-amber-800 font-medium leading-relaxed">• {w}</p>
                            ))}
                        </div>
                    </div>
                )}
            </CardContent>
            <CardFooter className="flex justify-center pb-12 pt-4 bg-slate-50/50 border-t border-slate-100">
                <Button size="lg" className="font-black uppercase tracking-widest px-16 bg-slate-800 hover:bg-slate-900 text-white shadow-none rounded-md transition-all" onClick={() => navigate({ to: "/inventory/fg" })}>
                    <ChevronLeft className="h-5 w-5 mr-2" /> Tutup & Kembali
                </Button>
            </CardFooter>
        </Card>
    );
}
