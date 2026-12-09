import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useActionConditionFG, useActionUploadConditionAttachment } from "@/features/warehouse/stock/condition/use.condition";
import { ConditionPanel } from "@/features/warehouse/stock/condition/components/condition-panel";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import type { ItemStockType } from "../stock.service";
import type { ItemStockAdjustCommand } from "../stock.schema";
import { useItemStockReload, type ItemStockAdjustTarget } from "../use.stock";
import { StockAdjustPanel } from "./stock-adjust-panel";
import { StockDaftar } from "./stock-daftar";
import { StockDocumentsMenu } from "./stock-documents-menu";
import { StockRingkasan } from "./stock-ringkasan";
import { ITEM_STOCK_TABS, itemStockObjectOf, stockTitleOf, type ItemStockSearch } from "../stock-state";

export interface StockListScreenProps {
    type: ItemStockType;
    /** The URL state of the screen: the route validates it. */
    search: ItemStockSearch;
    /** Writes a patch of the URL state. An undefined value removes its key. */
    onSearchChange: (patch: Partial<ItemStockSearch>) => void;
}

/** The item stock screen of one type: the title and the two tabs, Daftar and Ringkasan, kept in the URL (`tab`). */
export function StockListScreen({ type, search, onSearchChange }: StockListScreenProps) {
    // The topbar breadcrumb shows the same title as the h1 and the menu entry (BR20).
    usePageTitle(stockTitleOf(type));
    // The row whose Adjust panel is open. The panel is local state: it has no URL of its own (ui.md, Side panels).
    const navigate = useNavigate();
    const conditionOutcome = useActionConditionFG();
    const [changing, setChanging] = useState<ResponseItemStockItemDTO | null>(null);
    const [conditionTarget, setConditionTarget] = useState<ResponseItemStockItemDTO | null>(null);
    const [conditionFile, setConditionFile] = useState<File | null>(null);
    const [upload, setUpload] = useState<{ slug: string; file: File } | null>(null);
    const setNotification = useSetAtom(notificationAtom);
    const [adjusting, setAdjusting] = useState<ResponseItemStockItemDTO | null>(null);
    // The Adjust command of this screen, from its send start until it is confirmed. A lost answer keeps it, so a reopened
    // panel of the same row resends the same key and body (FS10, FS12). It lives in this screen, not in the panel.
    const slot = useCommandAttemptSlot<ItemStockAdjustCommand, string | null, ItemStockAdjustTarget>();
    // A saved adjust whose refresh failed (DS-M07): the saved stock stays; the warning stays until "Muat Ulang" is fresh.
    const [staleAfterSave, setStaleAfterSave] = useState(false);
    const [reloading, setReloading] = useState(false);
    const reload = useItemStockReload(type);
    const discardSlotlessCondition = () => {
        if (!conditionOutcome.attempt && (conditionOutcome.status === "uncertain" || conditionOutcome.status === "failure")) conditionOutcome.discard();
    };
    const changeTab = (value: string) => {
        const tab = ITEM_STOCK_TABS.find((item) => item === value);
        if (tab) onSearchChange({ tab });
    };
    const reloadAfterSave = async () => {
        setReloading(true);
        try {
            setStaleAfterSave(!(await reload()));
        } finally {
            setReloading(false);
        }
    };
    // While the panel is closed, an unconfirmed save of a row stays visible: the user checks the stock or sends it again.
    const pending = slot.attempt;
    const pendingNotice = pending?.phase === "uncertain" && adjusting === null;

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{stockTitleOf(type)}</h1>
                {type === "fg" && <StockDocumentsMenu />}
            </header>

            {staleAfterSave && (
                <MutationOutcomeNotice
                    description={`${itemStockObjectOf(type)} tersimpan. Data terbaru gagal dimuat.`}
                    actionLabel="Muat Ulang"
                    onAction={() => void reloadAfterSave()}
                    disabled={reloading}
                />
            )}
            {pendingNotice && pending && (
                <MutationOutcomeNotice
                    title="Status penyimpanan belum pasti"
                    description={`Adjust ${pending.target.sku} belum dipastikan. Buka Adjust item itu untuk memastikan.`}
                />
            )}

            {conditionOutcome.attempt?.phase === "uncertain" && !changing && conditionTarget && (
                <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={`Ubah Kondisi ${conditionTarget.sku} belum dipastikan. Periksa Riwayat Kondisi untuk memastikan.`} />
            )}
            <Tabs value={search.tab} onValueChange={changeTab}>
                <TabsList className="h-auto justify-start gap-1 rounded-none border-b border-border bg-transparent p-0">
                    <TabsTrigger value="daftar" className="rounded-none border-b-2 border-transparent px-3 data-[state=active]:border-primary">
                        Daftar
                    </TabsTrigger>
                    <TabsTrigger value="ringkasan" className="rounded-none border-b-2 border-transparent px-3 data-[state=active]:border-primary">
                        Ringkasan
                    </TabsTrigger>
                </TabsList>

                <Card className="mt-4 min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
                    <CardContent className="min-w-0 px-3 py-3 sm:px-4 sm:py-4">
                        <TabsContent value="daftar" className="mt-0">
                            <StockDaftar type={type} search={search} onSearchChange={onSearchChange} onAdjust={(row) => setAdjusting(row)} onChangeCondition={(row) => { discardSlotlessCondition(); if (!conditionOutcome.attempt) { setConditionTarget(row); setConditionFile(null); } setChanging(row); }} />
                        </TabsContent>
                        <TabsContent value="ringkasan" className="mt-0">
                            <StockRingkasan type={type} search={search} onSearchChange={onSearchChange} />
                        </TabsContent>
                    </CardContent>
                </Card>
            </Tabs>

            {changing && <ConditionPanel row={changing} outcome={conditionOutcome} file={conditionTarget?.item_id === changing.item_id ? conditionFile : null} targetSku={conditionTarget?.sku} pendingUpload={upload !== null} onFileChange={setConditionFile}
                onClose={() => { discardSlotlessCondition(); setChanging(null); }} onSaved={(response, file) => {
                    if (file) setUpload({ slug: response.document.slug, file });
                    else {
                        setNotification({ title: "Ubah Kondisi FG", message: "Kondisi stok diubah" });
                        setChanging(null);
                        setConditionFile(null);
                        void navigate({ to: "/warehouse/stock/fg/condition/$slug", params: { slug: response.document.slug } });
                    }
                }} />}
            {upload && <ConditionUpload slug={upload.slug} file={upload.file} onDone={() => { setUpload(null); setChanging(null); setConditionFile(null); void navigate({ to: "/warehouse/stock/fg/condition/$slug", params: { slug: upload.slug } }); }} />}
            {adjusting && (
                <StockAdjustPanel
                    type={type}
                    row={adjusting}
                    slot={slot}
                    onClose={() => setAdjusting(null)}
                    onRefreshResult={(fresh) => setStaleAfterSave(!fresh)}
                />
            )}
        </div>
    );
}

function ConditionUpload({ slug, file, onDone }: { slug: string; file: File; onDone: () => void }) {
    const upload = useActionUploadConditionAttachment(slug);
    const setError = useSetAtom(errorAtom);
    const started = useRef(false);
    const mounted = useRef(false);
    const setNotification = useSetAtom(notificationAtom);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    useEffect(() => {
        if (started.current) return;
        started.current = true;
        void (async () => {
            try {
                const result = await upload.submit({ file, title: file.name.slice(0, 120) });
                if (!result.sent) throw new Error("Upload did not start");
                if (mounted.current) setNotification({ title: "Ubah Kondisi FG", message: "Kondisi stok diubah" });
            } catch (error) {
                if (mounted.current) setError({ message: error instanceof ApiClientError && error.status === 429 ? "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." : "Kondisi stok diubah, tetapi lampiran gagal diunggah." });
            }
            if (mounted.current) onDone();
        })();
    }, [slug, file, setError, setNotification, upload.submit, onDone]);
    return null;
}
