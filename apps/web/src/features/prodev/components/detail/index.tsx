import { useState } from "react";
import { BOM_STEP, FIRST_STEP } from "@/features/prodev/projection-form.schema";
import type { ProdevDetailTab } from "@/features/prodev/prodev.labels";
import { useProdevProjection } from "@/features/prodev/use.projection";
import { ProjectionModal } from "../projection-modal";
import { DetailActions } from "./detail-actions";
import { ProdevDetailShell } from "./detail-shell";
import { DetailTabs } from "./detail-tabs";
import { FinishAction } from "./finish-action";

interface Props {
    id: string;
    tab: ProdevDetailTab;
    onTabChange: (tab: ProdevDetailTab) => void;
}

/** The Projection detail: header with actions, the tabs, and the edit modal (step 1 or, for "Edit BOM", step 3). */
export function ProdevDetail({ id, tab, onTabChange }: Props) {
    const { projection } = useProdevProjection(undefined, id);
    const [modalStep, setModalStep] = useState<number | null>(null);

    return (
        <ProdevDetailShell
            id={id}
            actions={
                projection && (
                    <div className="flex items-center gap-2">
                        <DetailActions projection={projection} onEdit={() => setModalStep(FIRST_STEP)} />
                        <FinishAction projection={projection} />
                    </div>
                )
            }
        >
            {projection && (
                <DetailTabs
                    projection={projection}
                    tab={tab}
                    onTabChange={onTabChange}
                    onEditBom={() => setModalStep(BOM_STEP)}
                />
            )}
            <ProjectionModal
                open={modalStep !== null}
                onOpenChange={(open) => !open && setModalStep(null)}
                projectionId={id}
                initialStep={modalStep ?? FIRST_STEP}
            />
        </ProdevDetailShell>
    );
}
