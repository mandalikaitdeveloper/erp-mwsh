import {
    QC_HOLD_ACTION_FIELDS,
    type QCHoldActionFieldDTO,
    type ResponseQCHoldActionChangeDTO,
    type ResponseQCHoldActionDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import type { QCClient } from "../../internal/qc.shared.js";

// The reads of the four Berita Acara texts of a HOLD (docs/modules/qc/form-templates/data.md → Reads; BR1, BR10). Each saved change
// is one append-only revision of its HOLD, a quality HOLD (decision) or a quantity HOLD (count).

/** The source type of the audit event of a text change (form-templates flow.md → Change the texts). */
export const HOLD_ACTION_SOURCE = "QC_HOLD_ACTION";
/** The detail shows the newest changes of each lot; older revisions stay in qc_hold_actions (BR10). */
const HOLD_ACTION_HISTORY_LIMIT = 20;

/** One HOLD of a loaded lot. Its id is a decision id or a count id. */
type LotHold = { id: string; lot_id: string; ba_number: string };
type CheckedLot = {
    id: string;
    decisions: ReadonlyArray<{ id: string; result: string; ba_number: string | null }>;
    counts: ReadonlyArray<{ id: string; outcome: string; ba_number: string | null }>;
};

/** The quality and quantity HOLDs of the lots, also ended and corrected ones: their BA still prints (BR7, BR8). */
export const holdsOf = (lots: readonly CheckedLot[]): LotHold[] => lots.flatMap((lot) => [
    ...lot.decisions.map(({ id, result, ba_number }) => ({ id, state: result, ba_number })),
    ...lot.counts.map(({ id, outcome, ba_number }) => ({ id, state: outcome, ba_number })),
].flatMap(({ id, state, ba_number }) => (state === "HOLD" && ba_number !== null ? [{ id, lot_id: lot.id, ba_number }] : [])));

/** The current texts by the id of their HOLD. A never-edited HOLD has no entry. */
export type CurrentHoldActions = ReadonlyMap<string, ResponseQCHoldActionDTO>;

/**
 * The newest revision of every HOLD, in one statement (D09). The unique index of its owner kind serves each lateral read, so a
 * HOLD costs one row. Without a HOLD it sends no statement.
 */
export async function loadCurrentHoldActions(client: QCClient, holds: readonly LotHold[]): Promise<CurrentHoldActions> {
    if (holds.length === 0) return new Map();
    const rows = await client.$queryRaw<Array<ResponseQCHoldActionDTO & { hold_id: string }>>`
        SELECT hold.id AS hold_id, action.root_cause, action.corrective_action, action.preventive_action, action.conclusion
        FROM unnest(${holds.map((hold) => hold.id)}::uuid[]) AS hold(id)
        CROSS JOIN LATERAL (
            (SELECT d.root_cause, d.corrective_action, d.preventive_action, d.conclusion
             FROM qc_hold_actions AS d WHERE d.decision_id = hold.id ORDER BY d.revision DESC LIMIT 1)
            UNION ALL
            (SELECT c.root_cause, c.corrective_action, c.preventive_action, c.conclusion
             FROM qc_hold_actions AS c WHERE c.count_id = hold.id ORDER BY c.revision DESC LIMIT 1)
        ) AS action
    `;
    return new Map(rows.map(({ hold_id, ...texts }) => [hold_id, texts]));
}

/** The shown changes by lot id, oldest first. A lot without a change has no entry. */
export type HoldActionHistory = ReadonlyMap<string, ResponseQCHoldActionChangeDTO[]>;

type HistoryRow = ResponseQCHoldActionDTO & { [Field in QCHoldActionFieldDTO as `old_${Field}`]: string | null } & {
    lot_id: string; ba_number: string; slug: string; changed_by: string; changed_at: Date;
};

/**
 * BR10: the 20 newest changes of each lot over all its HOLDs, in one statement (D09, D10, S22). It ranks only keys: at most 20 per HOLD
 * through the unique index, then 20 per lot by time, revision, and id. Then it reads the texts of the shown rows. The old texts of a
 * change are the revision before it, also when that revision is not shown.
 */
export async function loadHoldActionHistory(client: QCClient, holds: readonly LotHold[]): Promise<HoldActionHistory> {
    const history = new Map<string, ResponseQCHoldActionChangeDTO[]>();
    if (holds.length === 0) return history;
    const rows = await client.$queryRaw<HistoryRow[]>`
        WITH ranked AS (
            SELECT hold.id AS hold_id, hold.lot_id, hold.ba_number, candidate.id, candidate.revision,
                   ROW_NUMBER() OVER (
                       PARTITION BY hold.lot_id ORDER BY candidate.changed_at DESC, candidate.revision DESC, candidate.id DESC
                   ) AS newest
            FROM unnest(
                ${holds.map((hold) => hold.id)}::uuid[], ${holds.map((hold) => hold.lot_id)}::uuid[], ${holds.map((hold) => hold.ba_number)}::text[]
            ) AS hold(id, lot_id, ba_number)
            CROSS JOIN LATERAL (
                (SELECT d.id, d.revision, d.changed_at
                 FROM qc_hold_actions AS d WHERE d.decision_id = hold.id ORDER BY d.revision DESC LIMIT ${HOLD_ACTION_HISTORY_LIMIT})
                UNION ALL
                (SELECT c.id, c.revision, c.changed_at
                 FROM qc_hold_actions AS c WHERE c.count_id = hold.id ORDER BY c.revision DESC LIMIT ${HOLD_ACTION_HISTORY_LIMIT})
            ) AS candidate
        )
        SELECT shown.lot_id, shown.ba_number, action.slug, action.changed_by, action.changed_at,
               action.root_cause, action.corrective_action, action.preventive_action, action.conclusion,
               before.root_cause AS old_root_cause, before.corrective_action AS old_corrective_action,
               before.preventive_action AS old_preventive_action, before.conclusion AS old_conclusion
        FROM ranked AS shown
        -- The LIMIT keeps one index read per shown row; without it the planner can read every row for a hash join.
        CROSS JOIN LATERAL (
            SELECT a.slug, a.changed_by, a.changed_at, a.root_cause, a.corrective_action, a.preventive_action, a.conclusion
            FROM qc_hold_actions AS a WHERE a.id = shown.id LIMIT 1
        ) AS action
        LEFT JOIN LATERAL (
            (SELECT d.root_cause, d.corrective_action, d.preventive_action, d.conclusion
             FROM qc_hold_actions AS d WHERE d.decision_id = shown.hold_id AND d.revision = shown.revision - 1 LIMIT 1)
            UNION ALL
            (SELECT c.root_cause, c.corrective_action, c.preventive_action, c.conclusion
             FROM qc_hold_actions AS c WHERE c.count_id = shown.hold_id AND c.revision = shown.revision - 1 LIMIT 1)
        ) AS before ON TRUE
        WHERE shown.newest <= ${HOLD_ACTION_HISTORY_LIMIT}
        ORDER BY shown.lot_id, shown.newest DESC
    `;
    for (const row of rows) {
        const change = toChange(row);
        const lotChanges = history.get(row.lot_id);
        if (lotChanges) lotChanges.push(change);
        else history.set(row.lot_id, [change]);
    }
    return history;
}

/** One change with only the texts that differ from the revision before it. */
const toChange = (row: HistoryRow): ResponseQCHoldActionChangeDTO => ({
    slug: row.slug,
    ba_number: row.ba_number,
    changes: QC_HOLD_ACTION_FIELDS.map((field) => ({ field, from: row[`old_${field}`], to: row[field] })).filter(({ from, to }) => from !== to),
    changed_by: row.changed_by,
    changed_at: row.changed_at,
});
