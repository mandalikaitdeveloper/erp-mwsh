import { UNIT_LOCK_HINT } from "./unit-stage";

/** The hint beside disabled WO actions of a submitted or released unit (ui.md → Signature panel; the server 409 is the authority). */
export function UnitLockHint({ locked }: { locked: boolean }) {
    if (!locked) return null;
    return <p role="status" className="text-xs text-muted-foreground">{UNIT_LOCK_HINT}</p>;
}
