import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { lockStockWarehouse, postStockEntries } from "../../../../lib/stock-ledger.js";
import { createRejectFollowups } from "../../purchase/internal/reject-followup.shared.js";
import {
    assertFgWholeQuantities,
    assertPermission,
    assertPurchaseCategory,
    findQcReplay,
    insufficientBalance,
    qcNotFound,
    qcRequestHash,
    qcScope,
    quantityMismatch,
    refreshIncomingStatuses,
    samplingPlanChanged,
    serverBusinessDate,
    staleVersion,
    stateInvalid,
    writeAuditEvents,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { effectiveLotUnit, readLotUnits } from "../internal/lot-unit.shared.js";
import { computeSamplingPlan } from "../internal/sampling-plan.calc.utils.js";
import { readPublishedSamplingStandard, samplingStandardInclude, toSamplingPlanStandard } from "../internal/sampling-standard.shared.js";
import { directEntry, directTargets, postDirectStock } from "../internal/direct-stock.shared.js";
import { invalidQcWarehouse, lockPurchaseOrder } from "./internal/incoming-arrival.shared.js";
import type { ActiveStandard } from "./internal/incoming-decision-view.shared.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockIncoming,
    lockIncomingLots,
    settleMutation,
    storeResult,
    storedReplay,
    type IncomingResult,
    type Outcome,
} from "./internal/incoming-lock.shared.js";
import type { QCIncomingDecisionItemInputDTO, QueryQCIncomingSamplingPlansDTO, ResponseQCIncomingSamplingPlansDTO } from "./incoming.schema.js";

// QC Incoming, decision part: the quality decision of the lots (Keputusan Kualitas) and the plans of a chosen sampling
// version. The decision correction stands in internal/incoming-decision-correction.shared.ts. Lock order: incoming.service.ts.

export type DecideIncomingInput = {
    expected_version: number;
    idempotency_key: string;
    // The wire item of the shared contract (H01): the lot, the quantities, the plan key the reader saw (BR12), and a
    // chosen PUBLISHED version with its reason (sampling-standard-simplify BR12, BR13).
    decision_items: QCIncomingDecisionItemInputDTO[];
};

// ─── Plans of a chosen version (sampling-standard-simplify api.md, BR12) ──────

/**
 * The Incoming with only what the plans of a chosen version need: the supplier of its PO for the category grant, and
 * per item the unit sources and the decidable lots of "Keputusan Kualitas" (active, counted, HOLD above 0), in the
 * order of the detail.
 */
const samplingPlanLotsSelect = {
    po: { select: { supplier: { select: { source: true, is_fragrance: true } } } },
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            uom_snapshot: true,
            po_item: { select: { rm: { select: { unit: { select: { name: true } } } } } },
            lots: {
                where: { receive_corrections: { none: {} }, counted_at: { not: null }, hold_qty: { gt: 0 } },
                orderBy: { lot_code: "asc" },
                select: { slug: true, accepted_qty: true },
            },
        },
    },
} satisfies Prisma.QCIncomingSelect;

/**
 * "Keputusan Kualitas" with a chosen version (BR12, AC14): the live plan of each decidable lot from one PUBLISHED
 * version, at the default level of that version, with its `plan_key`. The calculation is the one of the detail and the
 * decision (flow.md → Main flow — decision with a chosen version), so the default version gives the keys of the detail.
 * Two reads, one statement per table and none per lot (D09): the Incoming with its decidable lots and their units, then
 * the version with its matrix. Throws 404 QC_DOCUMENT_NOT_FOUND, 403 without the PO category grant, 404
 * SAMPLING_STANDARD_NOT_FOUND, and 409 SAMPLING_STANDARD_NOT_PUBLISHED.
 */
