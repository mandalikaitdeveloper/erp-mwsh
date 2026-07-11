import { createFileRoute } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { TrendingUp, TrendingDown, Banknote, BookOpen } from "lucide-react";

export const Route = createFileRoute("/(application)/finance/")({
    component: FinancePage,
});

const KPI_CARDS = [
    { label: "Total AR", value: "—", sub: "Piutang belum lunas", icon: TrendingUp, color: "text-green-600 bg-green-50" },
    { label: "Total AP", value: "—", sub: "Hutang belum lunas", icon: TrendingDown, color: "text-red-600 bg-red-50" },
    { label: "Posisi Kas", value: "—", sub: "Saldo kas & bank", icon: Banknote, color: "text-blue-600 bg-blue-50" },
    { label: "Jurnal Bulan Ini", value: "—", sub: "Entri jurnal aktif", icon: BookOpen, color: "text-amber-600 bg-amber-50" },
];

function FinancePage() {
    usePageTitle("Finance");
    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Finance</h1>
                <p className="text-sm text-muted-foreground font-medium">Ringkasan posisi keuangan — AR, AP, kas, dan jurnal.</p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {KPI_CARDS.map((k) => (
                    <Card key={k.label} className="rounded-md border-border shadow-none">
                        <CardContent className="p-4 flex items-start gap-3">
                            <div className={`p-2 rounded-md ${k.color}`}><k.icon className="h-4 w-4" /></div>
                            <div>
                                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{k.label}</p>
                                <p className="text-2xl font-bold text-foreground mt-0.5">{k.value}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{k.sub}</p>
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6 flex items-center justify-center min-h-[200px]">
                    <p className="text-sm text-muted-foreground">Ringkasan aktivitas keuangan akan tampil di sini.</p>
                </CardContent>
            </Card>
        </div>
    );
}
