import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { Merge } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestMergePreviewDTO, ResponseMergeDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BlockerStrip } from "@/components/ui/blocker-strip";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { DraftActionPreviewRegion } from "@/features/purchase/po/draft-action/components/draft-action-footer";
import { DraftActionPanel, DraftActionPanelForm } from "@/features/purchase/po/draft-action/components/draft-action-panel";
import { draftActionAlertOf, type DraftActionAlert } from "@/features/purchase/po/draft-action/draft-action-errors";
import { poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useActionMergeDrafts, useMergePreview, type MergeBody as MergeRequestBody, type MergeOptions } from "../use.merge";
import { MERGE_DRAFTS_MIN } from "../merge-limits";
import { MergeConfirmDialog } from "./merge-confirm-dialog";
import { MergeDraftPicker } from "./merge-draft-picker";
import { MergeDraftTable } from "./merge-draft-table";
import { MergeDifferences, MergeResult } from "./merge-preview-sections";
import { mergeBlockerItems } from "./merge-text";
import { useMergeDrafts } from "./use-merge-drafts";

/** The most characters of the reason (the contract `reason`, PU2 ui.md Elements). */
const REASON_MAX = 500;

type RefreshOptions = Pick<MergeOptions, "refreshQueryKeys" | "onRefreshResult">;

export interface MergePanelProps extends RefreshOptions {
    /** The drafts of the open (1 to 10). The first one is the main draft. */
    slugs: readonly string[];
    /** The control that opened the panel. */
    opener?: HTMLElement | null;
    onClose: () => void;
    /** Runs after the panel closed on a save. The opener clears its selection, or leaves a detail whose PO is gone. */
    onMerged?: (response: ResponseMergeDTO) => void;
}

interface MergePanelBodyProps extends RefreshOptions {
    /** The first draft of the open. It gives the supplier of the picker, and it stays the same draft for the whole open. */
    po: ResponsePurchaseOrderDTO;
    initialSlugs: readonly string[];
    onClose: () => void;
    onMerged?: (response: ResponseMergeDTO) => void;
}

/** What the panel shows for a refused write: the mapped alert, or the message of any other confirmed refusal (400, 404, 409 key). */
function refusalOf(error: unknown, category: string): DraftActionAlert {
    return draftActionAlertOf(error, { category })
        ?? { kind: "message", text: error instanceof ApiClientError ? error.message : "Penggabungan gagal. Coba lagi.", reload: false, blockers: [] };
}

