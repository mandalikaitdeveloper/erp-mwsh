import { Prisma, type StockDomain, type StockTransferReceiptStatus, type StockTransferResolutionKind, type StockTransferResolutionStatus, type StockTransferStatus } from "@prisma/client";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import type { WarehouseNextStepCodeEnumDTO, WarehouseNextStepDTO, WarehouseNextStepReasonEnumDTO } from "@erp/shared/warehouse/next-step.schema";
import type { WarehouseScopeOfKeys } from "@erp/shared/rbac/warehouse-access";
import { ACTIVE_OPNAME_STATUSES, endsOf, freeQty, scopeOfActor, slugInScope, type TransferActor, type TransferHeaderRow, type TransferSide } from "./transfer.shared.js";
import { heldTransferIds } from "./transfer-item.shared.js";
import { logger } from "../../../../../lib/logger.js";

/** The most free-difference ids that one list or badge call holds (S22, D10). Above it, RECEIVE is missing for the rest. */
const FREE_DIFFERENCE_ID_LIMIT = 5000;

// Next steps of one transfer (docs/modules/warehouse/ux-flow/flow.md → Next steps, BR16, N3). One table gives the steps
// of one document for one actor (`transferNextSteps`), and the same conditions in Prisma `where` form (`myTasksWhere`).
// The list filter `status_group=my_tasks` and the detail `next_steps` therefore read one definition.

const P = PERMISSIONS.warehouse;

export type NextStepActor = Pick<TransferActor, "id" | "perms" | "is_system">;

/** The loaded rows that one transfer's steps read. The list and the detail load this shape (no query per row). */
export type NextStepSnapshot = {
    status: StockTransferStatus;
    stock_domain: StockDomain;
    created_by_id: string;
    // An outlet end fills these with the outlet reference; the kinds below tell them apart (S7f). Absent means a Warehouse.
    source_warehouse: { slug: string; name: string };
    destination_warehouse: { slug: string; name: string };
    source_kind?: "WAREHOUSE" | "OUTLET";
    destination_kind?: "WAREHOUSE" | "OUTLET";
    events: ReadonlyArray<{ action: string; actor_id: string }>;
    receipts: ReadonlyArray<{ status: StockTransferReceiptStatus; checked_by_id: string }>;
    resolutions: ReadonlyArray<{ kind: StockTransferResolutionKind; status: StockTransferResolutionStatus; recorded_by_id: string }>;
    items: ReadonlyArray<{ sent_qty: Prisma.Decimal; received_qty: Prisma.Decimal; returned_qty: Prisma.Decimal; lost_qty: Prisma.Decimal; pending_qty: Prisma.Decimal; reserved_qty: Prisma.Decimal }>;
    /** S7c2: a side has an active opname (BR57). The list and the detail read it in one query for all their rows. Absent means false. */
    source_frozen?: boolean;
    destination_frozen?: boolean;
    /** S7c2: an unsent ITEM transfer on a short key (BR61). Absent means false. */
    held?: boolean;
};

/** The filter input that a step needs beyond the actor: the ids of IN_TRANSIT transfers with a free difference (T6). */
type FilterContext = { actorId: string; freeDifferenceIds: readonly string[] };

type Step = {
    code: WarehouseNextStepCodeEnumDTO;
    label: string;
    peran: "Staf Gudang" | "Kepala Gudang";
    key: PermissionKey;
    side: TransferSide;
    /** The step checks the freeze of its side (BR57). APPROVE_LOSS posts from transit only and has no Warehouse check. */
    freezes: boolean;
    /** The step refuses a held transfer (BR61): the steps that book the reservation or send it. */
    holdable: boolean;
    /**
     * The step records or decides a difference. A Kiriman to an outlet has no destination Warehouse, so the source Warehouse takes it
     * (BR77, flow.md → S7f). The outlet receipt itself is not a step code.
     */
    difference?: true;
    /** The condition on the transfer (the step exists when true). */
    open: (s: NextStepSnapshot) => boolean;
    /** The actor rule (true when none bars the actor). */
    allowed: (s: NextStepSnapshot, actorId: string) => boolean;
    /** The same condition and actor rule as `open` and `allowed`, in Prisma form. */
    where: (ctx: FilterContext) => Prisma.StockTransferWhereInput;
    /**
     * The step of a Retur (the source is an outlet, S7f): the outlet key takes it, with no Warehouse scope and no freeze check (BR85, BR86). The
     * `where` is the Prisma form of its own condition. A source-side step without it does not exist for a Retur.
     */
    atOutlet?: { where: (ctx: FilterContext) => Prisma.StockTransferWhereInput };
    /**
     * The destination-side step of a Kiriman to an outlet (S7f): its `key` is the outlet key, which covers all outlets. The step has no
     * Warehouse scope and no freeze check (BR85, BR86).
     */
    atOutletEnd?: true;
};

