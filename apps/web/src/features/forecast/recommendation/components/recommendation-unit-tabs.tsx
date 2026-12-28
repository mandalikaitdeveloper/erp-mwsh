import { useState } from "react";
import { ChevronDown, FileText, History, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { QueryRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { RecommendationDraftPoTab } from "./recommendation-draft-po-tab";
import { RecommendationHistoryTab } from "./recommendation-history-tab";
import { RecommendationPurchaseTotalsTab } from "./recommendation-purchase-totals-tab";

/**
 * The tabs of the unit panel. Radix mounts the open tab only, so "Riwayat" and "Total Pembelian" read nothing until they open.
 * "Total Pembelian" shows for a holder of `forecast:rm:submit` or `forecast:rm:approve` (BR18, FS01: UX only, the API decides).
 */
export function RecommendationUnitTabs({ unit, responsive, historyOnly }: { unit: QueryRecommendationUnitDTO; responsive?: boolean; historyOnly?: boolean }) {
    const { hasAny } = usePermissions();
    const canSeeTotals = hasAny([PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve]);
    const [active,setActive] = useState<string>();
    if (responsive) {
        const history = { name: "Riwayat", icon: History, body: <RecommendationHistoryTab unit={unit} /> };
        const sections = historyOnly ? [history] : [
            {name:"Draft PO per WO", icon:FileText, body:<RecommendationDraftPoTab unit={unit}/>},
            history,
            ...(canSeeTotals ? [{name:"Total Pembelian", icon:ShoppingCart, body:<RecommendationPurchaseTotalsTab unit={unit}/>}]:[]),
        ];
        return <div className="min-w-0 border-t">
            <div className="flex flex-col divide-y sm:flex-row sm:flex-wrap sm:divide-y-0">
                {sections.map(({name, icon:Icon}) => <Button key={name} variant="ghost" aria-expanded={name === active}
                    className="h-11 justify-start gap-2 rounded-none px-4 text-xs text-primary aria-expanded:bg-muted sm:h-10"
                    onClick={() => setActive(active === name ? undefined : name)}>
                    <Icon/>{name}<ChevronDown className={active === name ? "ml-auto rotate-180" : "ml-auto"}/>
                </Button>)}
            </div>
            {sections.map(section => section.name === active && <div key={active} role="region" aria-label={active}
                className="min-w-0 overflow-x-auto border-t p-3">{section.body}</div>)}
        </div>;
    }
    return (
        <Tabs defaultValue="draft-po">
            <TabsList>
                <TabsTrigger value="draft-po">Draft PO per WO</TabsTrigger>
                <TabsTrigger value="riwayat">Riwayat</TabsTrigger>
                {canSeeTotals && <TabsTrigger value="total-pembelian">Total Pembelian</TabsTrigger>}
            </TabsList>
            <TabsContent value="draft-po"><RecommendationDraftPoTab unit={unit} /></TabsContent>
            <TabsContent value="riwayat"><RecommendationHistoryTab unit={unit} /></TabsContent>
            {canSeeTotals && <TabsContent value="total-pembelian"><RecommendationPurchaseTotalsTab unit={unit} /></TabsContent>}
        </Tabs>
    );
}
