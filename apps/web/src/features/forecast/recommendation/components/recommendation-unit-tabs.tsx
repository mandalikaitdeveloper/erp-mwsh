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
export function RecommendationUnitTabs({ unit }: { unit: QueryRecommendationUnitDTO }) {
    const { hasAny } = usePermissions();
    const canSeeTotals = hasAny([PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve]);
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
