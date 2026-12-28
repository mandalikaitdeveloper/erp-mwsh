import { useEffect, useState } from "react";
import { skipToken, useQuery, type QueryKey } from "@tanstack/react-query";

/** ui.md U6: a preview reads the whole input after it stays still for this long. */
export const DRAFT_ACTION_PREVIEW_DEBOUNCE_MS = 300;

interface DraftActionPreviewOptions<TBody, TAnswer> {
    /** The whole input of the page; `null` waits (nothing to preview yet). */
    input: TBody | null;
    /** One key per input, so an answer belongs to its input only. */
    queryKey: (body: TBody) => QueryKey;
    fetchPreview: (body: TBody) => Promise<TAnswer>;
}

/**
 * The preview of a draft action page (BR9; ui.md U6). The input settles for 300 ms, then one preview goes out. The last answer
 * wins: an answer is stored under the key of its own input, so a late answer of an older input never shows. While a new input
 * waits or reloads, `data` is empty and `isLoading` is true, so the page shows its own `Skeleton` (DS-M04).
 */
export function useDraftActionPreview<TBody, TAnswer>({ input, queryKey, fetchPreview }: DraftActionPreviewOptions<TBody, TAnswer>) {
    const inputText = input === null ? null : JSON.stringify(input);
    const [settled, setSettled] = useState<{ text: string | null; body: TBody | null }>({ text: inputText, body: input });

    useEffect(() => {
        if (inputText === settled.text) return;
        if (input === null) {
            setSettled({ text: null, body: null });
            return;
        }
        const timer = setTimeout(() => setSettled({ text: inputText, body: input }), DRAFT_ACTION_PREVIEW_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [input, inputText, settled.text]);

    const body = settled.body;
    const waiting = inputText !== settled.text && input !== null;
    const query = useQuery({
        queryKey: body === null ? ["purchase.po.draft-action-preview", "idle"] : queryKey(body),
        queryFn: body === null ? skipToken : () => fetchPreview(body),
        staleTime: 0,
    });
    const isCurrent = !waiting && input !== null && body !== null;
    return {
        data: isCurrent ? query.data : undefined,
        error: isCurrent ? query.error : null,
        isLoading: waiting || (body !== null && query.isFetching && query.data === undefined),
        refetch: query.refetch,
    };
}
