import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { UseFormReturn } from "react-hook-form";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { poQueries } from "@/features/purchase/po/po.queries";
import { buildDefaultValues } from "./po-editor-defaults";
import { diffDraftValues, type DraftDiffLabels, type DraftDifference } from "./po-draft-diff";
import { itemLabel } from "./po-rm-labels";
import type { PurchaseOrderFormValues } from "./po.form.schema";

type StaleDraftReloadOptions = {
    form: UseFormReturn<PurchaseOrderFormValues>;
    slug: string | undefined;
    /** Item names ("SKU - name") by item id; the reload adds the names of the saved version. */
    itemLabels: Map<string, string>;
    labels: () => Omit<DraftDiffLabels, "item">;
    onReloaded: (fresh: ResponsePurchaseOrderDTO) => void;
};

/**
 * After a stale-version conflict: load the saved draft into the form, and keep what the buyer had typed for review.
 * A reload that finishes after the editor is gone, or after a newer reload started, changes nothing.
 */
export function useStaleDraftReload({ form, slug, itemLabels, labels, onReloaded }: StaleDraftReloadOptions) {
    const queryClient = useQueryClient();
    const [reloading, setReloading] = useState(false);
    const [unsaved, setUnsaved] = useState<{ mine: PurchaseOrderFormValues; differences: DraftDifference[] } | null>(null);
    const [failed, setFailed] = useState(false);
    const request = useRef(0);
    useEffect(() => () => { request.current += 1; }, []);

    const reload = async () => {
        if (!slug) return;
        const mine = ++request.current;
        setReloading(true);
        try {
            // An explicit reload always reads again: the cached draft is the stale one the conflict was about.
            const fresh = await queryClient.query({ ...poQueries.detail(slug), staleTime: 0 });
            if (mine !== request.current) return;
            for (const line of fresh.items ?? []) if (line.item) itemLabels.set(line.item.id, itemLabel(line.item));
            const current = form.getValues();
            const saved = buildDefaultValues(fresh);
            const differences = diffDraftValues(current, saved, { ...labels(), item: Object.fromEntries(itemLabels) });
            form.reset(saved);
            setUnsaved(differences.length > 0 ? { mine: current, differences } : null);
            setFailed(false);
            onReloaded(fresh);
        } catch {
            // The form, the conflict, and the edits stay as they were; the notice shows the failure and retries.
            if (mine === request.current) setFailed(true);
        } finally {
            if (mine === request.current) setReloading(false);
        }
    };
    return { reloading, failed, unsaved, setUnsaved, reload };
}