const O = PERMISSIONS.outlet.itemStockTransfer;

const PREPARER_ACTIONS = ["PREPARE", "REQUEST_SEND"] as const;
const isPreparer = (s: NextStepSnapshot, actorId: string): boolean =>
    s.events.some((event) => (PREPARER_ACTIONS as readonly string[]).includes(event.action) && event.actor_id === actorId);
const pendingReceipts = (s: NextStepSnapshot) => s.receipts.filter((receipt) => receipt.status === "PENDING_APPROVAL");
const pendingLosses = (s: NextStepSnapshot) => s.resolutions.filter((item) => item.kind === "LOSS" && item.status === "PENDING");
const pendingReturns = (s: NextStepSnapshot) => s.resolutions.filter((item) => item.kind === "RETURN" && item.status === "PENDING");
// AC109, BR54: an ITEM draft with Dipesan 0 on every line has nothing to submit. A LEGACY draft has no reservation (A30).
const hasNothingReserved = (s: NextStepSnapshot): boolean => s.stock_domain === "ITEM" && s.items.every((item) => item.reserved_qty.lessThanOrEqualTo(0));

// The table, in the order of flow.md (T1–T9). Labels and Peran are the flow.md and README A6 values.
const STEPS: readonly Step[] = [
    {
        code: "SUBMIT", label: "Ajukan draft", peran: "Staf Gudang", key: P.transferWrite, side: "source", freezes: true, holdable: true,
        // A Retur has no submit: it goes from DRAFT to Send (BR78).
        open: (s) => s.status === "DRAFT" && s.source_kind !== "OUTLET" && !hasNothingReserved(s),
        allowed: (s, actorId) => s.created_by_id === actorId,
        // The same rule in Prisma form: a LEGACY draft, or an ITEM draft with a line of Dipesan above 0.
        where: ({ actorId }) => ({
            status: "DRAFT", created_by_id: actorId,
            OR: [{ stock_domain: "LEGACY" }, { items: { some: { reserved_qty: { gt: 0 } } } }],
        }),
    },
    {
        code: "PREPARE", label: "Siapkan barang", peran: "Staf Gudang", key: P.transferPrepare, side: "source", freezes: true, holdable: true,
        open: (s) => s.status === "PACKING_LIST",
        allowed: () => true,
        where: () => ({ status: "PACKING_LIST" }),
    },
    {
        code: "REQUEST_SEND", label: "Ajukan persetujuan kirim", peran: "Staf Gudang", key: P.transferPrepare, side: "source", freezes: true, holdable: true,
        open: (s) => s.status === "PREPARED",
        allowed: () => true,
        where: () => ({ status: "PREPARED" }),
    },
    {
        code: "APPROVE_SEND", label: "Setujui kirim", peran: "Kepala Gudang", key: P.transferApproveSend, side: "source", freezes: true, holdable: true,
        open: (s) => s.status === "PENDING_SEND_APPROVAL",
        // BR6: the actor has no PREPARE or REQUEST_SEND event on the transfer.
        allowed: (s, actorId) => !isPreparer(s, actorId),
        where: ({ actorId }) => ({
            status: "PENDING_SEND_APPROVAL",
            NOT: { events: { some: { action: { in: [...PREPARER_ACTIONS] }, actor_id: actorId } } },
        }),
    },
    {
        code: "SEND", label: "Kirim barang", peran: "Staf Gudang", key: P.transferSend, side: "source", freezes: true, holdable: true,
        // A Retur sends from DRAFT with Dipesan above 0, with no prepare and no send approval (BR78).
        open: (s) => (s.source_kind === "OUTLET" ? s.status === "DRAFT" && !hasNothingReserved(s) : s.status === "READY_TO_SEND"),
        allowed: () => true,
        where: () => ({ status: "READY_TO_SEND" }),
        atOutlet: { where: () => ({ status: "DRAFT", items: { some: { reserved_qty: { gt: 0 } } } }) },
    },
    {
        code: "RECEIVE", label: "Catat penerimaan", peran: "Staf Gudang", key: P.transferReceive, side: "destination", freezes: true, holdable: false, difference: true,
        // No receipt waits, and one line has a free difference above 0. A Kiriman to an outlet shows it from the first outlet receipt: the source Warehouse then records the difference.
        open: (s) => s.status === "IN_TRANSIT" && pendingReceipts(s).length === 0 && s.items.some((item) => freeQty(item).greaterThan(0))
            && (s.destination_kind !== "OUTLET" || s.receipts.length > 0),
        allowed: () => true,
        where: ({ freeDifferenceIds }) => ({
            status: "IN_TRANSIT",
            receipts: { none: { status: "PENDING_APPROVAL" } },
            id: { in: [...freeDifferenceIds] },
        }),
    },
    {
        // S7f (BR77): the outlet receives a Kiriman in one step. The contract has no outlet code, so the step uses RECEIVE with its own label.
        // It is open until the first outlet receipt; after that the source Warehouse records the difference (the RECEIVE step above).
        code: "RECEIVE", label: "Terima di outlet", peran: "Staf Gudang", key: O, side: "destination", freezes: false, holdable: false, atOutletEnd: true,
        open: (s) => s.status === "IN_TRANSIT" && s.destination_kind === "OUTLET" && s.receipts.length === 0,
        allowed: () => true,
        where: () => ({ status: "IN_TRANSIT", destination_outlet_id: { not: null }, receipts: { none: {} } }),
    },
    {
        code: "APPROVE_RECEIPT", label: "Setujui penerimaan", peran: "Kepala Gudang", key: P.transferApproveReceive, side: "destination", freezes: true, holdable: false,
        open: (s) => s.status === "IN_TRANSIT" && pendingReceipts(s).length > 0,
        // BR13: the actor did not enter that check.
        allowed: (s, actorId) => pendingReceipts(s).some((receipt) => receipt.checked_by_id !== actorId),
        where: ({ actorId }) => ({
            status: "IN_TRANSIT",
            receipts: { some: { status: "PENDING_APPROVAL", checked_by_id: { not: actorId } } },
        }),
    },
    {
        code: "APPROVE_LOSS", label: "Setujui kehilangan", peran: "Kepala Gudang", key: P.transferApproveLoss, side: "destination", freezes: false, holdable: false, difference: true,
        open: (s) => s.status === "IN_TRANSIT" && pendingLosses(s).length > 0,
        // BR17: the actor entered no receipt check of the transfer, and did not record that loss.
        allowed: (s, actorId) => !s.receipts.some((receipt) => receipt.checked_by_id === actorId)
            && pendingLosses(s).some((item) => item.recorded_by_id !== actorId),
        where: ({ actorId }) => ({
            status: "IN_TRANSIT",
            resolutions: { some: { kind: "LOSS", status: "PENDING", recorded_by_id: { not: actorId } } },
            NOT: { receipts: { some: { checked_by_id: actorId } } },
        }),
    },
    {
        code: "CONFIRM_RETURN", label: "Konfirmasi retur", peran: "Staf Gudang", key: P.transferSend, side: "source", freezes: true, holdable: false,
        open: (s) => s.status === "IN_TRANSIT" && pendingReturns(s).length > 0,
        allowed: () => true,
        where: () => ({ status: "IN_TRANSIT", resolutions: { some: { kind: "RETURN", status: "PENDING" } } }),
        // The outlet of a Retur confirms the return into its RETURN (BR78).
        atOutlet: { where: () => ({ status: "IN_TRANSIT", resolutions: { some: { kind: "RETURN", status: "PENDING" } } }) },
    },
];

