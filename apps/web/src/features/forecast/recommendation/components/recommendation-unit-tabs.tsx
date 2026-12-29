import { Fragment, useId, useState } from "react";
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
export function RecommendationUnitTabs({ unit, responsive }: { unit: QueryRecommendationUnitDTO; responsive?: boolean }) {
    const { hasAny } = usePermissions();
    const canSeeTotals = hasAny([PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve]);
    const [active, setActive] = useState<string>();
    const id = useId();
    if (responsive) {
        const sections = [
            ...(canSeeTotals ? [{ key: "purchase", name: "Pembelian per WO", icon: ShoppingCart, body: <RecommendationPurchaseTotalsTab responsive unit={unit} /> }] : []),
            { key: "po", name: "Rincian PO", icon: FileText, body: <RecommendationDraftPoTab responsive unit={unit} /> },
            { key: "history", name: "Riwayat Perubahan", icon: History, body: <RecommendationHistoryTab responsive unit={unit} /> },
        ];
        return (
            <div className="flex min-w-0 flex-col border-t sm:flex-row sm:flex-wrap">
                {sections.map(({ key, name, icon: Icon, body }) => {
                    const expanded = key === active;
                    const panelId = `${id}-${key}`;
                    return (
                        <Fragment key={key}>
                            <Button type="button" variant="ghost" aria-expanded={expanded} aria-controls={expanded ? panelId : undefined}
                                className="h-11 justify-start gap-2 rounded-none px-4 text-xs text-primary aria-expanded:bg-muted max-sm:not-first:border-t sm:h-10"
                                onClick={() => setActive(expanded ? undefined : key)}>
                                <Icon />{name}<ChevronDown className={expanded ? "ml-auto rotate-180" : "ml-auto"} />
                            </Button>
                            {expanded && (
                                <div id={panelId} role="region" aria-label={name} className="min-w-0 overflow-x-auto border-t p-3 sm:order-last sm:basis-full">
                                    {body}
                                </div>
                            )}
                        </Fragment>
                    );
                })}
            </div>
        );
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
