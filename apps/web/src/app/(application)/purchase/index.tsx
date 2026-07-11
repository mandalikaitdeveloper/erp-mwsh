import { createFileRoute } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { ShoppingCart, FileText, Truck, RotateCcw } from "lucide-react";

export const Route = createFileRoute("/(application)/purchase/")({
    component: PurchasePage,
});

const KPI_CARDS = [
    { label: "RFQ Pending", value: "—", sub: "Menunggu respons supplier", icon: FileText, color: "text-blue-600 bg-blue-50" },
    { label: "Open PO", value: "—", sub: "Belum selesai", icon: ShoppingCart, color: "text-amber-600 bg-amber-50" },
    { label: "Penerimaan Hari Ini", value: "—", sub: "GR hari ini", icon: Truck, color: "text-green-600 bg-green-50" },
    { label: "Retur Pending", value: "—", sub: "Menunggu persetujuan", icon: RotateCcw, color: "text-rose-600 bg-rose-50" },
];

function PurchasePage() {
    usePageTitle("Purchasing");
    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Purchasing</h1>
                <p className="text-sm text-muted-foreground font-medium">Kelola pengadaan barang — RFQ, PO, penerimaan, dan retur vendor.</p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {KPI_CARDS.map((k) => (
                    <Card key={k.label} className="rounded-md border-border shadow-none">
                        <CardContent className="p-4 flex items-start gap-3">
                            <div className={`p-2 rounded-md ${k.color}`}>
                                <k.icon className="h-4 w-4" />
                            </div>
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
                    <p className="text-sm text-muted-foreground">Ringkasan aktivitas pembelian akan tampil di sini.</p>
                </CardContent>
            </Card>
        </div>
    );
}