/** The end fields of a snapshot from a loaded row: an outlet end fills the Warehouse reference with the outlet reference (S7f). */
export function nextStepEnds(row: TransferHeaderRow): Pick<NextStepSnapshot, "source_warehouse" | "destination_warehouse" | "source_kind" | "destination_kind"> {
    const { source, destination } = endsOf(row);
    return {
        source_warehouse: { slug: source.slug, name: source.name }, destination_warehouse: { slug: destination.slug, name: destination.name },
        source_kind: source.kind, destination_kind: destination.kind,
    };
}

const hasKey = (actor: NextStepActor, key: PermissionKey): boolean => actor.is_system || actor.perms.includes(key);

/** The Warehouse side that takes the step: a difference step of a Kiriman to an outlet is the source Warehouse's. */
const sideOfStep = (step: Step, s: NextStepSnapshot): TransferSide =>
    step.difference === true && s.destination_kind === "OUTLET" ? "source" : step.side;

/** The first failing check, in the order NO_PERMISSION, OUT_OF_SCOPE, WAREHOUSE_FROZEN, BOOKING_SHORTAGE, ACTOR_RULE; null when the actor can act (BR16, ARC decision 5). */
function reasonOf(step: Step, s: NextStepSnapshot, actor: NextStepActor): WarehouseNextStepReasonEnumDTO | null {
    const side = sideOfStep(step, s);
    // A source-side step of a Retur belongs to the outlet: the outlet key, no Warehouse scope, no freeze (BR85, BR86).
    const atOutlet = side === "source" && s.source_kind === "OUTLET";
    if (!hasKey(actor, atOutlet ? O : step.key)) return "NO_PERMISSION";
    const warehouse = side === "source" ? s.source_warehouse : s.destination_warehouse;
    if (!atOutlet && step.atOutletEnd !== true && !slugInScope(scopeOfActor(actor), warehouse.slug)) return "OUT_OF_SCOPE";
    // The source of a Kiriman records a difference without a freeze check (the record posts nothing, BR86).
    const recordsAtSource = step.difference === true && s.destination_kind === "OUTLET";
    if (step.freezes && !recordsAtSource && !atOutlet && (side === "source" ? s.source_frozen : s.destination_frozen) === true) return "WAREHOUSE_FROZEN";
    if (step.holdable && s.held === true) return "BOOKING_SHORTAGE";
    if (!step.allowed(s, actor.id)) return "ACTOR_RULE";
    return null;
}