export const samplingPlans = async (slug: string, query: QueryQCIncomingSamplingPlansDTO, actor: QCActor): Promise<ResponseQCIncomingSamplingPlansDTO> => {
    const incoming = await prisma.qCIncoming.findUnique({ where: { slug }, select: samplingPlanLotsSelect });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, incoming.po.supplier, "read");
    const version = await readPublishedSamplingStandard(prisma, query.standard);
    const standard = toSamplingPlanStandard(version);
    return {
        standard: { slug: version.slug, version_number: standard.version_number, name: version.name, is_default: version.is_default },
        lots: incoming.items.flatMap((item) => {
            const unit = effectiveLotUnit(item);
            return item.lots.map((lot) => ({
                lot_slug: lot.slug,
                sampling_plan: computeSamplingPlan({ unit, quantity: lot.accepted_qty.toFixed(2), is_counted: true }, standard),
            }));
        }),
    };
};

// ─── Quality decisions per lot (Q08) ─────────────────────────────────────────
const decisionItemsHash = (items: DecideIncomingInput["decision_items"]) =>
    items.map((item) => ({
        lot_slug: item.lot_slug,
        expected_lot_version: item.expected_lot_version,
        good_qty: new Prisma.Decimal(item.good_qty).toFixed(2),
        reject_qty: new Prisma.Decimal(item.reject_qty).toFixed(2),
        reason: item.reason?.trim() || null,
        notes: item.notes?.trim() || null,
        // Only an item with the key carries it: the hash of an item without it stays the hash of the code before the
        // key, so the retry of an older decision still replays (AB15, L464).
        ...(item.sampling_plan_key !== undefined && { sampling_plan_key: item.sampling_plan_key }),
        // The same for the chosen version and its reason (sampling-standard-simplify api.md → Decision item, L464).
        ...(item.sampling_standard_slug !== undefined && { sampling_standard_slug: item.sampling_standard_slug }),
        ...(item.sampling_reason !== undefined && { sampling_reason: item.sampling_reason.trim() }),
    })).sort((left, right) => left.lot_slug.localeCompare(right.lot_slug));

/** The default version and each chosen PUBLISHED version of one decision, by slug (sampling-standard-simplify BR12). */
type DecisionStandards = { active: ActiveStandard; chosen: ReadonlyMap<string, NonNullable<ActiveStandard>> };

/**
 * One read of the versions of a decision after its table lock (flow.md → Locks step 5): the default and each chosen
 * slug that names a PUBLISHED version, with their matrices, one statement per table and none per lot (D09). A slug of
 * the draft, of an archived version, or of no version has no entry in `chosen`.
 */
async function readDecisionStandards(tx: QCClient, chosenSlugs: readonly string[]): Promise<DecisionStandards> {
    const rows = await tx.qCSamplingStandard.findMany({
        where: chosenSlugs.length === 0
            ? { is_default: true }
            : { OR: [{ is_default: true }, { slug: { in: [...chosenSlugs] }, status: "PUBLISHED" }] },
        include: samplingStandardInclude,
    });
    const versions = rows.map((row) => ({ row, version: { id: row.id, standard: toSamplingPlanStandard(row) } }));
    return {
        active: versions.find(({ row }) => row.is_default)?.version ?? null,
        chosen: new Map(versions.filter(({ row }) => chosenSlugs.includes(row.slug)).map(({ row, version }) => [row.slug, version])),
    };
}

/**
 * Moves HOLD quantities of counted lots to GOOD and REJECT in one posting group. The rest stays HOLD,
 * other lots keep their own state, and REJECT creates no supplier claim or replacement obligation.
 * After the lot locks the service takes the table lock of the sampling standard in SHARE mode, then computes the
 * sampling plan of each decided lot from the default version or from the version that the item chose
 * (sampling-standard-simplify BR12, flow.md → Locks). A chosen version that is not PUBLISHED, a chosen version for a
 * lot without a plan, or a `sampling_plan_key` that is not the key of the plan refuses the whole request; each plan of
 * row 6 is stored with its decision, whether its version was the default, and the reason of a chosen version (BR13, S10).
 */
