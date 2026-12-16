import { usePageTitle } from "@/components/providers/page-title";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QCPageHeader } from "../../components/qc-ui";
import { parsePenyerahanSearch, type PenyerahanSearch } from "../penyerahan-search";
import { HistoryTab } from "./history-tab";
import { ReadyTab } from "./ready-tab";

export { PenyerahanDetailPage } from "./penyerahan-detail";

export function PenyerahanPage({ search, onSearch }: { search: PenyerahanSearch; onSearch: (search: PenyerahanSearch) => void }) {
  usePageTitle("Penyerahan");
  return (
    <div className="flex w-full flex-col gap-5">
      <QCPageHeader title="Penyerahan" subtitle="Serahkan lot RELEASE dari Gudang QC ke gudang tujuannya. Lot HOLD menunggu Berita Acara." />
      {/* Another tab starts without the filter of this one. */}
      <Tabs value={search.tab} onValueChange={(tab) => onSearch(parsePenyerahanSearch({ tab, take: search.take }))} className="gap-5">
        <TabsList>
          <TabsTrigger value="ready">Siap Diserahkan</TabsTrigger>
          <TabsTrigger value="history">Riwayat</TabsTrigger>
        </TabsList>
        <TabsContent value={search.tab} className="flex flex-col gap-5">
          {search.tab === "ready" ? <ReadyTab search={search} onChange={onSearch} /> : <HistoryTab search={search} onChange={onSearch} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
