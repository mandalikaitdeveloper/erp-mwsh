import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { ApiClientError } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { isConflictDetailsBody } from "@/lib/utils/conflict-details";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { RequestUnitSchema, type RequestUnitDTO } from "@erp/shared/master/unit/unit.schema";
import { useFormInventoryUnit, useInventoryUnit } from "../use.unit";
import {
    DISCARD_DESCRIPTION,
    DISCARD_TITLE,
    FAILED_SAVE_MESSAGE,
    UNCERTAIN_CLOSE_DESCRIPTION,
    UNCERTAIN_CLOSE_TITLE,
    UNCERTAIN_MESSAGE,
    UNCERTAIN_TITLE,
    UNIT_NAME_TAKEN_UNCERTAIN_MESSAGE,
} from "../unit-messages";

interface Props {
    id: number | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** "Periksa Data": the list searches the sent name, so the user sees whether the unit exists (BR9). */
    onCheckData: (name: string) => void;
    /** Whether the list refresh after a confirmed save ended fresh. The list shows the saved-but-stale notice (AC12). */
    onRefreshResult?: (fresh: boolean) => void;
}

/**
 * Create and rename a unit in a side panel (DS-F04). A lost answer shows the uncertain outcome (DS-M07).
 * The attempt slot stays here, so it outlives the panel (FS12). The form and its guard mount with the open panel,
 * so the router blocker ends when the panel closes.
 */
export function UnitFormDialog({ id, open, onOpenChange, onCheckData, onRefreshResult }: Props) {
    const outcome = useFormInventoryUnit({ onRefreshResult });
    if (!open) return null;
    return <UnitFormPanel key={id ?? "create"} id={id} onOpenChange={onOpenChange} onCheckData={onCheckData} outcome={outcome} />;
}

interface PanelProps {
    id: number | null;
    onOpenChange: (open: boolean) => void;
    onCheckData: (name: string) => void;
    outcome: ReturnType<typeof useFormInventoryUnit>;
}

function UnitFormPanel({ id, onOpenChange, onCheckData, outcome }: PanelProps) {
    const isEdit = id !== null;
    const { unit } = useInventoryUnit(undefined, id ?? undefined);
    const setError = useSetAtom(errorAtom);
    const [askUncertainClose, setAskUncertainClose] = useState(false);

    const { attempt, isSaving } = outcome;
    // A pending attempt seeds the field only when the panel mounts with it (a reopen after a close from outside, FS12,
    // DS-M07). Later changes of the attempt must not reset the field: a rejected first send keeps the typed value and
    // its field message (QA Q4).
    const [seedName] = useState(() => attempt?.payload.body.name);

    const form = useForm<RequestUnitDTO>({
        resolver: zodResolver(RequestUnitSchema),
        defaultValues: { name: seedName ?? "" },
    });

    useEffect(() => {
        // While the edited unit loads, show an empty field, not the previous unit (allowed effect, FT05).
        form.reset({ name: seedName ?? (isEdit && unit ? unit.name : "") });
    }, [seedName, isEdit, unit, form]);

    // A first send that runs is not uncertain yet. A resend that runs still is.
    const uncertain = attempt !== null && attempt.replay;
    const locked = attempt !== null;

    const closePanel = () => {
        outcome.discard();
        onOpenChange(false);
    };
    const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose: closePanel });
    // A close while the outcome is uncertain asks first (DS-M07). A close during a send is ignored.
    const requestClose = () => {
        if (isSaving) return;
        if (uncertain) {
            setAskUncertainClose(true);
            return;
        }
        guard.requestClose();
    };

    const finish = () => {
        guard.allowLeave();
        onOpenChange(false);
    };

    const showFailure = (error: unknown) => {
        // A lost answer shows the uncertain notice; nothing else shows here (DS-M07).
        if (classifyMutationOutcome(error) === "uncertain") return;
        if (handleApiFormError(error, form.setError)) return;
        if (error instanceof ApiClientError && error.status === 409 && isConflictDetailsBody(error.body)) {
            const names = (error.body.details ?? []).filter((issue) => (Array.isArray(issue.path) ? issue.path.join(".") : issue.path) === "name");
            const [first] = names;
            if (first) {
                form.setError("name", { type: "server", message: first.message });
                return;
            }
        }
        setError({ message: error instanceof ApiClientError && error.message ? error.message : FAILED_SAVE_MESSAGE });
    };

    const onSubmit = async (body: RequestUnitDTO) => {
        try {
            const result = isEdit ? await outcome.update(id, body) : await outcome.create(body);
            if (result.sent) finish();
        } catch (error) {
            showFailure(error);
        }
    };

    const onResend = async () => {
        try {
            const result = await outcome.resend();
            if (result.sent) finish();
        } catch {
            // The outcome state shows the result: the notice stays, or "Kirim Ulang" goes away after a refusal.
        }
    };

    const onCheck = () => {
        const sent = attempt?.payload.body.name;
        if (sent === undefined) return;
        // The list search is a navigation. The panel closes, so its guard must let that navigation pass.
        guard.allowLeave();
        onCheckData(sent);
        closePanel();
    };

    const detailLoading = isEdit && unit === undefined;

    return (
        <>
            <Sheet open onOpenChange={(next) => { if (!next) requestClose(); }}>
                <SheetContent className="sm:max-w-md">
                    <SheetHeader>
                        <SheetTitle>{isEdit ? "Ubah Unit" : "Tambah Unit"}</SheetTitle>
                        <SheetDescription>Master satuan UOM (shared FG + RM).</SheetDescription>
                    </SheetHeader>
                    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-1 flex-col gap-4 px-4">
                        {uncertain && (
                            <MutationOutcomeNotice
                                title={UNCERTAIN_TITLE}
                                description={outcome.nameTaken ? UNIT_NAME_TAKEN_UNCERTAIN_MESSAGE : UNCERTAIN_MESSAGE}
                                actionLabel="Periksa Data"
                                onAction={onCheck}
                                disabled={isSaving}
                            />
                        )}
                        <InputForm name="name" label="Nama Unit" placeholder="Kilogram" required readOnly={locked} />
                        <SheetFooter className="mt-auto px-0">
                            <Button type="button" variant="outline" onClick={requestClose} disabled={isSaving}>
                                Batal
                            </Button>
                            {uncertain ? (
                                <Button type="button" variant="success" onClick={() => void onResend()} disabled={isSaving || !outcome.canResend}>
                                    {isSaving ? "Menyimpan..." : "Kirim Ulang"}
                                </Button>
                            ) : (
                                <Button type="submit" variant="success" disabled={isSaving || detailLoading}>
                                    {detailLoading ? "Memuat..." : isSaving ? "Menyimpan..." : "Simpan"}
                                </Button>
                            )}
                        </SheetFooter>
                    </Form>
                </SheetContent>
            </Sheet>
            <ConfirmDialog
                open={askUncertainClose}
                onOpenChange={setAskUncertainClose}
                title={UNCERTAIN_CLOSE_TITLE}
                description={UNCERTAIN_CLOSE_DESCRIPTION}
                confirmLabel="Tutup"
                cancelLabel="Batal"
                onConfirm={closePanel}
            />
            <ConfirmDialog
                {...guard.discard}
                title={DISCARD_TITLE}
                description={DISCARD_DESCRIPTION}
                confirmLabel="Buang"
                cancelLabel="Batal"
                variant="destructive"
            />
            <ConfirmDialog
                {...guard.leave}
                title={DISCARD_TITLE}
                description={DISCARD_DESCRIPTION}
                confirmLabel="Buang"
                cancelLabel="Batal"
                variant="destructive"
            />
        </>
    );
}
