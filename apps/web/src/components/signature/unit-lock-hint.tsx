import { unitLockHint, type UnitStage } from "./unit-stage";

/**
 * The hint beside disabled WO actions of a locked unit (ui.md:31; the server 409 is the authority). The text follows the
 * stage: a legacy unit keeps the old hint, WAITING_APPROVAL waits for Manager SC, APPROVED asks for "Mulai Revisi".
 */
export function UnitLockHint({ locked, stage }: { locked: boolean; stage?: UnitStage }) {
    if (!locked) return null;
    return <p role="status" className="text-xs text-muted-foreground">{unitLockHint(stage) ?? unitLockHint("DIAJUKAN")}</p>;
}
