import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { ArrowLeft } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatNumber, formatWib } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { CONDITION_STATUS_LABELS } from "@/features/warehouse/stock/condition/condition.labels";
import { conditionLabel } from "@/features/warehouse/stock/condition/condition-moves";
import { conditionMoveText } from "@/features/warehouse/stock/condition/condition-view";
import { ReverseConditionDialog } from "@/features/warehouse/stock/condition/components/reverse-condition-dialog";
import { validateOutletItemStockSearch } from "../outlet-state";
import { OUTLET_CONDITION_REVERSED, withOutletReverseTexts } from "../outlet-messages";
import { useActionReverseOutletCondition, useOutletConditionDetail } from "../use.outlet";

// The list route types its search by the validated output, so the typed link names the defaults of an empty URL.
const LIST_SEARCH = validateOutletItemStockSearch({});

function BackLink() {
    return (
        <Button asChild variant="outline" size="sm" className="self-start sm:self-auto">
            <Link to="/outlet/item-stock" search={LIST_SEARCH}><ArrowLeft aria-hidden="true" className="size-4" />Kembali ke Stok Item Outlet</Link>
        </Button>
    );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
            <dd className="text-sm text-foreground">{children}</dd>
        </div>
    );
}

/**
 * One outlet condition document (ui.md S7f, `/outlet/item-stock/condition/$slug`): the facts, the balances of GOOD and RETURN,
 * and "Balik Dokumen" for the return key (AC155). The document has no attachments at an outlet.
 */
export function OutletConditionDetailScreen({ slug }: { slug: string }) {
    usePageTitle("Dokumen Kondisi Outlet");
    const setNotification = useSetAtom(notificationAtom);
    const { has } = usePermissions();
    const query = useOutletConditionDetail(slug);
    // The shared dialog words STOCK_LOCATION_INVALID for a Gudang; at an outlet the text says the outlet is not live.
    const outcome = withOutletReverseTexts(useActionReverseOutletCondition(slug));
    const document = query.data?.document;
    const [open, setOpen] = useState(false);
    const [checking, setChecking] = useState(false);
    const [checkError, setCheckError] = useState(false);

    // "Periksa Data" and "Muat Ulang" read the document again: a reversal that the lost answer did commit shows as REVERSED.
    const check = async () => {
        setChecking(true);
        setCheckError(false);
        try {
            const result = await query.refetch();
            if (result.isError) setCheckError(true);
            else if (result.data?.document.status === "REVERSED" && result.data.document.reversed_by) {
                outcome.discard();
                setNotification({ title: "Berhasil", message: OUTLET_CONDITION_REVERSED });
                setOpen(false);
            }
        } catch {
            setCheckError(true);
        } finally {
            setChecking(false);
        }
    };

    if (query.isLoading) return <TableSkeleton />;
    if (!document) {
        return (
            <div className="flex w-full flex-col gap-5">
                <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Dokumen Kondisi Outlet</h1>
                    <BackLink />
                </header>
                <Alert variant="destructive" className="rounded-md">
                    <AlertTitle>Dokumen kondisi gagal dimuat. Coba lagi.</AlertTitle>
                    <AlertDescription>
                        <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button>
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    // The condition the document drains first: the source of a move, the condition a reversal takes back.
    const balances = [...document.balances].sort((a, b) => Number(b.condition === document.from_condition) - Number(a.condition === document.from_condition));
    const related = [document.reversal_of, document.reversed_by].filter((ref) => ref !== null);
    const canReverse = has(PERMISSIONS.outlet.itemStockReturn) && document.status === "POSTED" && document.operation === "RECLASSIFY" && !document.reversal_of && !document.reversed_by;

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">{document.document_number}</h1>
                    <Badge variant="outline">{CONDITION_STATUS_LABELS[document.status]}</Badge>
                    <Badge variant="secondary">{conditionMoveText(document)}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <BackLink />
                    {canReverse && <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>Balik Dokumen</Button>}
                </div>
            </header>

            {!open && outcome.status === "uncertain" && (
                <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={`Pembalikan ${document.document_number} belum dipastikan. Muat ulang halaman untuk memastikan.`} actionLabel="Muat Ulang" disabled={checking} onAction={() => void check()} />
            )}
            {open && (
                <ReverseConditionDialog
                    documentNumber={document.document_number}
                    version={document.version}
                    drainedCondition={document.to_condition}
                    outcome={outcome}
                    onClose={() => { setCheckError(false); setOpen(false); }}
                    onCheck={check}
                    checking={checking}
                    checkError={checkError}
                />
            )}
            {!open && outcome.status === "uncertain" && checkError && (
                <Alert variant="destructive" className="rounded-md"><AlertTitle>Data terbaru gagal dimuat. Coba lagi.</AlertTitle></Alert>
            )}

            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Fact label="Item">{document.item.sku} — {document.item.name}</Fact>
                <Fact label="Outlet">{document.outlet.code} {document.outlet.name}</Fact>
                <Fact label="Tanggal Kejadian">{document.occurred_on}</Fact>
                <Fact label="Waktu Posting">{formatWib(document.posted_at)}</Fact>
                <Fact label="Jumlah">{formatNumber(document.qty)}</Fact>
                <Fact label="Dibuat Oleh">{document.created_by}</Fact>
            </dl>
            <section className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold text-foreground">Rincian</h2>
                <p className="text-sm text-foreground">Alasan: {document.reason}</p>
                <p className="text-sm text-foreground">Catatan: {document.notes ?? "—"}</p>
            </section>
            <section className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold text-foreground">Perubahan Saldo Kondisi</h2>
                {balances.map((balance) => (
                    <p key={balance.condition} className="text-sm tabular-nums text-foreground">{conditionLabel(balance.condition)} {formatNumber(balance.before)} ke {formatNumber(balance.after)}</p>
                ))}
            </section>
            {related.length > 0 && (
                <section className="flex flex-col gap-1">
                    <h2 className="text-lg font-semibold text-foreground">Dokumen Terkait</h2>
                    {related.map((ref) => (
                        <Link key={ref.slug} to="/outlet/item-stock/condition/$slug" params={{ slug: ref.slug }} className="text-sm text-primary hover:underline">{ref.document_number}</Link>
                    ))}
                </section>
            )}
        </div>
    );
}
