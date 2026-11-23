import { useQuery } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { ApproverBoxes } from "@/components/signature/signature-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { candidatesApproversQueries } from "../candidates-approvers.queries";

interface Props {
    category: PurchaseOrderCategoryDTO;
    period: { month: number; year: number };
}

/** The "Disetujui Oleh" boxes of the shown list: one per distinct approver of the APPROVED Work Orders (BR15). No sign action. */
export function CandidatesApprovers({ category, period }: Props) {
    const approvers = useQuery(candidatesApproversQueries.list(category, period));

    if (approvers.isLoading) return <Skeleton aria-label="Memuat tanda tangan" className="h-28 w-full" />;
    if (approvers.isError) {
        return (
            <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-3">
                    <span>Tanda tangan tidak dapat dimuat</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void approvers.refetch()}>Coba lagi</Button>
                </AlertDescription>
            </Alert>
        );
    }
    const items = approvers.data?.approvers ?? [];
    // No approved Work Order in the list: no box.
    if (items.length === 0) return null;
    return (
        <section aria-label="Disetujui Oleh" className="grid gap-3 sm:grid-cols-3">
            <ApproverBoxes approvers={items} onImageRefetch={() => void approvers.refetch()} />
        </section>
    );
}
