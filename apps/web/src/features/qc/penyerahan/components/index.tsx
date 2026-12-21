import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/components/providers/page-title";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { BaUploadNotice, BaUploadProvider } from "@/features/qc/incoming/components/ba-upload-provider";
import { useQCSession } from "@/features/qc/use.qc-session";
import { QCPageHeader } from "@/features/qc/components/qc-ui";
import { startLines } from "../penyerahan-form.schema";
import { parsePenyerahanSearch, type PenyerahanSearch } from "../penyerahan-search";
import { usePenyerahanBaUpload, usePenyerahanCreate } from "../use.penyerahan";
import { HandOverDialog, type HandOverDraft } from "./hand-over-dialog";
import { HandOverNotice } from "./hand-over-notice";
import { HistoryTab } from "./history-tab";
import { ReadyTab } from "./ready-tab";

export { PenyerahanDetailPage } from "./penyerahan-detail";

type PenyerahanPageProps = { search: PenyerahanSearch; onSearch: (search: PenyerahanSearch) => void };

/** A new session starts a new page: an attempt and a selection belong to the user who made them. */
export function PenyerahanPage(props: PenyerahanPageProps) {
  const { revision } = useQCSession();
  return <ScopedPenyerahanPage key={revision} {...props} />;
}

function ScopedPenyerahanPage({ search, onSearch }: PenyerahanPageProps) {
  usePageTitle("Penyerahan");
  const navigate = useNavigate();
  const create = usePenyerahanCreate();
  const upload = usePenyerahanBaUpload(search);
  const { has } = usePermissions();
  const [dialog, setDialog] = useState<HandOverDraft | null>(null);
  // The lines of the last send. They show again, read-only, while its answer is unknown (DS-M07).
  const [sent, setSent] = useState<HandOverDraft | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const unsure = create.uncertain && sent !== null;
  const handOver = useCallback((rows: ResponseQCPenyerahanLotDTO[]) => setDialog(unsure ? sent : { rows, lines: startLines(rows) }), [unsure, sent]);
  // After the commit that closes the dialog: its unsaved-changes guard is gone by then (D5).
  useEffect(() => {
    if (saved) void navigate({ to: "/qc/penyerahan/$slug", params: { slug: saved } });
  }, [saved, navigate]);
  return (
    <BaUploadProvider upload={upload}>
    <div className="flex w-full flex-col gap-5">
      <QCPageHeader title="Penyerahan" subtitle="Lot yang di-hold atau selesai dicek menunggu keputusan rilis Kepala QC. Sesudah dirilis, barang menunggu diterima gudang tujuan. Stok pindah saat gudang menekan Terima." />
      {unsure && !dialog && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <HandOverNotice create={create} />
          <Button type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" onClick={() => setDialog(sent)}>Lihat Penyerahan</Button>
        </div>
      )}
      <BaUploadNotice />
      {/* Another tab starts without the filter of this one. */}
      <Tabs value={search.tab} onValueChange={(tab) => onSearch(parsePenyerahanSearch({ tab, take: search.take }))} className="gap-5">
        <TabsList>
          <TabsTrigger value="ready">Siap Diserahkan</TabsTrigger>
          <TabsTrigger value="waiting">Menunggu Diterima</TabsTrigger>
          <TabsTrigger value="history">Riwayat</TabsTrigger>
        </TabsList>
        <TabsContent value={search.tab} className="flex flex-col gap-5">
          {search.tab === "ready" ? <ReadyTab search={search} onChange={onSearch} onHandOver={handOver} /> : <HistoryTab search={search} onChange={onSearch} />}
        </TabsContent>
      </Tabs>
      {dialog && has(PERMISSIONS.qc.penyerahanSubmit) && (
        <HandOverDialog draft={dialog} create={create} onSent={setSent} onClose={() => setDialog(null)} onSaved={({ slug }) => { setDialog(null); setSaved(slug); }} />
      )}
    </div>
    </BaUploadProvider>
  );
}