function MergePanelBody({ po, initialSlugs, onClose, onMerged, refreshQueryKeys, onRefreshResult }: MergePanelBodyProps) {
    const queryClient = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    // The selection lives in the panel, not in the URL (ui.md → Panel "Gabung Draft").
    const [slugs, setSlugs] = useState<readonly string[]>(initialSlugs);
    const [chosenMain, setChosenMain] = useState(po.slug);
    const [reason, setReason] = useState("");
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [refusal, setRefusal] = useState<DraftActionAlert | null>(null);
    const read = useMergeDrafts(slugs);
    const merge = useActionMergeDrafts({ refreshQueryKeys, onRefreshResult });

    // A confirmed refusal (the first send, or a resend with a listed code) goes to the panel; the dialog closes and the reason stays.
    const rejection = merge.postReplayRejection ?? merge.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        setRefusal(refusalOf(rejection.error, po.category));
        setConfirmOpen(false);
        merge.acknowledge(rejection.key);
    }, [rejection?.key]);

    const valid = read.drafts;
    const validSlugs = valid.map((draft) => draft.slug);
    const mainSlug = validSlugs.includes(chosenMain) ? chosenMain : (validSlugs[0] ?? chosenMain);
    const main = valid.find((draft) => draft.slug === mainSlug) ?? po;
    const failed = read.error !== null;
    const ready = !read.isLoading && !failed && valid.length >= MERGE_DRAFTS_MIN;
    const input: RequestMergePreviewDTO | null = ready
        ? { drafts: valid.map((draft) => ({ slug: draft.slug, expected_version: draft.version })), main_slug: mainSlug }
        : null;
    const preview = useMergePreview(input);
    const uncertain = merge.status === "uncertain" || merge.resending;
    const changed = reason !== "" || mainSlug !== initialSlugs[0] || [...slugs].sort().join("\n") !== [...initialSlugs].sort().join("\n");
    const guard = usePanelGuard({ dirty: changed || uncertain, onClose });

    const select = (nextSlugs: readonly string[], nextMain: string) => {
        setRefusal(null);
        setSlugs(nextSlugs);
        setChosenMain(nextMain);
    };
    // Without its main draft, the first draft that stays becomes the main draft (`mainSlug`).
    const remove = (slug: string) => select(validSlugs.filter((candidate) => candidate !== slug), mainSlug);

    // A line difference names `line_slug` of the main draft only: the item name comes from the main draft detail that the panel read.
    const mainLineName = (lineSlug: string) => main.items?.find((line) => line.slug === lineSlug)?.item.name;
    const answer = input === null ? undefined : preview.data;
    const previewError = preview.error === null ? null : (draftActionAlertOf(preview.error, { category: po.category })?.text ?? "Pratinjau penggabungan gagal dimuat");
    const blockerContext = {
        drafts: answer?.drafts ?? [],
        currencyOf: (slug: string) => valid.find((draft) => draft.slug === slug)?.currency,
    };
    const blockers = answer === undefined ? [] : mergeBlockerItems(answer.blockers, blockerContext);
    const disabledReason = failed ? "Draft gagal dimuat"
        : !ready ? `Minimal ${MERGE_DRAFTS_MIN} draft diperlukan`
            : answer === undefined ? "Pratinjau belum tersedia"
                : blockers.length > 0 ? `Ada ${blockers.length} penyebab yang harus diselesaikan`
                    : uncertain ? "Status penyimpanan belum pasti" : null;

    const mainLabel = answer?.drafts.find((draft) => draft.slug === mainSlug)?.label ?? mainSlug;
    const removedLabels = answer?.drafts.filter((draft) => draft.slug !== mainSlug).map((draft) => draft.label) ?? [];
    const finish = (response: ResponseMergeDTO) => {
        setConfirmOpen(false);
        notify({ title: "Purchase Order", message: `${response.removed.length + 1} draft digabung ke ${mainLabel}` });
        guard.allowLeave();
        onClose();
        onMerged?.(response);
    };
    const submit = async () => {
        if (input === null) return;
        setRefusal(null);
        // The reason stays as typed; a blank reason is none (PU2 BR15). The key comes from the outcome layer: one per panel open.
        const body: MergeRequestBody = { drafts: input.drafts, main_slug: input.main_slug, reason: reason.trim() === "" ? null : reason };
        try {
            const result = await merge.submit(body);
            if (result.sent) finish(result.response);
        } catch {
            // The outcome layer holds the result: a refusal reaches the panel through `rejection`, a lost answer stays in the dialog.
        }
    };
    const resend = async () => {
        try {
            const result = await merge.resend();
            if (result.sent) finish(result.response);
        } catch {
            // As above.
        }
    };
    // "Muat Ulang" and "Coba Lagi": read the drafts again. A new version makes a new preview input, and so a new attempt key.
    const reload = () => {
        setRefusal(null);
        for (const slug of slugs) void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
    };

    return (
        <>
            <DraftActionPanelForm
                guard={guard} uncertain={uncertain} saving={merge.isSaving} onDiscardKey={merge.discard} onClose={onClose}
                blockers={[]} warnings={[]} disabledReason={disabledReason} previewLoading={read.isLoading || preview.isLoading}
                primary={{ label: "Gabungkan", pendingLabel: "Menggabungkan...", onClick: () => { setRefusal(null); setConfirmOpen(true); } }}
                outcome={(
                    <>
                        {refusal?.kind === "blockers" && <BlockerStrip items={mergeBlockerItems(refusal.blockers, blockerContext)} />}
                        {refusal?.kind === "message" && (
                            <Alert variant="destructive">
                                <AlertDescription className="flex flex-wrap items-center gap-3">
                                    {refusal.text}
                                    {refusal.reload && <Button type="button" size="sm" variant="outline" onClick={reload}>Muat Ulang</Button>}
                                </AlertDescription>
                            </Alert>
                        )}
                    </>
                )}
                noteSlot={(
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="merge-reason">Alasan (opsional)</Label>
                        <Textarea id="merge-reason" value={reason} maxLength={REASON_MAX} disabled={uncertain || merge.isSaving} onChange={(event) => setReason(event.target.value)} />
                    </div>
                )}
            >
                {read.missingCount > 0 && (
                    <Alert variant="warning"><AlertDescription>{read.missingCount} draft tidak ditemukan atau bukan draft</AlertDescription></Alert>
                )}
                {failed && (
                    <Alert variant="destructive">
                        <AlertDescription className="flex flex-wrap items-center gap-3">
                            Draft gagal dimuat.
                            <Button type="button" size="sm" variant="outline" onClick={reload}>Coba Lagi</Button>
                        </AlertDescription>
                    </Alert>
                )}
                <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">Draft yang digabung</span>
                    <MergeDraftPicker supplierSlug={po.supplier.slug} currency={main.currency} selected={validSlugs} onAdd={(slug) => select([...validSlugs, slug], mainSlug)} />
                </div>
                {!read.isLoading && !failed && !ready && <p className="text-sm text-muted-foreground">Pilih minimal 2 draft untuk digabung</p>}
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
                                <MergeDraftTable drafts={answer.drafts} mainSlug={mainSlug} currency={main.currency} onMainChange={(slug) => select(validSlugs, slug)} onRemove={remove} />
                                <MergeDifferences preview={answer} currency={main.currency} itemNameOf={mainLineName} />
                                <MergeResult preview={answer} currency={main.currency} />
                            </>
                        )}
                    </DraftActionPreviewRegion>
                )}
                <BlockerStrip items={blockers} />
            </DraftActionPanelForm>
            {answer !== undefined && (
                <MergeConfirmDialog
                    open={confirmOpen}
                    onOpenChange={setConfirmOpen}
                    mainLabel={mainLabel}
                    removedLabels={removedLabels}
                    saving={merge.isSaving}
                    uncertain={uncertain}
                    uncertainText={poOutcomeDescription(merge.reloadError, merge.error, "Draft tidak akan digabung dua kali.")}
                    canResend={merge.canResend}
                    onConfirm={() => void submit()}
                    onResend={() => void resend()}
                    onCheckData={() => void merge.checkData()}
                    onDiscard={merge.discard}
                />
            )}
        </>
    );
}

/**
 * The side panel "Gabung Draft" (draft-move-panel ui.md, BR14): the PU2 merge in a panel. Mount it to open it. The confirm dialog
 * opens over it (U15). After a save it closes, and the screen under it stays (U12).
 */
export function MergePanel({ slugs, opener, onClose, onMerged, refreshQueryKeys, onRefreshResult }: MergePanelProps) {
    const [first] = slugs;
    if (first === undefined) return null;
    return (
        <DraftActionPanel
            slug={first} title="Gabung Draft" icon={Merge} opener={opener} onClose={onClose}
            describe={(po) => `${po.supplier.name} · ${po.currency}`}
        >
            {(po) => <MergePanelBody po={po} initialSlugs={slugs} onClose={onClose} onMerged={onMerged} refreshQueryKeys={refreshQueryKeys} onRefreshResult={onRefreshResult} />}
        </DraftActionPanel>
    );
}
