import { useState } from "react";
import { SIGN_OFF_ERROR_CODE, type ResponseApproversUnitDTO, type ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { RmPlanningGroupSchema, type RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { RevokeDialog, SignDialog } from "@/components/signature/sign-off-dialogs";
import { StagePill } from "@/components/signature/stage-pill";
import { NOT_ALL_APPROVED_HINT, approverSignKeys, signatureActions } from "@/components/signature/unit-stage";
import { Button } from "@/components/ui/button";
import { useActionDiscontinueApproverRevokeSignOff, useActionDiscontinueApproverSignOff, useDiscontinueSignOff } from "@/features/forecast/discontinue/sign-off/use.sign-off";
import { useActionRmApproverRevokeSignOff, useActionRmApproverSignOff, useRmSignOff } from "@/features/forecast/rm/sign-off/use.sign-off";
import { useActionProdevApproverRevokeSignOff, useActionProdevApproverSignOff, useProdevSignOff } from "@/features/prodev/sign-off/use.sign-off";
import { usePermissions } from "@/features/auth/use.permissions";
import { apiErrorCode } from "@/lib/api";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { unitStatusText } from "../candidates-units";

type Period = { month: number; year: number };

/** What a unit dialog needs from the feature hooks of its unit kind. */
interface UnitAdapter {
    view: { data: ResponseSignOffDTO | undefined; isFetching: boolean; refetch: () => unknown };
    sign: (fingerprint: string) => Promise<unknown>;
    signPending: boolean;
    signError: unknown;
    resetSign: () => void;
    revoke: () => Promise<unknown>;
    revokePending: boolean;
}

interface DialogsProps {
    unit: ResponseApproversUnitDTO;
    period: Period;
    mode: "sign" | "revoke";
    onClose: () => void;
}

/** The sign or revoke dialog of one unit, on top of an adapter (the unit view gives the maker fingerprint, BR26). */
function UnitDialog({ unit, period, mode, onClose, adapter }: DialogsProps & { adapter: UnitAdapter }) {
    const unitLabel = `Rekomendasi ${unit.label} ${formatSignOffPeriod(period.month, period.year)}`;
    const stale = apiErrorCode(adapter.signError) === SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE;
    const onOpenChange = (open: boolean): void => {
        if (open) return;
        adapter.resetSign();
        onClose();
    };
    if (mode === "revoke") {
        return <RevokeDialog open onOpenChange={onOpenChange} unitLabel={unitLabel} signerName={null} onConfirm={adapter.revoke} isPending={adapter.revokePending} />;
    }
    return (
        <SignDialog
            open
            asApprover
            onOpenChange={onOpenChange}
            unitLabel={unitLabel}
            stale={stale}
            onReload={() => { adapter.resetSign(); void adapter.view.refetch(); }}
            unavailable={!adapter.view.data}
            onConfirm={() => (adapter.view.data ? adapter.sign(adapter.view.data.fingerprint) : Promise.reject(new Error("Data rekomendasi belum dimuat")))}
            isPending={adapter.signPending || adapter.view.isFetching}
        />
    );
}

function RmUnitDialog(props: DialogsProps & { group: RmPlanningGroupDTO }) {
    const params = { group: props.group, ...props.period };
    const view = useRmSignOff(params);
    const sign = useActionRmApproverSignOff();
    const revoke = useActionRmApproverRevokeSignOff();
    return <UnitDialog {...props} adapter={{ view, sign: (fingerprint) => sign.mutateAsync({ ...params, fingerprint }), signPending: sign.isPending, signError: sign.error, resetSign: sign.reset, revoke: () => revoke.mutateAsync(params), revokePending: revoke.isPending }} />;
}

function ProdevUnitDialog(props: DialogsProps) {
    const view = useProdevSignOff(props.unit.key, props.period);
    const sign = useActionProdevApproverSignOff(props.unit.key);
    const revoke = useActionProdevApproverRevokeSignOff(props.unit.key);
    return <UnitDialog {...props} adapter={{ view, sign: (fingerprint) => sign.mutateAsync({ ...props.period, fingerprint }), signPending: sign.isPending, signError: sign.error, resetSign: sign.reset, revoke: () => revoke.mutateAsync(props.period), revokePending: revoke.isPending }} />;
}

function DiscontinueUnitDialog(props: DialogsProps) {
    const view = useDiscontinueSignOff(props.period);
    const sign = useActionDiscontinueApproverSignOff();
    const revoke = useActionDiscontinueApproverRevokeSignOff();
    return <UnitDialog {...props} adapter={{ view, sign: (fingerprint) => sign.mutateAsync({ ...props.period, fingerprint }), signPending: sign.isPending, signError: sign.error, resetSign: sign.reset, revoke: () => revoke.mutateAsync(props.period), revokePending: revoke.isPending }} />;
}

/** Mounts only while a dialog is open, so the unit view is read on demand. */
function UnitDialogs(props: DialogsProps) {
    if (props.unit.kind === "PRODEV") return <ProdevUnitDialog {...props} />;
    if (props.unit.kind === "DISCONTINUE") return <DiscontinueUnitDialog {...props} />;
    const group = RmPlanningGroupSchema.safeParse(props.unit.key);
    return group.success ? <RmUnitDialog {...props} group={group.data} /> : null;
}

function UnitRow({ unit, period }: { unit: ResponseApproversUnitDTO; period: Period }) {
    const [dialog, setDialog] = useState<"sign" | "revoke" | null>(null);
    const { hasAny } = usePermissions();
    const canApprove = hasAny(approverSignKeys(unit));
    const { count, note } = unitStatusText(unit);
    // The server hints narrow the UX: no sign when it says no, no revoke when a PO exists (BR27).
    const raw = unit.stage === "DRAFT" ? null : signatureActions({ stage: unit.stage, allApproved: unit.all_approved, canSign: false, canApprove }).approver;
    const action = unit.stage === "DRAFT" ? null : raw === "sign" && !unit.can_sign ? null : raw === "revoke" && !unit.can_revoke ? null : raw;

    return (
        <li className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold text-foreground">{unit.label}</span>
            <StagePill stage={unit.stage} />
            <span className="text-xs text-muted-foreground">{count}</span>
            {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
            {action === "sign" ? <Button type="button" variant="outline" size="sm" onClick={() => setDialog("sign")}>Tandatangani (Diketahui)</Button> : null}
            {action === "sign-disabled" ? (
                <>
                    <Button type="button" variant="outline" size="sm" disabled>Tandatangani (Diketahui)</Button>
                    <span className="text-xs text-muted-foreground">{NOT_ALL_APPROVED_HINT}</span>
                </>
            ) : null}
            {action === "revoke" ? <Button type="button" variant="ghost" size="sm" onClick={() => setDialog("revoke")}>Batalkan tanda tangan</Button> : null}
            {dialog ? <UnitDialogs unit={unit} period={period} mode={dialog} onClose={() => setDialog(null)} /> : null}
        </li>
    );
}

/** The "Status unit" region above the candidates table: one row per unit of the month that has Work Orders (ui.md → Kandidat WO). */
export function CandidatesUnits({ units, period }: { units: ResponseApproversUnitDTO[]; period: Period }) {
    if (units.length === 0) return null;
    return (
        <section aria-label="Status unit" className="mb-4 flex flex-col gap-2 rounded-md border border-border bg-muted/50 p-3">
            <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Status unit</h3>
            <ul className="flex flex-col gap-2">
                {units.map((unit) => <UnitRow key={`${unit.kind}:${unit.key}`} unit={unit} period={period} />)}
            </ul>
        </section>
    );
}
