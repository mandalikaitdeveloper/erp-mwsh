import { DraftActionFrame } from "@/features/purchase/po/draft-action/components/draft-action-frame";
import type { SplitKind } from "../split-search";
import { SplitBody } from "./split-body";

interface SplitPageProps {
    slug: string;
    /** `lines` (Pisah Draft) or `priority` (Pisah Priority). The body reads it. */
    kind: SplitKind;
}

/** Pisah Draft `/purchase/po/$slug/split`: the frame (states, permission) and the body. A new draft version resets the form. */
export function SplitPage({ slug, kind }: SplitPageProps) {
    return (
        <DraftActionFrame slug={slug} title={kind === "priority" ? "Pisah Priority" : "Pisah Draft"}>
            {(po) => <SplitBody key={po.version} po={po} kind={kind} />}
        </DraftActionFrame>
    );
}