/** Every open step of one transfer for one actor, in flow order. The detail shows all of them (C5). */
export function transferNextSteps(s: NextStepSnapshot, actor: NextStepActor): WarehouseNextStepDTO[] {
    return STEPS.filter((step) => step.open(s)).map((step) => {
        const warehouse = sideOfStep(step, s) === "source" ? s.source_warehouse : s.destination_warehouse;
        const reason = reasonOf(step, s, actor);
        return {
            code: step.code,
            label: step.label,
            peran: step.peran,
            warehouse: { slug: warehouse.slug, name: warehouse.name },
            can_act: reason === null,
            reason,
        };
    });
}

/**
 * The ids of IN_TRANSIT transfers with a line whose free difference is above 0 (the T6 condition), limited to the
 * destination Warehouses in the actor's scope (RECEIVE is a destination step, SEC-1). One query. An empty scope returns [].
 * The ids are capped at `limit` in id order (S22, D10). Above the cap the function logs one warning, and RECEIVE is
 * missing for the transfers past the cap. The list and the count still answer 200.
 */
export async function freeDifferenceTransferIds(
    client: Prisma.DefaultPrismaClient,
    scope: WarehouseScopeOfKeys,
    actorId: string,
    limit = FREE_DIFFERENCE_ID_LIMIT,
): Promise<string[]> {
    if (!scope.all && scope.slugs.length === 0) return [];
    // The destination Warehouse in scope, or (a Kiriman to an outlet has none) the source Warehouse in scope (BR77).
    const warehouseScope = scope.all ? Prisma.empty
        : Prisma.sql`AND (w.slug IN (${Prisma.join(scope.slugs)}) OR (t.destination_outlet_id IS NOT NULL AND sw.slug IN (${Prisma.join(scope.slugs)})))`;
    const rows = await client.$queryRaw<Array<{ id: string }>>`
        SELECT DISTINCT t.id
        FROM stock_transfers t
        JOIN stock_transfer_items i ON i.transfer_id = t.id
        LEFT JOIN warehouses w ON w.id = t.destination_warehouse_id
        LEFT JOIN warehouses sw ON sw.id = t.source_warehouse_id
        WHERE t.status = 'IN_TRANSIT'
          AND i.sent_qty - i.received_qty - i.returned_qty - i.lost_qty - i.pending_qty > 0
          ${warehouseScope}
        ORDER BY t.id
        LIMIT ${limit + 1}
    `;
    if (rows.length > limit) logger.warn("free-difference ids cut at the limit", { actor_id: actorId, limit });
    return rows.slice(0, limit).map((row) => row.id);
}

