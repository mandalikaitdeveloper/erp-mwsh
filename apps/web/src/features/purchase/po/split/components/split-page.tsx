import { DraftActionFrame } from "@/features/purchase/po/draft-action/components/draft-action-frame";
import { SplitBody } from "./split-body";

/** Pisah Priority `/purchase/po/$slug/split?kind=priority`: the frame (states, permission) and the body. A new draft version resets the form. */
export function SplitPage({ slug }: { slug: string }) {
    return (
        <DraftActionFrame slug={slug} title="Pisah Priority">
            {(po) => <SplitBody key={po.version} po={po} />}
        </DraftActionFrame>
    );
}
