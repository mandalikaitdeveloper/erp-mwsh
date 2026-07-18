import { Card, CardHeader, CardContent } from "@/components/ui/card";
import type { ResponseFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export function FGStockSummary({ data, isLoading }: { data?: ResponseFGStockSummaryDTO; isLoading: boolean }) {
    const colorMap: Record<string, string> = {
        emerald: "text-emerald-700",
        blue: "text-blue-700",
        amber: "text-amber-700",
    };
    const items = [
        { label: "Total Qty", value: data?.total_qty ?? 0, color: "emerald" },
        { label: "Total SKUs", value: data?.total_skus ?? 0, color: "blue" },
        { label: "Total Lokasi", value: data?.total_locations ?? 0, color: "amber" },
    ];

    return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {items.map((item) => (
                <Card key={item.label} className="rounded-md border-border shadow-none">
                    <CardHeader className="pb-2">
                        <div className={`text-[10px] font-black uppercase tracking-widest ${colorMap[item.color]}`}>
                            {item.label}
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold tracking-tight text-slate-800">
                            {isLoading ? "..." : item.value.toLocaleString()}
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}