export const recordDecisions = async (slug: string, data: DecideIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_DECIDE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, items: decisionItemsHash(data.decision_items) }),
    };
    const chosenSlugs = [...new Set(data.decision_items.flatMap((item) => (item.sampling_standard_slug === undefined ? [] : [item.sampling_standard_slug])))];
    // BR12, AB1: an item that names its version needs the choose key. The key check runs before any read or write.
    if (chosenSlugs.length > 0) assertPermission(actor, PERMISSIONS.qc.incomingSamplingChoose);
    const replay = await storedReplay(prisma, idempotency, { actor, action: "read" });
    if (replay) return replay;
    const occurredOn = serverBusinessDate();
    const identity = await findIncomingIdentity(prisma, slug);

    return settleMutation(prisma, idempotency, { actor, action: "read" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        // A REJECT creates a follow-up of the PO, so the PO row lock comes first (plan N2, D14).
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "read");
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        const lots = await lockIncomingLots(tx, incoming.id, data.decision_items);
        // Part B: a DIRECT lot checks the whole quantity against its own destination kind (BR15).
        const targets = incoming.coverage_rule === "DIRECT" ? await directTargets(tx, [...lots.values()]) : null;
        if (targets) {
            for (const row of data.decision_items) assertFgWholeQuantities(targets.get(lots.get(row.lot_slug)!.id)!.kind, [row.good_qty, row.reject_qty]);
        } else {
            assertFgWholeQuantities(incoming.destination_kind, data.decision_items.flatMap((row) => [row.good_qty, row.reject_qty]));
        }

        const decisions = data.decision_items.map((row) => {
            const lot = lots.get(row.lot_slug)!;
            if (lot.counted_at === null) throw stateInvalid(`Lot ${lot.lot_code} belum selesai dihitung`);
            const good = new Prisma.Decimal(row.good_qty);
            const reject = new Prisma.Decimal(row.reject_qty);
            if (good.plus(reject).lte(0)) throw quantityMismatch("Jumlah GOOD dan REJECT harus lebih dari 0");
            if (good.plus(reject).gt(lot.hold_qty)) throw insufficientBalance(`Keputusan lot ${lot.lot_code} melebihi saldo HOLD`);
            return { row, lot, good, reject, id: crypto.randomUUID() };
        });

        // D14, flow.md → Locks step 4: after the lot locks, the table lock in SHARE mode waits for a standard write in
        // progress and keeps the next one out until this commit. Two decisions do not block each other.
        await tx.$executeRaw`LOCK TABLE qc_sampling_standards IN SHARE MODE`;
        // Step 5, BR12, AB12, AB13: the plan of each locked lot, from one read of the default and the chosen versions and
        // one read of the lot units. Both reads run after the locks, so a default move, an archive, or a unit change
        // that committed while the request waited counts.
        const { active, chosen } = await readDecisionStandards(tx, chosenSlugs);
        const units = await readLotUnits(tx, decisions.map(({ lot }) => lot.id));
        const planned = decisions.map((decision) => {
            const chosenSlug = decision.row.sampling_standard_slug;
            const version = chosenSlug === undefined ? active : chosen.get(chosenSlug);
            // BR14, AC18, AC20: the chosen version is the draft, an archived version, or no version.
            if (version === undefined) throw samplingPlanChanged();
            const plan = computeSamplingPlan(
                { unit: units.get(decision.lot.id) ?? null, quantity: decision.lot.accepted_qty.toFixed(2), is_counted: true },
                version?.standard ?? null,
            );
            // BR12, AC29: a lot without a plan carries no version.
            if (chosenSlug !== undefined && plan.state !== "APPLICABLE") throw samplingPlanChanged();
            return { ...decision, version, plan };
        });
        if (planned.some(({ row, plan }) => row.sampling_plan_key !== undefined && row.sampling_plan_key !== plan.plan_key)) throw samplingPlanChanged();

        const postingGroupId = crypto.randomUUID();
        if (targets) {
            // Part B (BR18): the rejected part moves GOOD → REJECT on its destination; the good part has no posting.
            const rejected = decisions.filter(({ reject }) => reject.gt(0));
            if (rejected.length > 0) {
                await postDirectStock(tx, rejected.flatMap(({ lot, reject }) => [
                    directEntry(targets.get(lot.id)!, "GOOD", occurredOn.period, reject.negated()),
                    directEntry(targets.get(lot.id)!, "REJECT", occurredOn.period, reject),
                ]), { posting_group_id: postingGroupId, actor: actor.email, reason: "QC quality decision" });
            }
        } else {
            if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
            await postStockEntries(tx, decisions.flatMap(({ lot, good, reject }) => [
                { entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD" as const, period_month: occurredOn.period, delta: good.plus(reject).negated() },
                ...(good.gt(0) ? [{ entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "GOOD" as const, period_month: occurredOn.period, delta: good }] : []),
                ...(reject.gt(0) ? [{ entity_type: "RM" as const, entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "REJECT" as const, period_month: occurredOn.period, delta: reject }] : []),
            ]), { posting_group_id: postingGroupId, actor: actor.email, reason: "QC quality decision" });
        }
        await tx.qCDecision.createMany({
            data: decisions.map(({ id, row, lot, good, reject }) => ({
                id,
                slug: `qcd-${crypto.randomUUID()}`,
                incoming_id: incoming.id,
                lot_id: lot.id,
                good_qty: good,
                reject_qty: reject,
                reason: row.reason?.trim() || null,
                notes: row.notes?.trim() || null,
                posting_group_id: postingGroupId,
                occurred_on: occurredOn.date,
                created_by: actor.email,
                created_by_id: actor.id,
            })),
        });
        // S10, AB5: the stored plan is the server plan of a lot in row 6, never a value of the request. BR13: it keeps
        // whether its version was the default read under the table lock. The reason stays only for a named version
        // other than that default (data.md → chosen_reason); the request hash still holds it (L464).
        const planRows = planned.flatMap(({ id, row, plan, version }) => (plan.state === "APPLICABLE" && version ? [{
            decision_id: id,
            standard_id: version.id,
            was_default: version.id === active?.id,
            chosen_reason: row.sampling_standard_slug === undefined || version.id === active?.id ? null : row.sampling_reason?.trim() ?? null,
            level: plan.level,
            lot_min: plan.lot_min,
            lot_max: plan.lot_max,
            lot_qty: plan.lot_qty,
            cell_sample_size: plan.cell_sample_size,
            cell_ac: plan.cell_ac,
            sample_size: plan.sample_size,
            ac: plan.ac,
            full_inspection_reason: plan.full_inspection,
        }] : []));
        if (planRows.length > 0) await tx.qCDecisionSamplingPlan.createMany({ data: planRows });
        // BR6, BR18: a REJECT of a COUNT or DIRECT incoming waits for Purchasing, one follow-up per lot. A LEGACY incoming keeps today's behavior (BR12).
        if (incoming.coverage_rule === "COUNT" || incoming.coverage_rule === "DIRECT") {
            await createRejectFollowups(tx, decisions.filter(({ reject }) => reject.gt(0)).map(({ id, lot, reject }) => ({
                po_id: po.id, po_item_id: lot.po_item_id, qc_lot_id: lot.id, qc_decision_id: id, reject_qty: reject,
            })));
        }
        const lotUpdates = decisions.map(({ lot, good, reject }) => Prisma.sql`(${lot.id}::uuid, ${good.toFixed(2)}::numeric, ${reject.toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_lots AS lot
            SET hold_qty = lot.hold_qty - change.good - change.reject, good_qty = lot.good_qty + change.good,
                reject_qty = lot.reject_qty + change.reject, version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(lotUpdates)}) AS change(id, good, reject)
            WHERE lot.id = change.id
        `;
        await refreshIncomingStatuses(tx, [incoming.id]);
        await writeAuditEvents(tx, decisions.map(({ id, lot, good, reject }, index) => ({
            event_type: "INCOMING_DECIDED" as const,
            owner: { incoming_id: incoming.id },
            actor,
            lot_id: lot.id,
            source_type: "QC_DECISION",
            source_id: id,
            posting_group_id: postingGroupId,
            ...(index === 0 && { idempotency }),
            payload: { good_qty: good.toFixed(2), reject_qty: reject.toFixed(2) },
        })));
        return storeResult(tx, idempotency, incoming.id, { active });
    }, TX_OPTIONS));
};
