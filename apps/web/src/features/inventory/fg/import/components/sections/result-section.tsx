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
        <Card className="animate-in fade-in slide-in-from-top-4 rounded-md border-border shadow-none bg-card overflow-hidden">
            <CardHeader className="text-center pb-0 pt-10">
                <div className="mx-auto p-5 bg-success/10 rounded-full w-fit mb-6 border border-success/25">
                    <CheckCircle2 className="w-12 h-12 text-success" />
                </div>
                <h2 className="text-2xl font-bold text-foreground uppercase tracking-tight">Import Selesai!</h2>
                <p className="text-sm text-muted-foreground mt-1 font-medium">Berhasil memproses seluruh baris data ke sistem.</p>
            </CardHeader>
            <CardContent className="py-10">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="p-5 bg-muted rounded-md border border-border text-center transition-all hover:bg-card hover:shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Total</p>
                        <p className="text-3xl font-black text-foreground">{result?.total}</p>
                    </div>
                    <div className="p-5 bg-success/10 rounded-md border border-success/25 text-center transition-all hover:bg-success/10 hover:shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-success mb-2">Dibuat</p>
                        <p className="text-3xl font-black text-success">{result?.created}</p>
                    </div>
                    <div className="p-5 bg-info/10 rounded-md border border-info/25 text-center transition-all hover:bg-info/10 hover:shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-info mb-2">Diupdate</p>
                        <p className="text-3xl font-black text-info">{result?.updated}</p>
                    </div>
                    <div className="p-5 bg-warning/10 rounded-md border border-warning/25 text-center transition-all hover:bg-warning/10 hover:shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-warning mb-2">Skipped</p>
                        <p className="text-3xl font-black text-warning">{result?.skipped}</p>
                    </div>
                </div>

                {result?.warnings && result.warnings.length > 0 && (
                    <div className="mt-8 p-5 bg-warning/10 border border-warning/25 rounded-md">
                        <div className="flex items-center gap-2 mb-4">
                            <div className="p-1 bg-warning/10 rounded-md">
                                <Info className="w-4 h-4 text-warning" />
                            </div>
                            <h4 className="text-[11px] font-black text-warning uppercase tracking-widest">Peringatan Sistem ({result.warnings.length})</h4>
                        </div>
                        <div className="space-y-2 max-h-[150px] overflow-auto pr-2 custom-scrollbar">
                            {result.warnings.map((w, i) => (
                                <p key={i} className="text-xs text-warning font-medium leading-relaxed">• {w}</p>
                            ))}
                        </div>
                    </div>
                )}
            </CardContent>
            <CardFooter className="flex justify-center pb-12 pt-4 bg-muted/50 border-t border-border">
                <Button size="lg" className="font-black uppercase tracking-widest px-16 bg-primary hover:bg-primary text-primary-foreground shadow-none rounded-md transition-all" onClick={() => navigate({ to: "/inventory/fg" })}>
                    <ChevronLeft className="h-5 w-5 mr-2" /> Tutup & Kembali
                </Button>
            </CardFooter>
        </Card>
    );
}
