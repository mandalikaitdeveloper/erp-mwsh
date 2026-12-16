import { usePageTitle } from "@/components/providers/page-title";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DISCONTINUE_TABS, type DiscontinueTab } from "../discontinue-search.schema";
import { DISCONTINUE_TAB_LABELS } from "../discontinue.labels";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useDiscontinueTableState } from "../use.discontinue";
import type { WorkOrderSaveCommand } from "../use.discontinue-material";
import { FgTab } from "./fg-tab";
import { MaterialTab } from "./material-tab";

const isTab = (value: string): value is DiscontinueTab => DISCONTINUE_TABS.some((tab) => tab === value);

/** Forecast Discontinue: the anchor per FG and the summed material need of the Discontinue FG items (BR4, BR8). */
export function ForecastDiscontinue() {
    usePageTitle("Forecast Discontinue");
    const table = useDiscontinueTableState();
    // The page stays mounted across tabs and dialog opens: it holds the Work Order save attempt from the send until its
    // outcome is known (FS12), so a close or a tab change cannot start a second command.
    const saveSlot = useCommandAttemptSlot<WorkOrderSaveCommand, string | null, string>();

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-2xl font-bold uppercase tracking-tight text-transparent">
                        Forecast Discontinue
                    </h1>
                    <p className="text-sm font-medium text-muted-foreground">
                        Habiskan atau hapus sisa material dari FG berstatus Discontinue.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode</span>
                    <MonthPicker value={table.period} onChange={table.setPeriod} className="w-44" />
                </div>
            </div>
            <Tabs value={table.tab} onValueChange={(value) => isTab(value) && table.setTab(value)}>
                <TabsList>
                    {DISCONTINUE_TABS.map((tab) => (
                        <TabsTrigger key={tab} value={tab}>{DISCONTINUE_TAB_LABELS[tab]}</TabsTrigger>
                    ))}
                </TabsList>
                <TabsContent value="fg">
                    <FgTab table={table} />
                </TabsContent>
                <TabsContent value="material">
                    <MaterialTab table={table} saveSlot={saveSlot} />
                </TabsContent>
            </Tabs>
        </div>
    );
}
