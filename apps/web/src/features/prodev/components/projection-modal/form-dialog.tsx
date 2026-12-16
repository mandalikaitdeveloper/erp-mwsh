import { useRef, useState } from "react";
import { useForm, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { Stepper } from "@/components/ui/stepper";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import {
    applyAbbreviation,
    BOM_STEP,
    FIRST_STEP,
    fgOptionRowsToMembers,
    isStepValid,
    LAST_STEP,
    mapServerPath,
    PROJECTION_STEPS,
    ProjectionFormSchema,
    stepOfPath,
    toProjectionRequest,
    toProjectionUpdateRequest,
    type ProjectionFormValues,
} from "@/features/prodev/projection-form.schema";
import { toastMessage } from "@/features/prodev/prodev.errors";
import { useBomCopy } from "@/features/prodev/use.bom-copy";
import { useProdevFgOptionRowsLoader } from "@/features/prodev/use.option";
import { useFormProdevProjection } from "@/features/prodev/use.projection";
import { ConfirmOnDemand, type ConfirmOnDemandHandle } from "./confirm-on-demand";
import { StepBom } from "./step-bom";
import { StepGroup } from "./step-group";
import { StepMembers } from "./step-members";
import { StepPeriod } from "./step-period";

interface ServerMessage {
    /** Step that shows the message; null shows it on every step. */
    step: number | null;
    message: string;
}

interface Props {
    onOpenChange: (open: boolean) => void;
    initialValues: ProjectionFormValues;
    /** The saved Projection when the modal edits one. */
    projection?: ResponseProdevProjectionDTO;
    initialStep: number;
}

/**
 * The step-2 rows depend on the group mode, the adopted group, and the reference group. A new abbreviation
 * only suggests the codes again (`applyAbbreviation`), so it keeps the rows and their BOM.
 */
const rowsKey = (values: ProjectionFormValues) =>
    [values.group_mode, values.group_mode === "ADOPT" ? values.adopt_group_id : "", values.reference_group_id].join("|");

export function ProjectionFormDialog({ onOpenChange, initialValues, projection, initialStep }: Props) {
    const setErrorToast = useSetAtom(errorAtom);
    const { create, update } = useFormProdevProjection();
    const loadRows = useProdevFgOptionRowsLoader();
    const form = useForm<ProjectionFormValues>({
        resolver: zodResolver(ProjectionFormSchema),
        defaultValues: initialValues,
        mode: "onChange",
    });
    const [step, setStep] = useState(initialStep);
    const [serverMessage, setServerMessage] = useState<ServerMessage | null>(null);
    const [referenceGroupName, setReferenceGroupName] = useState(projection?.reference_group_name ?? "");
    // An edit starts with the saved rows; a new Projection has none until step 1 is done.
    const [loadedKey, setLoadedKey] = useState(projection ? rowsKey(initialValues) : "");
    const [loadingRows, setLoadingRows] = useState(false);
    const closeConfirm = useRef<ConfirmOnDemandHandle>(null);
    const reloadConfirm = useRef<ConfirmOnDemandHandle>(null);

    const values = form.watch();
    const { isDirty } = form.formState;
    const isPending = create.isPending || update.isPending;
    const stepValid = isStepValid(values, step);

    const bomCopy = useBomCopy(form);

    const requestClose = () => (isDirty ?closeConfirm.current?.open() : onOpenChange(false));

    // Entering the BOM step copies the reference BOM for each member without lines (BR15, AC18).
    const goToStep = (next: number) => {
        if (next === BOM_STEP && step !== BOM_STEP) bomCopy.copyMissing();
        setStep(next);
    };

    const reloadRows = async () => {
        setLoadingRows(true);
        try {
            const rows = await loadRows({
                referenceGroupId: values.reference_group_id,
                abbreviation: values.abbreviation,
                adoptGroupId: values.group_mode === "ADOPT" ? values.adopt_group_id : undefined,
            });
            form.setValue("members", fgOptionRowsToMembers(rows), { shouldDirty: true });
            setLoadedKey(rowsKey(values));
            setStep(1);
        } catch (error) {
            setErrorToast({ message: toastMessage(error, "FG baru gagal dimuat") });
        } finally {
            setLoadingRows(false);
        }
    };

    const goNext = async () => {
        if (step === FIRST_STEP && rowsKey(values) !== loadedKey) {
            // `fg-options` suggests new FG codes from the abbreviation; an adoption edit may have none (FS09).
            if (values.abbreviation.trim() === "") {
                form.setError("abbreviation", { type: "required", message: "Singkatan kode wajib diisi untuk FG baru" });
                return;
            }
            // New rows replace the BOM of the old rows, so a BOM with lines asks first (BR15).
            if (values.members.some((member) => member.bom.length > 0)) reloadConfirm.current?.open();
            else await reloadRows();
            return;
        }
        if (step === FIRST_STEP) {
            const members = applyAbbreviation(values.members, values.abbreviation);
            if (members.some((member, index) => member !== values.members[index])) form.setValue("members", members, { shouldDirty: true });
        }
        goToStep(step + 1);
    };

    const handleSaveError = (error: unknown, data: ProjectionFormValues) => {
        const steps: number[] = [];
        const setError: UseFormSetError<ProjectionFormValues> = (name, fieldError, options) => {
            form.setError(name, fieldError, options);
            steps.push(stepOfPath(name));
        };
        const handled = handleApiFormError(error, setError, {
            mapPath: (path) => mapServerPath(data, path),
            onUnmappedIssue: (message) => setServerMessage({ step: null, message }),
        });
        if (handled) {
            if (steps.length > 0) goToStep(Math.min(...steps));
            return;
        }
        if (error instanceof ApiClientError && error.status === 409 && !projection && data.group_mode === "ADOPT") {
            // The adopted group is in use by another Projection (BR25). An edit keeps its own group, so its 409 is a stale version.
            setServerMessage({ step: FIRST_STEP, message: error.message });
            setStep(FIRST_STEP);
        } else if (error instanceof ApiClientError && error.status === 409) {
            setServerMessage({ step: null, message: error.message });
        } else if (error instanceof ApiClientError && error.status === 400) {
            // A rule on the members or the reference: the FG step holds them.
            setServerMessage({ step: 1, message: error.message });
            setStep(1);
        } else {
            setErrorToast({ message: toastMessage(error, "Gagal menyimpan Proyeksi") });
        }
    };

    const save = form.handleSubmit(
        async (data) => {
            setServerMessage(null);
            try {
                if (projection) {
                    await update.mutateAsync({ id: projection.id, body: toProjectionUpdateRequest(data, projection.version) });
                } else {
                    await create.mutateAsync(toProjectionRequest(data));
                }
                onOpenChange(false);
            } catch (error) {
                handleSaveError(error, data);
            }
        },
        () => {
            const result = ProjectionFormSchema.safeParse(form.getValues());
            if (!result.success) goToStep(Math.min(...result.error.issues.map((issue) => stepOfPath(issue.path))));
        },
    );

    // Enter in a field must not save before the last step.
    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        if (step === LAST_STEP) void save();
        else if (stepValid) void goNext();
    };

    const visibleMessage = serverMessage && (serverMessage.step === null || serverMessage.step === step) ? serverMessage : null;

    return (
        <Dialog open onOpenChange={(next) => !next && requestClose()}>
            <DialogContent
                className="max-h-[90vh] overflow-y-auto sm:max-w-4xl"
                // "Edit BOM" opens the modal on the BOM step: the opening is the user action that starts the copy.
                onOpenAutoFocus={() => initialStep === BOM_STEP && bomCopy.copyMissing()}
            >
                <DialogHeader>
                    <DialogTitle>Proyeksi New Launching</DialogTitle>
                    <DialogDescription className="sr-only">Atur grup, FG baru, BOM, dan periode Proyeksi.</DialogDescription>
                </DialogHeader>
                <Stepper steps={PROJECTION_STEPS} current={step} onStepSelect={goToStep} aria-label="Langkah Proyeksi" />
                {/* `noValidate`: only react-hook-form and Zod show errors (DS-N02). */}
                <Form methods={form} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
                        {visibleMessage && (
                            <Alert variant="destructive">
                                <AlertDescription>{visibleMessage.message}</AlertDescription>
                            </Alert>
                        )}
                        {step === 0 && (
                            <StepGroup
                                referenceGroupName={referenceGroupName}
                                onReferenceGroupName={setReferenceGroupName}
                                editing={projection !== undefined}
                            />
                        )}
                        {step === 1 && <StepMembers />}
                        {step === BOM_STEP && (
                            <StepBom copying={bomCopy.copying} copyErrors={bomCopy.copyErrors} onCopy={(index) => void bomCopy.copyReference(index)} />
                        )}
                        {step === LAST_STEP && <StepPeriod referenceGroupName={referenceGroupName} />}
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={requestClose}>
                                Batal
                            </Button>
                            {step > FIRST_STEP && (
                                <Button type="button" variant="outline" onClick={() => goToStep(step - 1)}>
                                    Kembali
                                </Button>
                            )}
                            {/* Distinct keys: one reused <button> would turn into type=submit before the browser runs the click default action (QA Q2). */}
                            {step < LAST_STEP ? (
                                <Button key="next" type="button" disabled={!stepValid || loadingRows} onClick={() => void goNext()}>
                                    {loadingRows ? "Memuat..." : "Lanjut"}
                                </Button>
                            ) : (
                                <Button key="save" type="submit" disabled={!stepValid || isPending}>
                                    {isPending ? "Menyimpan..." : "Simpan"}
                                </Button>
                            )}
                        </DialogFooter>
                </Form>
                <ConfirmOnDemand
                    handleRef={closeConfirm}
                    title="Tutup tanpa menyimpan?"
                    description="Perubahan belum disimpan."
                    confirmLabel="Tutup"
                    variant="destructive"
                    onConfirm={() => onOpenChange(false)}
                />
                <ConfirmOnDemand
                    handleRef={reloadConfirm}
                    title="Muat ulang baris FG?"
                    description="Grup atau referensi berubah. Baris FG dan BOM yang ada akan diganti."
                    confirmLabel="Muat ulang"
                    variant="destructive"
                    onConfirm={reloadRows}
                />
            </DialogContent>
        </Dialog>
    );
}
