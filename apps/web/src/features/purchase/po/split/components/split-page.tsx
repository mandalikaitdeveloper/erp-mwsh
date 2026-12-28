import { DraftActionFrame } from "@/features/purchase/po/draft-action/components/draft-action-frame";
import type { SplitKind } from "../split-search";

interface SplitPageProps {
    slug: string;
    /** `lines` (Pisah Draft) or `priority` (Pisah Priority). The body reads it. */
    kind: SplitKind;
}

/** Pisah Draft `/purchase/po/$slug/split`. T17 holds the shell; the table and the preview come with the page track. */
export function SplitPage({ slug, kind }: SplitPageProps) {
    return <DraftActionFrame slug={slug} title={kind === "priority" ? "Pisah Priority" : "Pisah Draft"} />;
}
