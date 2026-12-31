import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";

/** The label of a draft in a preview answer. The API sends the PO number, or the slug of a draft without one; a new draft has no slug. */
export const draftRowLabel = (draft: { slug: string | null; label: string }): string =>
    draft.slug === null ? draft.label : formatPoNumberLabel({ slug: draft.slug, po_number: draft.label === draft.slug ? null : draft.label });
