import type { QueryRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RecommendationDraftPoTab } from "./recommendation-draft-po-tab";
import { RecommendationHistoryTab } from "./recommendation-history-tab";

/** The two tabs of the unit panel (ui.md:126-127). Radix mounts the open tab only, so "Riwayat" reads nothing until it opens. */
export function RecommendationUnitTabs({ unit }: { unit: QueryRecommendationUnitDTO }) {
    return (
        <Tabs defaultValue="draft-po">
            <TabsList>
                <TabsTrigger value="draft-po">Draft PO per WO</TabsTrigger>
                <TabsTrigger value="riwayat">Riwayat</TabsTrigger>
            </TabsList>
            <TabsContent value="draft-po"><RecommendationDraftPoTab unit={unit} /></TabsContent>
            <TabsContent value="riwayat"><RecommendationHistoryTab unit={unit} /></TabsContent>
        </Tabs>
    );
}
