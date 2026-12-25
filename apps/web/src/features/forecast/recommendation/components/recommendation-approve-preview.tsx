import type { ResponseRecommendationApprovePreviewDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { formatQuantity } from "@/lib/utils";
import { itemRowLine, ownersText } from "./blocker-text";
import { RESULT_CAUSE_TEXT } from "./recommendation-result-text";

/** A selected unit that is not ready: it is named with its cause and never sent (BR8). */
export interface ApproveNotReadyRow {
    label: string;
    cause: string;
    /** The month of the unit, so a month filter drops it with the other units of that month. */
    month?: { month: number; year: number };
}

interface Props {
    preview: ResponseRecommendationApprovePreviewDTO;
    notReady: readonly ApproveNotReadyRow[];
    /** The batch holds only `EMPTY` entries: it confirms empty units and makes no Draft PO (R2-R1-F6). */
    emptyOnly?: boolean;
}

type MoqNote = ResponseRecommendationApprovePreviewDTO["min_buy_notes"][number];

/**
 * The key of a MOQ line comes from its data, so a new order of the notes keeps each DOM node (FT08, R2-R2-F7). Only lines with
 * identical data (one item on two WOs, BR11) take a number of occurrence, which is stable for them.
 */
function moqKeys(notes: readonly MoqNote[]): Array<{ key: string; note: MoqNote }> {
    const seen = new Map<string, number>();
    return notes.map((note) => {
        const base = `${note.item_id}:${note.quantity}:${note.min_buy}`;
        const occurrence = (seen.get(base) ?? 0) + 1;
        seen.set(base, occurrence);
        return { key: occurrence === 1 ? base : `${base}#${occurrence}`, note };
    });
}

/**
 * The preview of the Setujui dialog (ui.md → Setujui dialog, rows Summary and MOQ info list): the totals, the units that
 * are not sent and why, the units that the server will skip with their cause, owner, and action, and the lines under
 * the minimum buy (information only, BR10).
 */
export function RecommendationApprovePreview({ preview, notReady, emptyOnly = false }: Props) {
    return (
        <div className="flex flex-col gap-3 text-sm">
            <p className="font-medium text-foreground">
                {emptyOnly
                    ? `Tidak ada Draft PO. ${preview.unit_count} unit kosong dikonfirmasi.`
                    : `${preview.unit_count} unit, ${preview.work_order_count} WO. Draft PO dibuat otomatis.`}
            </p>
            {notReady.length > 0 && (
                <div className="flex flex-col gap-1">
                    <p className="text-muted-foreground">{notReady.length} unit tidak dikirim:</p>
                    <ul aria-label="Unit yang tidak dikirim" className="flex flex-col gap-0.5">
                        {notReady.map((row) => <li key={`${row.label}-${row.cause}`}>{row.label}: {row.cause}</li>)}
                    </ul>
                </div>
            )}
            {preview.skipped.length > 0 && (
                <div className="flex flex-col gap-1">
                    <p className="text-muted-foreground">{preview.skipped.length} unit akan dilewati:</p>
                    <ul aria-label="Unit yang dilewati" className="flex flex-col gap-2">
                        {preview.skipped.map((skipped) => {
                            const cause = RESULT_CAUSE_TEXT[skipped.cause];
                            return (
                                <li key={`${skipped.unit.kind}-${skipped.unit.key}-${skipped.unit.year}-${skipped.unit.month}`} className="flex flex-col gap-0.5 rounded-md border border-border p-2">
                                    <span className="font-medium text-foreground">{skipped.label}</span>
                                    <span>{cause.text}</span>
                                    {(skipped.rows ?? []).map((row) => <span key={row.item_id} className="text-muted-foreground">{itemRowLine(row)}</span>)}
                                    <span className="text-muted-foreground">Pemilik: {ownersText(cause.owners)}. Aksi: {cause.action}.</span>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
            {preview.min_buy_notes.length > 0 && (
                <div className="flex flex-col gap-1">
                    <p className="text-muted-foreground">Info qty di bawah minimum beli: {preview.min_buy_notes.length} item</p>
                    <ul aria-label="Info qty di bawah minimum beli" className="flex flex-col gap-0.5">
                        {/* One item can sit on two WOs (BR11): each line has its own key and its own quantity (R2-R1-F13). */}
                        {moqKeys(preview.min_buy_notes).map(({ key, note }) => (
                            <li key={key}>{note.name} ({note.sku}): qty {formatQuantity(note.quantity)}, minimum beli {formatQuantity(note.min_buy)}</li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
