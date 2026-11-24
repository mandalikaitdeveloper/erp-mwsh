import { useQuery } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { ApproverBoxes, MakerBox } from "@/components/signature/signature-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { candidatesApproversQueries } from "../candidates-approvers.queries";

interface Props {
    category: PurchaseOrderCategoryDTO;
    period: { month: number; year: number };
}

/**
 * The three boxes of the shown list: "Dibuat Oleh" (the sign-off of the main RM group of the category, BR20), "Diketahui Oleh" (the approver
 * sign-off of the main group, BR15), and "Disetujui Oleh" (fixed text). No sign action.
 */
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
    if (!approvers.data) return null;
    const refetch = () => void approvers.refetch();
    return (
        <section aria-label="Dibuat, diketahui, dan disetujui oleh" className="grid gap-3 sm:grid-cols-3">
            <MakerBox view={approvers.data.sign_off} onImageRefetch={refetch} />
            <ApproverBoxes approverSignOff={approvers.data.approver_sign_off} onImageRefetch={refetch} />
        </section>
    );
}
