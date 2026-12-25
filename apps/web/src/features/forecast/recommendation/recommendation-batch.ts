import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { RECOMMENDATION_MAX_UNITS, type RecommendationUnitRefDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";

// The batch of the Setujui dialog (README BR8, R24, R32, G1, S22; ui.md → Setujui dialog). Both scopes build it with
// this one rule: the empty units of the box first, then the ready units in table order. A batch holds at most 200
// entries (`SIGNED` and `EMPTY` together) and at most 2000 WOs. The WO count is `work_order_count`: all WO rows of the
// unit, also WOs of quantity 0 (the server checks the same count under the unit locks, R31).

/** The bound that the server checks for a request of several units (api.md, 422 `RECOMMENDATION_BATCH_TOO_LARGE`). */
export const RECOMMENDATION_BATCH_MAX_WORK_ORDERS = 2000;

export const SIGNED_ACTION_UNIT_LIMIT_REASON = `Pilih paling banyak ${RECOMMENDATION_MAX_UNITS} unit`;
export const SIGNED_ACTION_WORK_ORDER_LIMIT_REASON = "Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih.";

/**
 * The bound of Tolak and Konfirmasi Kosong (S15, S22, BR8, T31): at most 200 units, and several units together hold at most
 * 2000 WOs. One unit above 2000 WOs goes alone. A unit without a known count adds none. Returns the reason, or null when
 * the request fits, so the screen holds the action before it sends one that the server would refuse.
 */
export function signedActionLimitReason(units: ReadonlyArray<{ work_order_count?: number }>): string | null {
    if (units.length > RECOMMENDATION_MAX_UNITS) return SIGNED_ACTION_UNIT_LIMIT_REASON;
    const workOrders = units.reduce((sum, unit) => sum + (unit.work_order_count ?? 0), 0);
    return units.length > 1 && workOrders > RECOMMENDATION_BATCH_MAX_WORK_ORDERS ? SIGNED_ACTION_WORK_ORDER_LIMIT_REASON : null;
}

export interface BatchReadyUnit {
    unit: RecommendationUnitRefDTO;
    fingerprint: string;
    maker_sign_off_id: string;
    work_order_count: number;
}

export interface BatchEmptyUnit {
    unit: RecommendationUnitRefDTO;
    fingerprint: string;
    lifecycle_id: string | null;
    work_order_count: number;
}

/** The units that the batch leaves for the next action, by kind. */
export interface ApproveBatchWaiting {
    ready: number;
    empty: number;
}

export interface ApproveBatch {
    entries: RecommendationApproveEntryDTO[];
    waiting: ApproveBatchWaiting;
}

type Candidate =
    | { kind: "empty"; workOrders: number; entry: RecommendationApproveEntryDTO }
    | { kind: "ready"; workOrders: number; entry: RecommendationApproveEntryDTO };

// The body unit is strict: copy the four fields, so an extra field of a row never reaches the wire.
const bodyUnit = ({ kind, key, month, year }: RecommendationUnitRefDTO) => ({ kind, key, month, year });

/**
 * Walks the empty units, then the ready units, and adds a unit while the batch stays within both bounds. A unit above
 * 2000 WOs goes alone when it is the first of the walk; later it waits, and the walk goes on. Any other unit that does not
 * fit also waits, and the walk goes on, so a later smaller unit can still fill the batch.
 */
export function buildApproveBatch({ empty, ready }: { empty: readonly BatchEmptyUnit[]; ready: readonly BatchReadyUnit[] }): ApproveBatch {
    const walk: Candidate[] = [
        ...empty.map((row): Candidate => ({
            kind: "empty",
            workOrders: row.work_order_count,
            entry: { mode: "EMPTY", unit: bodyUnit(row.unit), fingerprint: row.fingerprint, lifecycle_id: row.lifecycle_id },
        })),
        ...ready.map((row): Candidate => ({
            kind: "ready",
            workOrders: row.work_order_count,
            entry: { mode: "SIGNED", unit: bodyUnit(row.unit), fingerprint: row.fingerprint, maker_sign_off_id: row.maker_sign_off_id },
        })),
    ];
    const waiting: ApproveBatchWaiting = { ready: 0, empty: 0 };
    const entries: RecommendationApproveEntryDTO[] = [];
    const first = walk[0];
    // A big first unit is the whole batch; every other unit waits.
    const alone = first !== undefined && first.workOrders > RECOMMENDATION_BATCH_MAX_WORK_ORDERS;
    let workOrders = 0;
    walk.forEach((candidate, index) => {
        const fits = !alone
            && candidate.workOrders <= RECOMMENDATION_BATCH_MAX_WORK_ORDERS
            && entries.length < RECOMMENDATION_MAX_UNITS
            && workOrders + candidate.workOrders <= RECOMMENDATION_BATCH_MAX_WORK_ORDERS;
        if (fits || (alone && index === 0)) {
            entries.push(candidate.entry);
            workOrders += candidate.workOrders;
        } else {
            waiting[candidate.kind] += 1;
        }
    });
    return { entries, waiting };
}

/** "<k> unit kosong dan <n> unit siap menunggu aksi berikutnya", or null when no unit waits (AC43b, AC43d, AC43e, AC43f). */
export function approveBatchWaitingText({ ready, empty }: ApproveBatchWaiting): string | null {
    if (ready === 0 && empty === 0) return null;
    const emptyPart = empty > 0 ? `${empty} unit kosong` : null;
    const readyPart = ready > 0 ? `${ready} unit siap` : null;
    return `${[emptyPart, readyPart].filter(Boolean).join(" dan ")} menunggu aksi berikutnya`;
}
