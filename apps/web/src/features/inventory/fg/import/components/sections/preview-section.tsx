import { formatProductSize } from "@/lib/utils/product-size";
import { CheckCircle2, AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ImportMode } from "@/features/inventory/fg/import/import.schema";

interface PreviewRow {
    code: string;
    name: string;
    gender: string | null;
    category: string | null;
    size: string | number;
    uom: string | null;
    errors: string[];
    warnings: string[];
}

interface PreviewSectionProps {
    data: { total: number; valid: number; invalid: number; rows: PreviewRow[] } | undefined;
    isLoading: boolean;
    mode: ImportMode;
    isPending: boolean;
    canExecute: boolean;
    onChangeMode: (mode: ImportMode) => void;
    onExecute: () => void;
    onBack: () => void;
}

export function PreviewSection({ data, isLoading, mode, isPending, canExecute, onChangeMode, onExecute, onBack }: PreviewSectionProps) {
    return (
        <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                        {data?.total} Baris ditemukan
                    </Badge>
                    <Badge variant="outline" className="bg-success/10 text-success border-success/25 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                        {data?.valid} Valid
                    </Badge>
                    {data?.invalid && data.invalid > 0 ? (
                        <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/25 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                            {data.invalid} Invalid
                        </Badge>
                    ) : null}
                </div>
                <div className="flex items-center gap-2 bg-muted p-1 rounded-md border border-border">
                    <Button
                        variant={mode === "update" ? "default" : "ghost"}
                        size="sm"
                        onClick={() => onChangeMode("update")}
                        className={cn(
                            "text-[10px] font-black uppercase tracking-widest h-8 px-4 rounded-md transition-all shadow-none",
                            mode === "update" ? "bg-card text-primary border border-primary/20 shadow-sm" : "text-muted-foreground"
                        )}
                    >
                        Update Existing
                    </Button>
                    <Button
                        variant={mode === "skip" ? "default" : "ghost"}
                        size="sm"
                        onClick={() => onChangeMode("skip")}
                        className={cn(
                            "text-[10px] font-black uppercase tracking-widest h-8 px-4 rounded-md transition-all shadow-none",
                            mode === "skip" ? "bg-card text-primary border border-primary/20 shadow-sm" : "text-muted-foreground"
                        )}
                    >
                        Skip Existing
                    </Button>
                </div>
            </div>

            <Card className="rounded-md border-border overflow-hidden shadow-none">
                <CardContent className="p-0 max-h-[500px] overflow-auto">
                    {isLoading ? (
                        <div className="flex flex-col items-center justify-center py-20 gap-3">
                            <Loader2 className="h-8 w-8 animate-spin text-primary" />
                            <span className="text-sm font-medium text-muted-foreground">Divalidasi...</span>
                        </div>
                    ) : (
                        <table className="w-full text-left border-collapse">
                            <thead className="sticky top-0 bg-muted z-10 border-b border-border">
                                <tr>
                                    <th className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Status</th>
                                    <th className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Kode</th>
                                    <th className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Nama</th>
                                    <th className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Gender</th>
                                    <th className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Kategori</th>
                                    <th className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Ukuran</th>
                                    <th className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">UOM</th>
                                    <th className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Error</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data?.rows?.map((row, i) => (
                                    <tr key={i} className={cn(
                                        "border-b border-border last:border-0 hover:bg-muted/50 transition-colors",
                                        row.errors.length > 0 && "bg-destructive/10"
                                    )}>
                                        <td className="p-3">
                                            {row.errors.length > 0 ? (
                                                <AlertCircle className="w-4 h-4 text-destructive" />
                                            ) : (
                                                <CheckCircle2 className="w-4 h-4 text-success" />
                                            )}
                                        </td>
                                        <td className="p-3 font-mono text-[10px] font-bold text-muted-foreground whitespace-nowrap">{row.code}</td>
                                        <td className="p-3 text-sm font-bold text-foreground tracking-tight">{row.name}</td>
                                        <td className="p-3 text-xs text-muted-foreground uppercase whitespace-nowrap">{row.gender || "—"}</td>
                                        <td className="p-3 text-xs text-muted-foreground capitalize">{row.category ?? "—"}</td>
                                        <td className="p-3 text-xs font-bold text-foreground tracking-tighter">{formatProductSize(row.size)}</td>
                                        <td className="p-3 text-xs text-muted-foreground uppercase">{row.uom ?? "—"}</td>
                                        <td className="p-3 max-w-[200px]">
                                            {row.errors.map((err, j) => (
                                                <p key={`e${j}`} className="text-[10px] text-destructive font-medium leading-tight mb-1">• {err}</p>
                                            ))}
                                            {row.warnings.map((w, j) => (
                                                <p key={`w${j}`} className="text-[10px] text-warning font-medium leading-tight mb-1">• {w}</p>
                                            ))}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </CardContent>
            </Card>

            <div className="flex justify-between items-center mt-4">
                <Button variant="ghost" onClick={onBack} className="font-bold text-muted-foreground hover:bg-muted rounded-md px-6">
                    Ganti File
                </Button>
                <Button
                    size="lg"
                    className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-primary-foreground shadow-none transition-all"
                    onClick={onExecute}
                    disabled={isPending || !canExecute}
                >
                    Execute Import <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
            </div>
        </div>
    );
}
