import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestMergePreviewDTO, ResponseMergeDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BlockerStrip } from "@/components/ui/blocker-strip";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DraftActionFrame } from "@/features/purchase/po/draft-action/components/draft-action-frame";
import { DraftActionFooter, DraftActionPreviewRegion } from "@/features/purchase/po/draft-action/components/draft-action-footer";
import { draftActionAlertOf, type DraftActionAlert } from "@/features/purchase/po/draft-action/draft-action-errors";
import { poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { mergeDraftsParam } from "../merge-search";
import { useActionMergeDrafts, useMergePreview, type MergeBody } from "../use.merge";
import { MergeConfirmDialog } from "./merge-confirm-dialog";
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
    /** The selection and the main draft at the page open: the base of the unsaved-changes check (DS-M03). */
    initial: { drafts: readonly string[]; main: string };
}

/** True when the selection or the main draft differs from the page open. The order of the drafts does not count. */
const selectionChanged = (initial: MergeBodyProps["initial"], slugs: readonly string[], main: string): boolean =>
    main !== initial.main || [...slugs].sort().join("\n") !== [...initial.drafts].sort().join("\n");

/** What the page shows for a refused write: the mapped alert, or the message of any other confirmed refusal (400, 404, 409 key). */
function refusalOf(error: unknown, category: string): DraftActionAlert {
    return draftActionAlertOf(error, { category })
        ?? { kind: "message", text: error instanceof ApiClientError ? error.message : "Penggabungan gagal. Coba lagi.", reload: false, blockers: [] };
}

function MergeBody({ po, slugs, initial }: MergeBodyProps) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    const read = useMergeDrafts(slugs);
    const [reason, setReason] = useState("");
    const merge = useActionMergeDrafts();
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [refusal, setRefusal] = useState<DraftActionAlert | null>(null);

    // A confirmed refusal (the first send, or a resend with a listed code) goes to the page; the dialog closes and the reason stays.
    const rejection = merge.postReplayRejection ?? merge.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        setRefusal(refusalOf(rejection.error, po.category));
        setConfirmOpen(false);
        merge.acknowledge(rejection.key);
    }, [rejection?.key]);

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
    const blockerContext = {
        drafts: answer?.drafts ?? [],
        currencyOf: (slug: string) => valid.find((draft) => draft.slug === slug)?.currency,
    };
    const blockers = answer === undefined ? [] : mergeBlockerItems(answer.blockers, blockerContext);
    const uncertain = merge.status === "uncertain" || merge.resending;
    const disabledReason = !ready ? `Minimal ${MERGE_DRAFTS_MIN} draft diperlukan`
        : answer === undefined ? "Pratinjau belum tersedia"
            : blockers.length > 0 ? `Ada ${blockers.length} penyebab yang harus diselesaikan`
                : uncertain ? "Status penyimpanan belum pasti" : null;

    const mainLabel = answer?.drafts.find((draft) => draft.slug === mainSlug)?.label ?? mainSlug;
    const removedLabels = answer?.drafts.filter((draft) => draft.slug !== mainSlug).map((draft) => draft.label) ?? [];
    const finish = (response: ResponseMergeDTO) => {
        setConfirmOpen(false);
        notify({ title: "Purchase Order", message: `${response.removed.length + 1} draft digabung ke ${mainLabel}` });
        void navigate({ to: "/purchase/po/$slug", params: { slug: response.main.slug } });
    };
    const submit = async () => {
        if (input === null) return;
        setRefusal(null);
        // The reason stays as typed; a blank reason is none (BR15). The key comes from the outcome layer: one per page open.
        const body: MergeBody = { drafts: input.drafts, main_slug: input.main_slug, reason: reason.trim() === "" ? null : reason };
        try {
            const result = await merge.submit(body);
            if (result.sent) finish(result.response);
        } catch {
            // The outcome layer holds the result: a refusal reaches the page through `rejection`, a lost answer stays in the dialog.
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
    // "Muat Ulang": read the drafts again. A new version makes a new preview input, and so a new attempt key.
    const reload = () => {
        setRefusal(null);
        for (const slug of validSlugs) void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
    };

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
            {refusal?.kind === "blockers" && <BlockerStrip items={mergeBlockerItems(refusal.blockers, blockerContext)} />}
            {refusal?.kind === "message" && (
                <Alert variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center gap-3">
                        {refusal.text}
                        {refusal.reload && <Button type="button" size="sm" variant="outline" onClick={reload}>Muat Ulang</Button>}
                    </AlertDescription>
                </Alert>
            )}
            <DraftActionFooter
                blockers={[]}
                warnings={[]}
                disabledReason={disabledReason}
                previewLoading={read.isLoading || preview.isLoading}
                reasonSlot={(
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="merge-reason">Alasan (opsional)</Label>
                        <Textarea id="merge-reason" value={reason} maxLength={REASON_MAX} disabled={uncertain || merge.isSaving} onChange={(event) => setReason(event.target.value)} />
                    </div>
                )}
                primary={{ label: "Gabungkan", pendingLabel: "Menggabungkan...", onClick: () => { setRefusal(null); setConfirmOpen(true); }, pending: merge.isSaving }}
                cancel={{ dirty: reason !== "" || selectionChanged(initial, slugs, mainSlug), uncertain, onLeave: () => void navigate({ to: "/purchase/po/$slug", params: { slug: po.slug } }), onDiscardKey: merge.discard, disabled: merge.isSaving }}
            />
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
        </div>
    );
}

/** Gabung Draft `/purchase/po/merge`: the main draft decides the category and status checks, the body shows the preview (BR9). */
export function MergePage({ drafts, main }: MergePageProps) {
    // `MergeBody` remounts when the main draft changes, so the page keeps the state of the open (DS-M03).
    const [opened] = useState(() => ({ drafts, main }));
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
            {(po) => <MergeBody key={po.slug} po={po} slugs={drafts} initial={{ drafts: opened.drafts, main: opened.main ?? po.slug }} />}
        </DraftActionFrame>
    );
}
