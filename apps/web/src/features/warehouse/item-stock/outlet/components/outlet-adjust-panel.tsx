import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Path } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { PERMISSIONS } from "@/shared/permissions";
import type { RequestItemStockOutletAdjustDTO, ResponseItemStockOutletAdjustDTO, ResponseItemStockOutletItemDTO } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { adjustOutcomeDescription } from "../../stock/components/stock-adjust-form";
import { OutletAdjustFormSchema, toOutletAdjustCommand, type OutletAdjustFormValues } from "../outlet-form.schema";
import { outletInsufficientMessage } from "../outlet-messages";
import type { useFormOutletAdjust } from "../use.outlet";
import { OutletPanelFact, OutletPanelShell, useOutletRejection } from "./outlet-panel-shell";

type Outcome = Pick<ReturnType<typeof useFormOutletAdjust>, "status" | "isSaving" | "resending" | "attempt" | "canResend" | "submit" | "resend" | "acknowledge" | "firstSendFailure" | "postReplayRejection" | "error">;
type Payload = Omit<RequestItemStockOutletAdjustDTO, "idempotency_key">;

const FAILED_SAVE_MESSAGE = "Adjust belum tersimpan. Periksa isian lalu coba lagi.";
const RENDERED_FIELDS: readonly string[] = ["qty", "reason", "notes"];

/** The form field of a server issue. A field the panel does not show goes to the form root (FF06). */
function mapPath(path: string | Array<string | number>): Path<OutletAdjustFormValues> | null {
    const name = Array.isArray(path) ? path.join(".") : path;
    if (name === "") return null;
    return (RENDERED_FIELDS.includes(name) ? name : "root") as Path<OutletAdjustFormValues>;
}

const sameRow = (payload: Payload, row: ResponseItemStockOutletItemDTO) => payload.item_id === row.item.id && payload.outlet_slug === row.outlet.slug;

interface OutletAdjustPanelProps {
    row: ResponseItemStockOutletItemDTO;
    /** The outcome of the screen: its slot outlives the panel, so a lost answer stays known after a close (FS12). */
    outcome: Outcome;
    onClose: () => void;
    onSaved: (response: ResponseItemStockOutletAdjustDTO) => void;
}

/**
 * The side panel "Adjust Stok Outlet" (ui.md S7f): the item and the outlet are read-only, "Jumlah" is signed (above 0 adds
 * GOOD, below 0 removes GOOD), and the Saldo of GOOD shows under it (BR81, BR82). One body per save: a changed payload gets a new key (FS10).
 */
export function OutletAdjustPanel({ row, outcome, onClose, onSaved }: OutletAdjustPanelProps) {
    const { has } = usePermissions();
    const attempt = outcome.attempt;
    // The attempt of another row holds the slot: this panel only explains it until that attempt is confirmed (FS12).
    const other = attempt !== null && !sameRow(attempt.payload, row);
    const restored = attempt !== null && !other ? attempt.payload : null;
    const form = useForm<OutletAdjustFormValues>({
        resolver: zodResolver(OutletAdjustFormSchema),
        defaultValues: {
            item_id: row.item.id,
            outlet_slug: row.outlet.slug,
            qty: restored ? String(restored.qty) : "",
            reason: restored?.reason ?? "",
            notes: restored?.notes ?? "",
        },
    });
    const [message, setMessage] = useState<string | null>(null);
    const uncertain = !other && (outcome.status === "uncertain" || outcome.resending);
    const locked = other || uncertain || outcome.isSaving;

    useOutletRejection(outcome, !other, (error) => {
        if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_INSUFFICIENT") {
            form.setError("qty", { type: "server", message: outletInsufficientMessage(error, row.good_qty) });
            return;
        }
        const handled = handleApiFormError(error, form.setError, { mapPath, onUnmappedIssue: setMessage });
        if (!handled) setMessage(error instanceof ApiClientError && error.message ? error.message : FAILED_SAVE_MESSAGE);
    });

    const failureMessage = outcome.status === "failure" && outcome.error !== null && !(outcome.error instanceof ApiClientError) ? FAILED_SAVE_MESSAGE : null;
    // The Kartu Stok shows what the server holds: the user checks it before a resend (the outcome layer has no read to check here).
    const checkData = () => { window.open(`/outlet/item-stock/${encodeURIComponent(row.item.id)}?outlet=${encodeURIComponent(row.outlet.slug)}`, "_blank", "noopener,noreferrer"); };

    return (
        <OutletPanelShell
            title="Adjust Stok Outlet"
            form={form}
            uncertain={uncertain}
            saving={outcome.isSaving}
            canSave={has(PERMISSIONS.outlet.itemStockWrite)}
            canResend={outcome.canResend}
            blockedNotice={other ? "Adjust item lain belum dipastikan. Buka Adjust item itu untuk memastikan lebih dulu." : undefined}
            message={message ?? failureMessage}
            uncertainDescription={adjustOutcomeDescription(null, outcome.error)}
            onCheckData={checkData}
            onClose={onClose}
            onSave={async (values, allowLeave) => {
                setMessage(null);
                form.clearErrors("root");
                try {
                    const sent = await outcome.submit(toOutletAdjustCommand(values));
                    if (sent.sent) { allowLeave(); onSaved(sent.response); }
                } catch {
                    // The slot holds the answer: a refusal is shown above, an uncertain answer by the notice.
                }
            }}
            onResend={async (allowLeave) => {
                setMessage(null);
                try {
                    const sent = await outcome.resend();
                    if (sent.sent) { allowLeave(); onSaved(sent.response); }
                } catch {
                    // The slot holds the answer.
                }
            }}
        >
            <OutletPanelFact label="Item">{row.item.sku} — {row.item.name}</OutletPanelFact>
            <OutletPanelFact label="Outlet">{row.outlet.code} {row.outlet.name}</OutletPanelFact>
            <div className="grid gap-1.5">
                <InputForm name="qty" label="Jumlah" required inputMode="numeric" autoFocus disabled={locked} />
                <p className="text-sm text-muted-foreground tabular-nums">Saldo: {formatQuantity(row.good_qty, 0)}</p>
            </div>
            <InputForm name="reason" label="Alasan" required maxLength={500} disabled={locked} />
            <TextareaForm name="notes" label="Catatan" maxLength={2000} disabled={locked} />
        </OutletPanelShell>
    );
}
