import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { parseDetailTab, PRODEV_DETAIL_TABS, type ProdevDetailTab } from "@/features/prodev/prodev.labels";
import { BomTab } from "./bom-tab";
import { useCanEditProjection } from "./can-edit";
import { RecommendationTab } from "../recommendation";
import { ForecastTab } from "./forecast-tab";
import { SalesTab } from "./sales-tab";
import { SummaryTab } from "./summary-tab";

interface Props {
    projection: ResponseProdevProjectionDTO;
    tab: ProdevDetailTab;
    onTabChange: (tab: ProdevDetailTab) => void;
    /** Opens the Projection modal at step 3. */
    onEditBom: () => void;
}

/** The detail tabs. Only the open tab mounts, so a tab loads its data when the user opens it. */
export function DetailTabs({ projection, tab, onTabChange, onEditBom }: Props) {
    const canEdit = useCanEditProjection(projection.status);
    return (
        <Tabs value={tab} onValueChange={(value) => onTabChange(parseDetailTab(value))}>
            <TabsList>
                {PRODEV_DETAIL_TABS.map((item) => (
                    <TabsTrigger key={item.value} value={item.value}>
                        {item.label}
                    </TabsTrigger>
                ))}
            </TabsList>
            <TabsContent value="ringkasan" className="pt-3">
                <SummaryTab projection={projection} />
            </TabsContent>
            <TabsContent value="penjualan" className="pt-3">
                <SalesTab id={projection.id} />
            </TabsContent>
            <TabsContent value="bom" className="pt-3">
                <BomTab id={projection.id} canEdit={canEdit} onEditBom={onEditBom} />
            </TabsContent>
            <TabsContent value="forecast" className="pt-3">
                <ForecastTab id={projection.id} canEdit={canEdit} />
            </TabsContent>
            <TabsContent value="rekomendasi" className="pt-3">
                <RecommendationTab id={projection.id} canEdit={canEdit} />
            </TabsContent>
        </Tabs>
    );
}
