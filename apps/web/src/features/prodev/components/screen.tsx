import { useState } from "react";
import { ProdevProjectionList } from "./list";
import { ProjectionModal } from "./projection-modal";

/** The Projection list screen: the list and the create modal. */
export function ProdevProjectionScreen() {
    const [createOpen, setCreateOpen] = useState(false);
    return (
        <>
            <ProdevProjectionList onCreate={() => setCreateOpen(true)} />
            <ProjectionModal open={createOpen} onOpenChange={setCreateOpen} />
        </>
    );
}
