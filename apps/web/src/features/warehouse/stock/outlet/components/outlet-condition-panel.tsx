import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useFormState, type Path } from "react-hook-form";
import { useSetAtom } from "jotai";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import type { RequestItemStockOutletConditionDTO, ResponseItemStockOutletConditionDTO, ResponseItemStockOutletItemDTO } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import { adjustOutcomeDescription } from "@/features/warehouse/stock/stock/components/stock-adjust-form";
import { isItemStockDateDisabled } from "@/features/warehouse/stock/item-stock-date";
import { OutletConditionFormSchema, toOutletConditionCommand, type OutletConditionFormValues } from "../outlet-form.schema";
import { OUTLET_MOVE_TEXT, outletInsufficientMessage, outletIntegrationManagedMessage } from "../outlet-messages";
import type { useActionOutletCondition } from "../use.outlet";
import { OutletPanelFact, OutletPanelShell, useOutletRejection } from "./outlet-panel-shell";

type Outcome = Pick<ReturnType<typeof useActionOutletCondition>, "status" | "isSaving" | "resending" | "attempt" | "canResend" | "submit" | "resend" | "acknowledge" | "firstSendFailure" | "postReplayRejection" | "error">;
type Payload = Omit<RequestItemStockOutletConditionDTO, "idempotency_key">;

const FAILED_SAVE_MESSAGE = "Perubahan kondisi belum tersimpan. Periksa isian lalu coba lagi.";
const RATE_LIMIT_MESSAGE = "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.";
const RENDERED_FIELDS: readonly string[] = ["occurred_on", "qty", "reason", "notes"];

/** The business date of today in Jakarta: the default of "Tanggal Kejadian" (BR15). */
const jakartaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function mapPath(path: string | Array<string | number>): Path<OutletConditionFormValues> | null {
    const name = Array.isArray(path) ? path.join(".") : path;
    if (name === "") return null;
    return (RENDERED_FIELDS.includes(name) ? name : "root") as Path<OutletConditionFormValues>;
}

const sameRow = (payload: Payload, row: ResponseItemStockOutletItemDTO) => payload.item_id === row.item.id && payload.outlet_slug === row.outlet.slug;

interface OutletConditionPanelProps {
    row: ResponseItemStockOutletItemDTO;
    /** The outcome of the screen: its slot outlives the panel, so a lost answer stays known after a close (FS12). */
    outcome: Outcome;
    onClose: () => void;
    onSaved: (response: ResponseItemStockOutletConditionDTO) => void;
}

/**
 * The side panel "Ubah Kondisi Outlet" (ui.md S7f): the move is fixed to Good → Return and shown as text (BR80). The item and
 * the outlet are read-only, "Jumlah" shows the Saldo of GOOD, and the panel has no "Lampiran" (ARC, 2026-12-05).
 */
export function OutletConditionPanel({ row, outcome, onClose, onSaved }: OutletConditionPanelProps) {
    const today = jakartaToday();
    const { has } = usePermissions();
    const setErrorToast = useSetAtom(errorAtom);
    const attempt = outcome.attempt;
    const other = attempt !== null && !sameRow(attempt.payload, row);
    const restored = attempt !== null && !other ? attempt.payload : null;
    const form = useForm<OutletConditionFormValues>({
        resolver: zodResolver(OutletConditionFormSchema),
        defaultValues: {
            item_id: row.item.id,
            outlet_slug: row.outlet.slug,
            occurred_on: restored?.occurred_on ?? today,
            qty: restored ? String(restored.qty) : "",
            reason: restored?.reason ?? "",
            notes: restored?.notes ?? "",
        },
    });
    const { errors } = useFormState({ control: form.control });
    const [message, setMessage] = useState<string | null>(null);
    const uncertain = !other && (outcome.status === "uncertain" || outcome.resending);
    const locked = other || uncertain || outcome.isSaving;

    useOutletRejection(outcome, !other, (error) => {
        const code = apiErrorCode(error);
        if (error instanceof ApiClientError && error.status === 429) setErrorToast({ message: RATE_LIMIT_MESSAGE });
        else if (outletIntegrationManagedMessage(error)) setMessage(outletIntegrationManagedMessage(error));
        else if (error instanceof ApiClientError && code === "STOCK_INSUFFICIENT") form.setError("qty", { type: "server", message: outletInsufficientMessage(error, row.good_qty) });
        else if (error instanceof ApiClientError && code === "STOCK_DATE_INVALID") form.setError("occurred_on", { type: "server", message: error.message });
        else if (!handleApiFormError(error, form.setError, { mapPath, onUnmappedIssue: setMessage })) {
            setMessage(error instanceof ApiClientError && error.message ? error.message : FAILED_SAVE_MESSAGE);
        }
    });

    const failureMessage = outcome.status === "failure" && outcome.error !== null && !(outcome.error instanceof ApiClientError) ? FAILED_SAVE_MESSAGE : null;
    // The document page of the lost answer is unknown: the Kartu Stok shows what the server holds.
    const checkData = () => { window.open(`/outlet/stock/${encodeURIComponent(row.item.id)}?outlet=${encodeURIComponent(row.outlet.slug)}`, "_blank", "noopener,noreferrer"); };

    return (
        <OutletPanelShell
            title="Ubah Kondisi Outlet"
            form={form}
            uncertain={uncertain}
            saving={outcome.isSaving}
            canSave={has(PERMISSIONS.outlet.itemStockReturn)}
            canResend={outcome.canResend}
            blockedNotice={other ? "Ubah Kondisi item lain belum dipastikan. Buka Ubah Kondisi item itu untuk memastikan lebih dulu." : undefined}
            message={message ?? failureMessage}
            uncertainDescription={adjustOutcomeDescription(null, outcome.error instanceof ApiClientError && outcome.error.status === 429 ? null : outcome.error)}
            onCheckData={checkData}
            onClose={onClose}
            onSave={async (values, allowLeave) => {
                setMessage(null);
                form.clearErrors("root");
                try {
                    const sent = await outcome.submit(toOutletConditionCommand(values));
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
            <OutletPanelFact label="Perpindahan">{OUTLET_MOVE_TEXT}</OutletPanelFact>
            <DatePickerForm name="occurred_on" control={form.control} label="Tanggal Kejadian" required disabled={locked}
                description="Tanggal pada dokumen. Stok berubah saat Simpan." error={errors.occurred_on}
                isDateDisabled={(date) => isItemStockDateDisabled(date, today)} />
            <div className="grid gap-1.5">
                <InputForm name="qty" label="Jumlah" required inputMode="numeric" autoFocus disabled={locked} />
                <p className="text-sm text-muted-foreground tabular-nums">Saldo Good: {formatQuantity(row.good_qty, 0)}</p>
            </div>
            <InputForm name="reason" label="Alasan" required maxLength={500} disabled={locked} />
            <TextareaForm name="notes" label="Catatan" maxLength={2000} disabled={locked} error={errors.notes} />
        </OutletPanelShell>
    );
}
