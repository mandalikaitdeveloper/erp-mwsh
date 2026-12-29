import { queryOptions } from "@tanstack/react-query";
import { purchasePoKeys } from "../po.queries";
import * as revisionService from "./revision.service";

// The keys sit under the PO root, so a PO write that marks the root stale marks the revisions stale as well. The list key is a
// prefix of the read key: one invalidation covers both.
export const revisionKeys = {
    list: (slug: string) => [...purchasePoKeys.all, "revisions", slug] as const,
    read: (slug: string, revisionSlug: string) => [...revisionKeys.list(slug), revisionSlug] as const,
};

export const revisionQueries = {
    // ui.md → List loading mode (L396): the section "Revisi PO" keeps the rows for 30 s.
    list: (slug: string) =>
        queryOptions({
            queryKey: revisionKeys.list(slug),
            queryFn: () => revisionService.listRevisions(slug),
            staleTime: 30_000,
        }),
    // The compare of a pending row is computed on the current PO, and the PO runs on during the wait (BR21): read it fresh at each open.
    read: (slug: string, revisionSlug: string) =>
        queryOptions({
            queryKey: revisionKeys.read(slug, revisionSlug),
            queryFn: () => revisionService.getRevision(slug, revisionSlug),
            staleTime: 0,
        }),
};
