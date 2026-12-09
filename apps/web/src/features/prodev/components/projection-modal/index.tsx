import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { emptyProjectionFormValues, projectionToFormValues } from "@/features/prodev/projection-form.schema";
import { useProdevBom, useProdevProjection } from "@/features/prodev/use.projection";
import { ProjectionFormDialog } from "./form-dialog";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Set to edit a saved Projection. Unset creates one. */
    projectionId?: string;
    /** Zero-based step to open. "Edit BOM" opens step 3 (index 2). */
    initialStep?: number;
}

function ModalShell({ onOpenChange, children }: { onOpenChange: (open: boolean) => void; children: React.ReactNode }) {
    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-4xl">
                <DialogHeader>
                    <DialogTitle>Proyeksi New Launching</DialogTitle>
                    <DialogDescription className="sr-only">Memuat data Proyeksi.</DialogDescription>
                </DialogHeader>
                {children}
            </DialogContent>
        </Dialog>
    );
}

/** The Projection modal: 4 steps, one request on "Simpan". The form mounts only while the modal is open. */
export function ProjectionModal({ open, onOpenChange, projectionId, initialStep = 0 }: Props) {
    const editId = open ? projectionId : undefined;
    const detail = useProdevProjection(undefined, editId);
    const bom = useProdevBom(editId);

    if (!open) return null;

    if (projectionId === undefined) {
        return (
            <ProjectionFormDialog
                onOpenChange={onOpenChange}
                initialValues={emptyProjectionFormValues()}
                initialStep={initialStep}
            />
        );
    }

    if (detail.isError || bom.isError) {
        return (
            <ModalShell onOpenChange={onOpenChange}>
                <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
                    <p className="text-sm font-bold text-foreground">Proyeksi gagal dimuat</p>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void Promise.all([detail.refetch(), bom.refetch()])}
                    >
                        Coba lagi
                    </Button>
                </div>
            </ModalShell>
        );
    }

    if (!detail.projection || !bom.data) {
        return (
            <ModalShell onOpenChange={onOpenChange}>
                <div className="flex flex-col gap-3" aria-busy="true">
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-40 w-full" />
                </div>
            </ModalShell>
        );
    }

    return (
        <ProjectionFormDialog
            key={detail.projection.id}
            onOpenChange={onOpenChange}
            projection={detail.projection}
            initialValues={projectionToFormValues(detail.projection, bom.data)}
            initialStep={initialStep}
        />
    );
}
