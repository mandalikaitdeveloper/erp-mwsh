import { queryOptions } from "@tanstack/react-query";
import { purchasePoKeys } from "../po.queries";
import * as signedDocumentService from "./signed-document.service";

/** The panel is a read of a few rows, not a list screen: 30 s (ui.md → List loading mode, L396). */
export const SIGNED_DOCUMENT_STALE_MS = 30_000;

export const signedDocumentKeys = {
    // Under the PO root: a PO write (approve, revision) invalidates the root and so reads the history again.
    list: (slug: string) => [...purchasePoKeys.all, "signed-documents", slug] as const,
};

export const signedDocumentQueries = {
    list: (slug: string) =>
        queryOptions({
            queryKey: signedDocumentKeys.list(slug),
            queryFn: () => signedDocumentService.list(slug),
            staleTime: SIGNED_DOCUMENT_STALE_MS,
        }),
};