/** The side Warehouse has no active opname: a database subquery on the relation, never an id list (ARC decision 6). */
const sideNotFrozen = (side: TransferSide): Prisma.StockTransferWhereInput => {
    const none = { stock_opnames: { none: { status: { in: [...ACTIVE_OPNAME_STATUSES] } } } };
    return side === "source" ? { source_warehouse: none } : { destination_warehouse: none };
};

/**
 * The `where` of `status_group=my_tasks`: one branch per step the actor holds the key of, each with the step's
 * condition, actor rule, and side scope (BR31). A transfer matches when one branch matches. No loop per row.
 * S7c2: a step of a frozen side (subquery) or of a held transfer (the held set, uncapped) is not a task.
 */
export async function myTasksWhere(client: Prisma.DefaultPrismaClient, actor: NextStepActor): Promise<Prisma.StockTransferWhereInput> {
    const scope = scopeOfActor(actor);
    const freeDifferenceIds = hasKey(actor, P.transferReceive) ? await freeDifferenceTransferIds(client, scope, actor.id) : [];
    const holds = STEPS.some((step) => step.holdable && hasKey(actor, step.key));
    const heldIds = holds ? await heldTransferIds(client) : [];
    const branches: Prisma.StockTransferWhereInput[] = [];
    const sideScopeOf = (side: TransferSide): Prisma.StockTransferWhereInput => scope.all ? {}
        : side === "source" ? { source_warehouse: { slug: { in: scope.slugs } } }
            : { destination_warehouse: { slug: { in: scope.slugs } } };
    for (const step of STEPS) {
        // A Retur (outlet source) has its own branch below: the outlet key takes its source-side steps (S7f, BR85).
        if (hasKey(actor, O) && step.atOutlet) {
            branches.push({ AND: [step.atOutlet.where({ actorId: actor.id, freeDifferenceIds }), { source_outlet_id: { not: null } }] });
        }
        if (!hasKey(actor, step.key)) continue;
        const base = step.where({ actorId: actor.id, freeDifferenceIds });
        const notHeld = step.holdable && heldIds.length > 0 ? [{ id: { notIn: heldIds } }] : [];
        branches.push({
            AND: [
                base, ...(step.atOutletEnd === true ? [] : [sideScopeOf(step.side)]), ...(step.freezes ? [sideNotFrozen(step.side)] : []), ...notHeld,
                // A difference step of a Warehouse destination stays as it was; the outlet form below takes the Kiriman to an outlet.
                ...(step.difference === true ? [{ destination_outlet_id: null }] : []),
                // A source-side step with a Warehouse key never takes a Retur: the source Warehouse of a Retur does not exist.
                ...(step.side === "source" ? [{ source_outlet_id: null }] : []),
            ],
        });
        if (step.difference === true) {
            // A Kiriman to an outlet: the source Warehouse takes the step, with no freeze check, from the first outlet receipt for RECEIVE.
            branches.push({
                AND: [
                    base, sideScopeOf("source"), { destination_outlet_id: { not: null } },
                    ...(step.code === "RECEIVE" ? [{ receipts: { some: {} } }] : []),
                ],
            });
        }
    }
    return branches.length === 0 ? { id: { in: [] } } : { OR: branches };
}

/** Relations the step rows need: the events of the preparers, the receipts, the pending outcomes, and the lines. */
export const NEXT_STEP_INCLUDE = {
    events: { where: { action: { in: [...PREPARER_ACTIONS] } }, select: { action: true, actor_id: true } },
    receipts: { select: { status: true, checked_by_id: true } },
    resolutions: { where: { status: "PENDING" }, select: { kind: true, status: true, recorded_by_id: true } },
    items: { select: { sent_qty: true, received_qty: true, returned_qty: true, lost_qty: true, pending_qty: true, reserved_qty: true } },
} as const satisfies Prisma.StockTransferInclude;
