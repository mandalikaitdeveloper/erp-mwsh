import { Link } from "@tanstack/react-router";
import type { ResponseRecommendationActionResultDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationApproveResultDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { APPROVAL_STAGE_LABELS } from "@/components/signature/unit-stage";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissions } from "@/features/auth/use.permissions";
import { itemRowLine, ownersText } from "./blocker-text";
import { PO_READ_KEY } from "./po-read-key";
import { RESULT_CAUSE_TEXT, RESULT_LABELS, resultCounts, type RecommendationResultInput } from "./recommendation-result-text";

type ResultRow = ResponseRecommendationActionResultDTO | ResponseRecommendationApproveResultDTO;

/** The Draft POs of an approved unit: a link with the read key of the PO category, the supplier name alone without it (ui.md:220). */
function DraftPoLinks({ row }: { row: ResponseRecommendationApproveResultDTO }) {
    const { has } = usePermissions();
    if (row.draft_pos.length === 0) return <span className="text-muted-foreground">–</span>;
    return (
        <ul className="flex flex-col gap-0.5">
            {row.draft_pos.map((po) => (
                <li key={po.po_slug}>
                    {has(PO_READ_KEY[po.po_category])
                        ? <Link to="/purchase/po/$slug" params={{ slug: po.po_slug }} className="font-semibold text-primary hover:underline">{po.supplier_name}</Link>
                        : <span>{po.supplier_name}</span>}
                </li>
            ))}
        </ul>
    );
}

/** The cause of a skipped unit with its owner and action from the blocking table (ui.md → Blocking indicators). */
function CauseCell({ row }: { row: ResultRow }) {
    if (!row.cause) return <span className="text-muted-foreground">–</span>;
    const cause = RESULT_CAUSE_TEXT[row.cause];
    const stage = row.cause === "WRONG_STAGE" && row.current_stage ? `: ${APPROVAL_STAGE_LABELS[row.current_stage]}` : "";
    return (
        <div className="flex flex-col gap-0.5">
            <span className="font-medium text-foreground">{cause.text}{stage}</span>
            {(row.rows ?? []).map((item) => <span key={item.item_id} className="text-muted-foreground">{itemRowLine(item)}</span>)}
            <span className="text-muted-foreground">Pemilik: {ownersText(cause.owners)}. Aksi: {cause.action}.</span>
        </div>
    );
}

/**
 * The body of the "Hasil" dialog that the dialogs of Setujui, Tolak, and Konfirmasi Kosong and the Sheet share
 * (ui.md → Hasil dialog): the counts of the action, one row for each unit with its result and cause, and the Draft PO
 * links. After a replay the counts are those of the first run.
 */
export function RecommendationResult(input: RecommendationResultInput) {
    const { response } = input;
    const withDraftPos = input.action === "approve";
    return (
        <div className="flex flex-col gap-3 text-sm">
            {response.replayed && (
                <p role="status" className="rounded border border-info/25 bg-info/10 px-3 py-2 text-xs font-medium text-info">
                    Permintaan ini sudah tersimpan sebelumnya. Hasil di bawah adalah hasil pertama.
                </p>
            )}
            <dl className="flex flex-wrap gap-x-6 gap-y-2">
                {resultCounts(input).map(({ label, value }) => (
                    <div key={label} className="flex flex-col">
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="text-base font-semibold tabular-nums text-foreground">{value}</dd>
                    </div>
                ))}
            </dl>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Unit</TableHead>
                        <TableHead>Hasil</TableHead>
                        <TableHead>Penyebab</TableHead>
                        {withDraftPos && <TableHead>Draft PO</TableHead>}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {response.results.map((row: ResultRow) => (
                        <TableRow key={`${row.unit.kind}-${row.unit.key}-${row.unit.year}-${row.unit.month}`}>
                            <TableCell className="font-medium">{row.label}</TableCell>
                            <TableCell>{RESULT_LABELS[row.result]}</TableCell>
                            <TableCell><CauseCell row={row} /></TableCell>
                            {withDraftPos && <TableCell>{"draft_pos" in row ? <DraftPoLinks row={row} /> : null}</TableCell>}
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

/** The title and the body of DS-M07: a lost answer is an uncertain save, never a failure, and a resend never saves twice. */
export const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
const UNCERTAIN_TEXT = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";

/**
 * The uncertain state of a signed action (DS-M07, FS12): the answer was lost, so the dialog stays open and "Kirim Ulang"
 * sends the same body with the same key. The button is in the footer of the dialog, which owns the resend.
 */
export function RecommendationUncertain({ description = UNCERTAIN_TEXT }: { description?: string }) {
    return <MutationOutcomeNotice title={UNCERTAIN_TITLE} description={description} />;
}
