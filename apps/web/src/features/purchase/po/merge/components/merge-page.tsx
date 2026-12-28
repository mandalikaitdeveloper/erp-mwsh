import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestMergePreviewDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BlockerStrip } from "@/components/ui/blocker-strip";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DraftActionFrame } from "@/features/purchase/po/draft-action/components/draft-action-frame";
import { DraftActionFooter, DraftActionPreviewRegion } from "@/features/purchase/po/draft-action/components/draft-action-footer";
import { draftActionAlertOf } from "@/features/purchase/po/draft-action/draft-action-errors";
import { mergeDraftsParam } from "../merge-search";
import { useMergePreview } from "../use.merge";
import { MergeDraftPicker } from "./merge-draft-picker";
import { MERGE_DRAFTS_MIN, MergeDraftTable } from "./merge-draft-table";
import { MergeDifferences, MergeResult } from "./merge-preview-sections";
import { mergeBlockerItems } from "./merge-text";
import { useMergeDrafts } from "./use-merge-drafts";

/** The most characters of the reason (the contract `reason`, ui.md Elements). */
const REASON_MAX = 500;

interface MergePageProps {
    /** The slugs of the URL (1–10). */
    drafts: readonly string[];
    /** The main draft: the first slug unless the URL names another. `null` without drafts. */
    main: string | null;
}

interface MergeBodyProps {
    po: ResponsePurchaseOrderDTO;
    slugs: readonly string[];
}

function MergeBody({ po, slugs }: MergeBodyProps) {
    const navigate = useNavigate();
    const read = useMergeDrafts(slugs);
    const [reason, setReason] = useState("");

    const valid = read.drafts;
    const validSlugs = valid.map((draft) => draft.slug);
    const mainSlug = validSlugs.includes(po.slug) ? po.slug : (validSlugs[0] ?? po.slug);
    const ready = !read.isLoading && valid.length >= MERGE_DRAFTS_MIN;
    const input: RequestMergePreviewDTO | null = ready
        ? { drafts: valid.map((draft) => ({ slug: draft.slug, expected_version: draft.version })), main_slug: mainSlug }
        : null;
    const preview = useMergePreview(input);
    if (read.error !== null) throw read.error;

    // The selection lives in the URL (ui.md → List state in the URL): the first row is the main draft unless `main` says otherwise.
    const select = (nextDrafts: readonly string[], nextMain: string) =>
        void navigate({ to: "/purchase/po/merge", search: { drafts: mergeDraftsParam(nextDrafts), main: nextMain }, replace: true });
    const remove = (slug: string) => {
        const rest = validSlugs.filter((candidate) => candidate !== slug);
        select(rest, slug === mainSlug ? (rest[0] ?? mainSlug) : mainSlug);
    };

    // A line difference names `line_slug` of the main draft only: the item name comes from the main draft detail that the page read.
    const mainItems = valid.find((draft) => draft.slug === mainSlug)?.items ?? [];
    const mainLineName = (lineSlug: string) => mainItems.find((line) => line.slug === lineSlug)?.item.name;
    const answer = preview.data;
    const previewError = preview.error === null ? null : (draftActionAlertOf(preview.error, { category: po.category })?.text ?? "Pratinjau penggabungan gagal dimuat");
    const blockers = answer === undefined ? [] : mergeBlockerItems(answer.blockers, {
        drafts: answer.drafts,
        currencyOf: (slug) => valid.find((draft) => draft.slug === slug)?.currency,
    });
    const disabledReason = !ready ? `Minimal ${MERGE_DRAFTS_MIN} draft diperlukan`
        : answer === undefined ? "Pratinjau belum tersedia"
            : blockers.length > 0 ? `Ada ${blockers.length} penyebab yang harus diselesaikan` : null;

    return (
        <div className="flex flex-col gap-5">
            {read.missingCount > 0 && (
                <Alert variant="warning"><AlertDescription>{read.missingCount} draft tidak ditemukan atau bukan draft</AlertDescription></Alert>
            )}
            <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">Draft yang digabung</span>
                <MergeDraftPicker supplierSlug={po.supplier.slug} currency={po.currency} selected={validSlugs} onAdd={(slug) => select([...validSlugs, slug], mainSlug)} />
            </div>
            {!read.isLoading && valid.length < MERGE_DRAFTS_MIN && <p className="text-sm text-muted-foreground">Pilih minimal 2 draft untuk digabung</p>}
            {(read.isLoading || ready) && (
                <DraftActionPreviewRegion isLoading={read.isLoading || preview.isLoading} label="Pratinjau penggabungan">
                    {previewError !== null && (
                        <Alert variant="destructive">
                            <AlertDescription className="flex flex-wrap items-center gap-3">
                                {previewError}
                                <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>Coba Lagi</Button>
                            </AlertDescription>
                        </Alert>
                    )}
                    {answer !== undefined && (
                        <>
                            <MergeDraftTable drafts={answer.drafts} mainSlug={mainSlug} currency={po.currency} onMainChange={(slug) => select(validSlugs, slug)} onRemove={remove} />
                            <MergeDifferences preview={answer} currency={po.currency} itemNameOf={mainLineName} />
                            <MergeResult preview={answer} currency={po.currency} />
                        </>
                    )}
                </DraftActionPreviewRegion>
            )}
            <BlockerStrip items={blockers} />
            <DraftActionFooter
                blockers={[]}
                warnings={[]}
                disabledReason={disabledReason}
                previewLoading={read.isLoading || preview.isLoading}
                reasonSlot={(
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="merge-reason">Alasan (opsional)</Label>
                        <Textarea id="merge-reason" value={reason} maxLength={REASON_MAX} onChange={(event) => setReason(event.target.value)} />
                    </div>
                )}
                // The confirmation dialog and the write come with the next task (T46); the reason state stays here.
                primary={{ label: "Gabungkan", pendingLabel: "Menggabungkan...", onClick: () => undefined }}
            />
        </div>
    );
}

/** Gabung Draft `/purchase/po/merge`: the main draft decides the category and status checks, the body shows the preview (BR9). */
export function MergePage({ drafts, main }: MergePageProps) {
    if (main === null) {
        return (
            <div className="flex w-full flex-col gap-5">
                <DraftActionFrame slug={null} title="Gabung Draft" />
                <p className="text-sm text-muted-foreground">Pilih minimal 2 draft untuk digabung</p>
                <Button asChild variant="outline" className="w-fit"><Link to="/purchase/po">Pilih dari Daftar</Link></Button>
            </div>
        );
    }
    return (
        <DraftActionFrame slug={main} title="Gabung Draft">
            {(po) => <MergeBody key={po.slug} po={po} slugs={drafts} />}
        </DraftActionFrame>
    );
}
