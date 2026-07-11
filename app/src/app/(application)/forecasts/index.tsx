import { createFileRoute } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { TrendingUp, Target, BarChart2, AlertCircle } from "lucide-react";

export const Route = createFileRoute("/(application)/forecasts/")({
    component: ForecastsPage,
});

const KPI_CARDS = [
    { label: "Produk Diforecast", value: "—", sub: "SKU aktif bulan ini", icon: TrendingUp, color: "text-blue-600 bg-blue-50" },
    { label: "Rata-rata Akurasi", value: "—", sub: "Akurasi forecast keseluruhan", icon: Target, color: "text-green-600 bg-green-50" },
    { label: "Selisih Total", value: "—", sub: "Forecast vs aktual", icon: BarChart2, color: "text-amber-600 bg-amber-50" },
    { label: "Perlu Revisi", value: "—", sub: "Akurasi < 80%", icon: AlertCircle, color: "text-red-600 bg-red-50" },
];

function ForecastsPage() {
    usePageTitle("Forecast");
    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Forecast</h1>
                <p className="text-sm text-muted-foreground font-medium">Ringkasan performa forecast permintaan produk.</p>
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
                    <p className="text-sm text-muted-foreground">Grafik tren forecast vs aktual akan tampil di sini.</p>
                </CardContent>
            </Card>
        </div>
    );
}
