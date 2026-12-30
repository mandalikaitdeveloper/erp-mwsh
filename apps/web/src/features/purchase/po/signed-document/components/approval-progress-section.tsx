import type { ResponsePurchaseOrderApprovalProgressDTO } from "@erp/shared/purchase/approval/approval.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatWib } from "@/lib/utils";
import { useApprovalProgress } from "../use.signed-document";

type Step = ResponsePurchaseOrderApprovalProgressDTO["steps"][number];

const STEP_LABEL: Record<Step["key"], string> = {
    PPIC_SIGNATURE: "Tanda tangan PPIC",
    MANAGER_SC_SIGNATURE: "Tanda tangan Manager SC",
    SUBMIT: "Pengajuan PO",
    PO_APPROVAL_DOCUMENT: "Persetujuan dan dokumen",
    ORDERED: "Penerbitan PO",
};

const STATUS_TEXT: Record<Step["status"], string> = { DONE: "Selesai", WAITING: "Menunggu", PENDING: "Belum", SKIPPED: "Tidak ada" };
const STATUS_CLASS: Record<Step["status"], string> = {
    DONE: "text-success",
    WAITING: "text-warning",
    PENDING: "text-muted-foreground",
    SKIPPED: "text-muted-foreground",
};

const GROUP_TITLE = "Recommendation Approval";

type Block = { kind: "group"; unit: string | null; steps: Step[] } | { kind: "steps"; steps: Step[] };

/** The two signature steps of one source unit form one group; the other steps follow in the order of the wire (api.md → Approval progress). */
function toBlocks(steps: Step[]): Block[] {
    const blocks: Block[] = [];
    for (const step of steps) {
        const last = blocks.at(-1);
        if (step.group !== null) {
            if (last?.kind === "group" && last.unit === step.detail) last.steps.push(step);
            else blocks.push({ kind: "group", unit: step.detail, steps: [step] });
        } else if (last?.kind === "steps") {
            last.steps.push(step);
        } else {
            blocks.push({ kind: "steps", steps: [step] });
        }
    }
    return blocks;
}

function StepRow({ step, number }: { step: Step; number: number }) {
    // A signature step shows the unit in its group heading, so the detail shows only for the other steps (the document name).
    const detail = step.group === null ? step.detail : null;
    return (
        <li className="flex min-w-0 items-start gap-3 py-1 text-sm [overflow-wrap:anywhere]">
            <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-muted-foreground",
                step.status === "WAITING" && "bg-primary text-primary-foreground", step.status === "DONE" && "bg-success/10 text-success")}>{number}</span>
            <div className="min-w-0">
                <span className="font-medium">{STEP_LABEL[step.key]}</span>
                {detail !== null && <span className="block text-xs text-muted-foreground">{detail}</span>}
                <div className="mt-1 flex flex-wrap gap-x-2 text-xs">
                    <span className={cn("font-medium", STATUS_CLASS[step.status])}>{STATUS_TEXT[step.status]}</span>
                    {step.actor_name !== null && <span className="text-muted-foreground">{step.actor_name}</span>}
                    {step.at !== null && <span className="text-muted-foreground">{formatWib(step.at)}</span>}
                </div>
            </div>
        </li>
    );
}

/**
 * The detail section "Progres Persetujuan" (BR7, AC10). A manual PO has no Recommendation group. Every PO shows at least the
 * Submit and Ordered steps, so the section has no empty state.
 */
export function ApprovalProgressSection({ slug }: { slug: string }) {
    const query = useApprovalProgress(slug);

    return (
        <Card className="gap-0 py-0 shadow-none">
            <CardHeader className="flex min-h-14 items-center border-b border-muted md:px-5 [.border-b]:pb-0">
                <CardTitle className="text-base md:text-lg"><h2>Progres Persetujuan</h2></CardTitle>
            </CardHeader>
            <CardContent className="py-4 md:px-5">
                {query.isPending ? (
                    <div className="flex flex-col gap-2">
                        <Skeleton className="h-6 w-full" />
                        <Skeleton className="h-6 w-full" />
                        <Skeleton className="h-6 w-full" />
                    </div>
                ) : query.isError ? (
                    <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-3">
                            <span>Progres persetujuan tidak dapat dimuat</span>
                            <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba Lagi</Button>
                        </AlertDescription>
                    </Alert>
                ) : (
                    <div className="flex flex-col gap-2">
                        {toBlocks(query.data.steps).map((block, index) =>
                            block.kind === "group" ? (
                                <div
                                    key={`group-${index}`}
                                    role="group"
                                    aria-label={block.unit === null ? GROUP_TITLE : `${GROUP_TITLE} ${block.unit}`}
                                    className="rounded-md border border-border px-3 py-2"
                                >
                                    <p className="text-xs font-bold">{block.unit === null ? GROUP_TITLE : `${GROUP_TITLE} · ${block.unit}`}</p>
                                    <ul className="grid gap-3 md:grid-cols-2">{block.steps.map((step, i) => <StepRow key={step.key} step={step} number={i + 1} />)}</ul>
                                </div>
                            ) : (
                                <ul key={`steps-${index}`} className="grid gap-3 md:grid-flow-col md:auto-cols-fr">{block.steps.map((step, i) => <StepRow key={step.key} step={step} number={i + 1} />)}</ul>
                            ),
                        )}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
