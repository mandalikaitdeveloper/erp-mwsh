import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ResponsePurchaseOrderSignedDocumentDownloadDTO } from "@erp/shared/purchase/po/signed-document/signed-document.schema";
import { ApiClientError } from "@/lib/api";
import { isSafeFileUrl } from "@/lib/file-url";
import { errorAtom } from "@/shared/store";
import { poQueries, purchasePoKeys } from "../po.queries";
import { signedDocumentKeys, signedDocumentQueries } from "./signed-document.queries";
import * as signedDocumentService from "./signed-document.service";

/** READ: every signed document of the PO. It waits for the panel to open (`enabled`). */
export function useSignedDocuments(slug: string, enabled: boolean) {
    const options = signedDocumentQueries.list(slug);
    return useQuery({ ...options, queryFn: enabled ? options.queryFn : skipToken });
}

/** READ: the steps of the approval progress of the PO (BR7). The detail page mounts it, so it reads each time the page opens. */
export function useApprovalProgress(slug: string) {
    return useQuery(poQueries.approvalProgress(slug));
}

/**
 * ACTION: "Lihat". The tab opens inside the click so a popup blocker allows it; the presigned URL is read in the same click,
 * without retry (L649). A refused read (403, 404) reads the open PO and the history again. The URL passes the protocol check (FS03).
 */
export function useActionSignedDocumentView(poSlug: string) {
    const queryClient = useQueryClient();
    const setError = useSetAtom(errorAtom);
    const download = useMutation<ResponsePurchaseOrderSignedDocumentDownloadDTO, ApiClientError, { documentSlug: string }>({
        mutationFn: async ({ documentSlug }) => {
            const link = await signedDocumentService.download(poSlug, documentSlug);
            if (!isSafeFileUrl(link.url)) throw new ApiClientError(502, "Tautan unduhan dokumen tidak aman.");
            return link;
        },
        onError: (error) => {
            if (error.status !== 403 && error.status !== 404) return;
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(poSlug) });
            void queryClient.invalidateQueries({ queryKey: signedDocumentKeys.list(poSlug) });
        },
    });
    const view = (documentSlug: string) => {
        const tab = window.open("", "_blank");
        if (!tab) {
            setError({ message: "Browser memblokir jendela baru. Izinkan pop-up untuk membuka dokumen." });
            return;
        }
        tab.opener = null;
        download.mutate({ documentSlug }, {
            onSuccess: ({ url }) => { tab.location.href = url; },
            onError: (error) => { tab.close(); setError({ message: error.message }); },
        });
    };
    return { view, isPending: download.isPending };
}
