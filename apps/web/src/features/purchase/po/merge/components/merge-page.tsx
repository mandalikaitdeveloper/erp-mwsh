import { DraftActionFrame } from "@/features/purchase/po/draft-action/components/draft-action-frame";

interface MergePageProps {
    /** The slugs of the URL (1–10). The body (page track) shows them in the draft table. */
    drafts: readonly string[];
    /** The main draft: the first slug unless the URL names another. `null` without drafts. */
    main: string | null;
}

/** Gabung Draft `/purchase/po/merge`. T17 holds the shell: the main draft decides the category and status checks. */
export function MergePage({ main }: MergePageProps) {
    return <DraftActionFrame slug={main} title="Gabung Draft" />;
}
