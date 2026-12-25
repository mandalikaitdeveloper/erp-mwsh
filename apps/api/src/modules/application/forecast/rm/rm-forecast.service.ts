import { canShowForecastModel, resolveForecastModel } from "@erp/shared/forecast/model-label";
import prisma from "../../../../config/prisma.js";
import type { AuditActor } from "../../../../lib/activity-logger.js";
import { withRmPlanningSnapshot } from "./internal/rm-planning.snapshot.shared.js";
import {
    assertRmRunModeInactive,
    runRmForecast,
    type RunForecastRmRequest,
} from "./internal/rm-forecast.run.shared.js";
import { Prisma } from "@prisma/client";
import type {
    RequestForecastRmDTO,
    QueryForecastRmDTO,
    ResponseForecastRmDTO,
    ResponseForecastRmRunDTO,
    ResponseForecastRmResetDTO,
    ResponseForecastRmCountDTO,
    ResponseForecastRmMutationDTO,
    ResponseForecastRmWorkOrderDTO,
    ForecastRmWorkOrderQueryDTO,
    ResponseForecastRmWorkOrderListItemDTO,
    QueryForecastRmOpenPoDTO,
    ResponseForecastRmOpenPoDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    getForecastRm,
    getForecastRmDetail,
    getForecastRmOpenPo,
} from "./internal/rm-forecast.read.shared.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    finalizeForecastRmPeriod,
    unfinalizeForecastRmPeriod,
    upsertTotalNeedHorizonRm,
    upsertSafetyPercentageRm,
} from "./internal/rm-forecast.mutation.shared.js";
import {
    deleteForecastRmByPeriod,
    resetForecastRmByRm,
    bulkResetForecastRm,
} from "./internal/rm-forecast.reset.shared.js";
import {
    resetPlanningOverride as resetPlanningOverrideShared,
    savePlanningOverride as savePlanningOverrideShared,
    setPlanningHorizon as setPlanningHorizonShared,
    setPlanningVisibility as setPlanningVisibilityShared,
} from "./internal/rm-planning.mutation.shared.js";
import type { RequestRmPlanningDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { RequestRmWorkOrderSaveDTO } from "@erp/shared/forecast/rm/work-order.schema";
import {
    assertNotBelowAllocated,
    assertPlanningGroupUnchanged,
    assertWorkOrderPeriodOpen,
    findHeldAllocationQuantities,
    mapWorkOrder,
} from "./internal/rm-work-order.shared.js";
import { lockWritableItem, type WritableItem } from "./internal/rm-write-eligibility.shared.js";
import { endStaleEmptyConfirmations, unitKeyOf } from "../internal/sign-off/recommendation-stage.shared.js";
import { changeRowUnitIdentityOf } from "../internal/sign-off/recommendation-unit-identity.shared.js";
import { findLegacyUnitKeys } from "../internal/sign-off/sign-off-content.shared.js";
import {
    WRITER_GATE,
    assertApprovalReleased,
    assertLockedWorkOrderUnits,
    assertWorkOrderUnits,
    stageMessages,
    lockUnitsOfItemPeriod,
    lockUnitsOfWorkOrderId,
    type LockedWorkOrderUnits,
} from "../internal/sign-off/recommendation-gate.shared.js";
import { assertLegacyUnitsOpen } from "../internal/sign-off/recommendation-legacy-guard.shared.js";
import type { SignOffUnit } from "../internal/sign-off/sign-off-content.shared.js";
import {
    approveWorkOrderWithClient,
    deleteCorrectionWithClient,
    saveCorrectionWithClient,
} from "./internal/rm-work-order.shared.js";
import { resolveFallbackPlanningGroup, resolvePlanningGroup } from "./internal/rm-planning.utils.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { ResponsePurchaseRmCandidateWorkOrderSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import type {
    RequestPurchaseRmCandidateApproveDTO,
    RequestPurchaseRmCandidateCorrectionDTO,
    RequestPurchaseRmCandidateCorrectionDeleteDTO,
    ResponsePurchaseRmCandidateCorrectionDTO,
    ResponsePurchaseRmCandidateCorrectionDeleteDTO,
    ResponsePurchaseRmCandidateWorkOrderDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import { ForbiddenError } from "../../../../lib/errors.js";
import type { RequestUser } from "../../../../types/index.js";
import { GENERAL_WORK_ORDER_WHERE, generalWorkOrderSql } from "./internal/rm-work-order-source.shared.js";
import type { RmPlanningColumnDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import {
    buildRmPlanningTableCsv,
    DEFAULT_RM_PLANNING_COLUMNS,
    getRmPlanningReport,
} from "./internal/rm-planning.report.shared.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { applyRecommendationSettings } from "./internal/rm-recommendation-settings.shared.js";
import { toForecastSafetySettings } from "../internal/forecast.safety-scope.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;
const EXPORT_MAX_ROWS = 50_000;

const csvEscape = (value: unknown): string => {
    const text = value == null ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const toCsv = (headers: string[], rows: Record<string, unknown>[]): Buffer => {
    const lines = [headers.map(csvEscape).join(",")];
    for (const row of rows) lines.push(headers.map((header) => csvEscape(row[header])).join(","));
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};

export const get = async (
    request: QueryForecastRmDTO,
): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> => {
    const query = await applyRecommendationSettings(prisma, request);
    return withRmPlanningSnapshot(prisma, (db) => getForecastRm(db, query));
};

export const exportCsv = async (request: QueryForecastRmDTO): Promise<Buffer> => {
    const query = await applyRecommendationSettings(prisma, request);
    // Explicit table mode: honor filters, selection and exported columns. The
    // legacy request (no export_mode) keeps its original row-per-month shape.
    if (query.export_mode === "table") {
        const columns = query.export_columns
            ? (query.export_columns.split(",") as RmPlanningColumnDTO[])
            : DEFAULT_RM_PLANNING_COLUMNS;
        const reportRows = await withRmPlanningSnapshot(prisma, (db) => getRmPlanningReport(db, query), 120_000);
        return buildRmPlanningTableCsv(reportRows, columns, query);
    }
    const horizon = query.horizon ?? DEFAULT_FORECAST_HORIZON;
    const rows = await withRmPlanningSnapshot(prisma, async (db) => {
        return (await getForecastRm(db, query, { maxRows: Math.floor(EXPORT_MAX_ROWS / horizon) })).items;
    }, 120_000);
    const headers = ["ITEM_ID", "SKU", "NAME", "MONTH", "YEAR", "BASE_FORECAST", "FINAL_FORECAST", "STATUS", "NEED_BUY", "NEED_PURCHASE", "CURRENT_STOCK", "OPEN_PO_QUANTITY", "RECOMMENDATION_QUANTITY"];
    return toCsv(headers, rows.flatMap((row) => {
        const needPurchase = row.monthly_data[0]
            ? (row.monthly_data[0].final_forecast ?? row.monthly_data[0].base_forecast) - row.current_stock
            : row.recommendation_quantity;
        return row.monthly_data.map((month) => ({
            ITEM_ID: row.item_id, SKU: row.sku, NAME: row.name,
            MONTH: month.month, YEAR: month.year, BASE_FORECAST: month.base_forecast,
            FINAL_FORECAST: month.final_forecast, STATUS: month.status, NEED_BUY: month.need_buy, NEED_PURCHASE: needPurchase,
            CURRENT_STOCK: row.current_stock, OPEN_PO_QUANTITY: row.open_po_quantity,
            RECOMMENDATION_QUANTITY: row.recommendation_quantity,
        }));
    }));
};

export const detail = async (
    item_id: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
    temporaryView = false,
): Promise<ResponseForecastRmDTO> =>
    withRmPlanningSnapshot(prisma, (db) => getForecastRmDetail(db, item_id, month, year, horizon, temporaryView));

export const planningReport = async (
    request: QueryForecastRmDTO,
): Promise<ResponseForecastRmDTO[]> => {
    const query = await applyRecommendationSettings(prisma, request);
    return withRmPlanningSnapshot(prisma, (db) => getRmPlanningReport(db, query), 120_000);
};

export const listOpenPo = async (
    item_id: string,
    query: QueryForecastRmOpenPoDTO,
): Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>> =>
    getForecastRmOpenPo(prisma, item_id, query);

/**
 * The RM run on items (BR22), called by the worker. N4: the mode is read again here, after the run lock the route took,
 * and the run writes nothing while FG Forecast is active.
 */
export const run = async (
    body: RunForecastRmRequest,
    actorEmail: string,
): Promise<ResponseForecastRmRunDTO> => {
    await assertRmRunModeInactive(prisma);
    return runRmForecast(prisma, body, actorEmail);
};

// BR22, BR25: the manual update, the safety ratio, the safety percentage, and the two resets write item rows only.
export const updateManual = async (
    body: Required<Pick<RequestForecastRmDTO, "item_id" | "month" | "year">> &
        Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    updateManualRmForecast(prisma, body, actorEmail);

export const upsertSafetyRatio = async (
    body: Required<Pick<RequestForecastRmDTO, "item_id" | "month" | "year" | "add_ss_ratio">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    updateSafetyRatioRm(prisma, body, actorEmail);

export const finalize = async (
    data: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> =>
    finalizeForecastRmPeriod(prisma, data, actorEmail);

export const unfinalize = async (
    data: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> =>
    unfinalizeForecastRmPeriod(prisma, data, actorEmail);

export const deleteByPeriod = async (
    data: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
    actor: AuditActor,
): Promise<ResponseForecastRmResetDTO> =>
    deleteForecastRmByPeriod(prisma, data, actor);

export const resetByRm = async (
    item_id: string,
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastRmResetDTO> =>
    resetForecastRmByRm(prisma, item_id, month, year, actor);

export const bulkReset = async (
    item_ids: string[],
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastRmResetDTO> =>
    bulkResetForecastRm(prisma, item_ids, month, year, actor);

export const upsertTotalNeedHorizon = async (
    body: Required<Pick<RequestForecastRmDTO, "item_id" | "total_need_horizon">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    upsertTotalNeedHorizonRm(prisma, body, actorEmail);

export const upsertSafetyPercentage = async (
    body: Required<Pick<RequestForecastRmDTO, "item_id" | "safety_percentage">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    upsertSafetyPercentageRm(prisma, body, actorEmail);

export const setPlanningHorizon = async (
    body: Required<Pick<RequestRmPlanningDTO, "item_ids" | "total_need_horizon">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> =>
    setPlanningHorizonShared(prisma, body, actorEmail);

export const savePlanningOverride = async (
    body: Required<Pick<RequestRmPlanningDTO, "item_id" | "month" | "year" | "quantity">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    savePlanningOverrideShared(prisma, body, actorEmail);

export const resetPlanningOverride = async (
    body: Required<Pick<RequestRmPlanningDTO, "item_id" | "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    resetPlanningOverrideShared(prisma, body, actorEmail);

export const setPlanningVisibility = async (
    body: Required<Pick<RequestRmPlanningDTO, "item_ids" | "month" | "year" | "hidden">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> =>
    setPlanningVisibilityShared(prisma, body, actorEmail);

/** SKU of each item for the activity log (S02). Unknown ids are left out; the log falls back to the id. */
export const skusOf = async (itemIds: readonly string[]): Promise<Map<string, string>> => {
    const rows = await prisma.item.findMany({ where: { id: { in: [...new Set(itemIds)] } }, select: { id: true, sku: true } });
    return new Map(rows.map((row) => [row.id, row.sku]));
};

export const saveWorkOrder = async (
    body: RequestRmWorkOrderSaveDTO,
    actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    return prisma.$transaction(async (tx) => {
        // The unit lock comes before the row locks (wo-signature flow → Concurrency).
        const gate = await lockUnitsOfItemPeriod(tx, body.item_id, body.month, body.year);
        const item = await lockWritableItem(tx, body.item_id);
        const owner = { id: item.id, itemType: item.type } as const;
        await assertWorkOrderPeriodOpen(tx, owner, body.month, body.year);
        const rows = await tx.$queryRaw<Array<{ id: number; version: number; quantity: Prisma.Decimal; status: "DRAFT" | "APPROVED"; approved_by: string | null; approved_at: Date | null }>>(Prisma.sql`
          SELECT id, version, quantity, status, approved_by, approved_at FROM "rm_work_orders"
          WHERE item_id = ${item.id} AND month = ${body.month} AND year = ${body.year} AND ${generalWorkOrderSql()} FOR UPDATE
        `);
        const current = rows[0];
        // BR22: a DIAJUKAN or DIRILIS unit refuses create, change, and reset (after the unit and row locks).
        // An item Work Order is never ungated: the unit of a live item always resolves to a group.
        if (!gate) throw new NotFoundError("Item tidak ditemukan / tidak eligible forecast");
        // The group read again after the item lock (flow.md → WO writer guards): a move in between put the WO in an unlocked unit.
        await assertPlanningGroupUnchanged(tx, gate);
        await assertWorkOrderUnits(tx, gate.refs, gate.units, WRITER_GATE);
        if ((current?.id ?? null) !== body.expected_work_order_id || (current?.version ?? 0) !== body.expected_version) {
            throw new ConflictError("Work Order berubah. Muat ulang sebelum menyimpan", "STALE_RM_WORK_ORDER");
        }
        const unit = gate.units[0]!;
        const identity = changeRowUnitIdentityOf(unit);
        const quantity = new Prisma.Decimal(body.work_order_quantity);
        // A legacy unit keeps the old guard; a new-flow unit takes the below-allocated rule (BR16, AC23b).
        const legacy = (await findLegacyUnitKeys(tx, [unit])).has(unitKeyOf(unit));
        try {
            if (current) {
                if (legacy) {
                    const allocations = await tx.pOWorkOrderAllocation.count({ where: { work_order_id: current.id } });
                    if (allocations > 0) throw new ConflictError("Work Order sudah digunakan Purchase Order", "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS");
                }
                const nextStatus = current.status === "APPROVED" ? "DRAFT" : current.status;
                if (current.quantity.equals(quantity)) return mapWorkOrder(current);
                if (!legacy) assertNotBelowAllocated(await findHeldAllocationQuantities(tx, [current.id]), current.id, quantity);
                const updated = await tx.rMWorkOrder.update({ where: { id: current.id }, data: {
                    quantity: body.work_order_quantity, status: nextStatus, version: { increment: 1 },
                    approved_by: nextStatus === "DRAFT" ? null : current.approved_by,
                    approved_at: nextStatus === "DRAFT" ? null : current.approved_at,
                    // BR13: a demoted Work Order also loses the approval name and signature snapshot.
                    ...(nextStatus === "DRAFT" ? { approved_by_name: null, approved_signature_id: null } : {}),
                    // A demoted Work Order loses its locked snapshot; the next approval locks afresh.
                    ...(nextStatus === "DRAFT" ? { exchange_rate_history_id: null } : {}),
                    updated_by: actorEmail,
                } });
                await tx.rMWorkOrderChange.create({ data: {
                    item_id: item.id, item_type: item.type, month: body.month, year: body.year, work_order_id: current.id, ...identity,
                    type: "QUANTITY_UPDATED", before: { quantity: current.quantity.toNumber(), status: current.status, version: current.version },
                    after: { quantity: updated.quantity.toNumber(), status: updated.status, version: updated.version }, created_by: actorEmail,
                } });
                // BR14b: a quantity above 0 ends the empty confirmation of the unit (the stage then reads DRAFT).
                if (quantity.gt(0)) await endStaleEmptyConfirmations(tx, [unit], actorEmail);
                return mapWorkOrder(updated);
            }
            const created = await tx.rMWorkOrder.create({ data: {
                item_id: item.id, item_type: item.type, month: body.month, year: body.year, quantity: body.work_order_quantity,
                created_by: actorEmail, updated_by: actorEmail,
            } });
            await tx.rMWorkOrderChange.create({ data: {
                item_id: item.id, item_type: item.type, month: body.month, year: body.year, work_order_id: created.id, ...identity,
                type: "CREATED", before: Prisma.DbNull,
                after: { quantity: created.quantity.toNumber(), status: created.status, version: created.version }, created_by: actorEmail,
            } });
            if (quantity.gt(0)) await endStaleEmptyConfirmations(tx, [unit], actorEmail);
            return mapWorkOrder(created);
        } catch (err) {
            // AB3: the partial unique key on (item_id, month, year) for GENERAL rows refuses a second row; the loser retries.
            if (isPrismaUniqueError(err)) throw new ConflictError("Work Order berubah. Muat ulang sebelum menyimpan", "STALE_RM_WORK_ORDER");
            throw err;
        }
    });
};


export const resetWorkOrder = async (
    item_id: string,
    month: number,
    year: number,
    expectedWorkOrderId: number,
    expectedVersion: number,
    actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    return prisma.$transaction(async (tx) => {
        const gate = await lockUnitsOfItemPeriod(tx, item_id, month, year);
        const item = await lockWritableItem(tx, item_id);
        const owner = { id: item.id, itemType: item.type } as const;
        await assertWorkOrderPeriodOpen(tx, owner, month, year);
        const locked = await tx.$queryRaw<
            Array<{
                id: number;
                month: number;
                year: number;
                quantity: Prisma.Decimal;
                status: "DRAFT" | "APPROVED";
                version: number;
                approved_by: string | null;
                approved_at: Date | null;
            }>
        >`
            SELECT id, month, year, quantity, status, version, approved_by, approved_at
            FROM "rm_work_orders"
            WHERE item_id = ${item.id} AND month = ${month} AND year = ${year} AND ${generalWorkOrderSql()}
            FOR UPDATE
        `;
        const row = locked[0];
        if (!gate) throw new NotFoundError("Item tidak ditemukan / tidak eligible forecast");
        await assertPlanningGroupUnchanged(tx, gate);
        await assertWorkOrderUnits(tx, gate.refs, gate.units, WRITER_GATE);
        if (!row) throw new NotFoundError("Workorder tidak ditemukan");
        if (row.id !== expectedWorkOrderId || row.version !== expectedVersion) throw new ConflictError("Work Order berubah. Muat ulang sebelum reset", "STALE_RM_WORK_ORDER");

        const allocations = await tx.pOWorkOrderAllocation.findMany({
            where: { work_order_id: row.id },
            select: {
                po_item: {
                    select: {
                        po: { select: { slug: true, po_number: true, status: true } },
                    },
                },
            },
        });

        if (allocations.length > 0) {
            const references = allocations.map((allocation) => {
                const po = allocation.po_item.po;
                return po.po_number ? `${po.status}:${po.po_number}` : `DRAFT:${po.slug}`;
            });
            throw new ConflictError(
                `Workorder tidak dapat direset karena digunakan Purchase Order: ${references.join(", ")}`,
                "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
            );
        }

        await tx.rMWorkOrderChange.create({ data: {
            item_id: item.id, item_type: item.type, month: row.month, year: row.year, work_order_id: row.id,
            ...changeRowUnitIdentityOf(gate.units[0] ?? null),
            type: "RESET", before: { quantity: row.quantity.toNumber(), status: row.status, version: row.version },
            after: { deleted: true }, created_by: actorEmail,
        } });
        await tx.rMWorkOrder.delete({ where: { id: row.id } });
        return mapWorkOrder(row);
    });
};

type ItemPurchaseBucket = "FRAGRANCE" | "LOCAL" | "IMPORT";
type CandidateAction = "candidate-approve" | "candidate-correction";

const BUCKET_BY_GROUP: Partial<Record<RmPlanningGroupDTO, ItemPurchaseBucket>> = {
    FFO: "FRAGRANCE", FP_IMPORT: "IMPORT", FP_LOCAL: "LOCAL",
};

const CANDIDATE_KEYS = {
    FRAGRANCE: { "candidate-approve": PERMISSIONS.purchase.fragranceCandidateApprove, "candidate-correction": PERMISSIONS.purchase.fragranceCandidateCorrection },
    LOCAL: { "candidate-approve": PERMISSIONS.purchase.localCandidateApprove, "candidate-correction": PERMISSIONS.purchase.localCandidateCorrection },
    IMPORT: { "candidate-approve": PERMISSIONS.purchase.importCandidateApprove, "candidate-correction": PERMISSIONS.purchase.importCandidateCorrection },
} as const;

/**
 * Purchase bucket of an item (BR10, BR13): its preferred `item_suppliers` bucket, before the TESTER override, so a Kertas
 * Tester item still approves with its supplier bucket key. Without a valid preferred supplier the category default
 * decides, as the planning group does. Read in the write transaction, after the item row lock.
 */
const purchaseBucketOf = async (tx: Prisma.TransactionClient, item: WritableItem): Promise<ItemPurchaseBucket> => {
    const [preferred, row] = await Promise.all([
        tx.itemSupplier.findMany({
            where: { item_id: item.id, is_preferred: true, supplier: { deleted_at: null } },
            select: { supplier: { select: { is_fragrance: true, source: true } } },
            orderBy: { id: "asc" },
        }),
        tx.item.findUnique({ where: { id: item.id }, select: { category: { select: { slug: true } } } }),
    ]);
    const group = resolvePlanningGroup(preferred.map((entry) => entry.supplier)) ?? resolveFallbackPlanningGroup(row?.category.slug);
    return BUCKET_BY_GROUP[group] ?? "IMPORT";
};

/** The actor needs the candidate key of the item's bucket (AC17b). A system token passes. */
const assertBucketPermission = (actor: RequestUser, bucket: ItemPurchaseBucket, action: CandidateAction): void => {
    const permission = CANDIDATE_KEYS[bucket][action];
    if (actor.is_system || actor.perms.includes(permission)) return;
    throw new ForbiddenError(`Permission required: ${permission}`);
};

/**
 * The closure guard of an old per-unit endpoint (recommendation approval BR21, BR27, AC27c, AC28), run after the unit lock and
 * the item lock. The lock set is checked first (409 STALE_RM_WORK_ORDER when the unit of a WO moved since the lock), then only
 * an unfinished legacy unit passes: 409 RECOMMENDATION_FLOW_UNIT for a new-flow unit, 409 RECOMMENDATION_LEGACY_CLOSED for a
 * finished one. A WO without a unit (an item in no group) has nothing to check and keeps its old answer.
 * `workOrderExists` is true when the caller found the WO of its own request after the locks. The first read of the lock set
 * answers null for a WO that was not visible then, so no unit lock covers it: 409 STALE_RM_WORK_ORDER, and the client retries
 * with the locks in order (L1-R1-F1, D14).
 */
const assertLegacyUnitsOpenAfterLock = async (
    tx: Prisma.TransactionClient,
    locked: LockedWorkOrderUnits | null,
    options: { workOrderExists?: boolean } = {},
): Promise<void> => {
    if (!locked) {
        if (options.workOrderExists) throw new ConflictError(stageMessages.changed, "STALE_RM_WORK_ORDER");
        return;
    }
    const current = await assertLockedWorkOrderUnits(tx, locked.refs, locked.units);
    await assertLegacyUnitsOpen(tx, current.filter((unit): unit is SignOffUnit => unit !== null));
};

/**
 * Approves the GENERAL Work Order of an item from the Recommendation (BR13, wo-signature BR12, BR25). The rules are the
 * ones of the Purchase candidate approve: `approveWorkOrderWithClient` runs on the item owner. The unit lock comes before
 * the item row lock; the bucket key is checked after the lock, in the same transaction. A PRODEV or DISCONTINUE item Work
 * Order of the same item answers 404 (S9a N10): the Purchase candidate approves those, never this Recommendation action.
 */
export const approveItemWorkOrder = async (
    itemId: string,
    body: RequestPurchaseRmCandidateApproveDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseRmCandidateWorkOrderDTO> =>
    prisma.$transaction(async (tx) => {
        const locked = await lockUnitsOfWorkOrderId(tx, body.work_order_id);
        const item = await lockWritableItem(tx, itemId);
        // S05: the month and the year join the match, as in `approveWorkOrderWithClient`, so a WO of another period answers the
        // same 404 as an id that does not exist, before any unit answer.
        const general = await tx.rMWorkOrder.findFirst({
            where: { id: body.work_order_id, item_id: item.id, month: body.month, year: body.year, ...GENERAL_WORK_ORDER_WHERE },
            select: { id: true },
        });
        if (!general) throw new NotFoundError("Workorder tidak ditemukan");
        assertBucketPermission(actor, await purchaseBucketOf(tx, item), "candidate-approve");
        // L1-R1-F2, N9: after the permission check and before the unit classification.
        await assertApprovalReleased(tx);
        await assertLegacyUnitsOpenAfterLock(tx, locked, { workOrderExists: true });
        return ResponsePurchaseRmCandidateWorkOrderSchema.parse(
            await approveWorkOrderWithClient(tx, { id: item.id, itemType: item.type }, body, actorEmail, locked),
        );
    });

/** Saves the recommendation correction of an item (wo-signature BR29). Same rules as the Purchase candidate correction. */
export const saveItemCorrection = async (
    itemId: string,
    body: RequestPurchaseRmCandidateCorrectionDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseRmCandidateCorrectionDTO> =>
    prisma.$transaction(async (tx) => {
        const locked = await lockUnitsOfItemPeriod(tx, itemId, body.month, body.year);
        const item = await lockWritableItem(tx, itemId);
        assertBucketPermission(actor, await purchaseBucketOf(tx, item), "candidate-correction");
        await assertApprovalReleased(tx);
        await assertLegacyUnitsOpenAfterLock(tx, locked);
        return saveCorrectionWithClient(tx, { id: item.id, itemType: item.type }, body, actorEmail, locked);
    });

export const deleteItemCorrection = async (
    itemId: string,
    body: RequestPurchaseRmCandidateCorrectionDeleteDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseRmCandidateCorrectionDeleteDTO> => {
    await prisma.$transaction(async (tx) => {
        const locked = await lockUnitsOfItemPeriod(tx, itemId, body.month, body.year);
        const item = await lockWritableItem(tx, itemId);
        assertBucketPermission(actor, await purchaseBucketOf(tx, item), "candidate-correction");
        await assertApprovalReleased(tx);
        await assertLegacyUnitsOpenAfterLock(tx, locked);
        await deleteCorrectionWithClient(tx, { id: item.id, itemType: item.type }, body, actorEmail, locked);
    });
    return { message: "Usulan koreksi dihapus" };
};

type WorkOrderCoverageRow = {
    work_order_id: number;
    draft_reserved_qty: Prisma.Decimal;
    ordered_covered_qty: Prisma.Decimal;
};

export const listWorkOrders = async (
    query: ForecastRmWorkOrderQueryDTO,
): Promise<
    PaginatedResponse<
        ResponseForecastRmWorkOrderListItemDTO,
        ForecastRmWorkOrderQueryDTO
    >
> => {
    const page = Number(query.page ?? 1);
    const take = Number(query.take ?? 25);

    const where: Prisma.RMWorkOrderWhereInput = {
        ...GENERAL_WORK_ORDER_WHERE,
        ...(query.status ? { status: query.status } : {}),
        ...(query.month ? { month: query.month } : {}),
        ...(query.year ? { year: query.year } : {}),
        // BR3: only item Work Orders. Old RM Work Orders (`rm_id`) never show here.
        item_id: query.item_id ?? { not: null },
        ...(query.search
            ? {
                  OR: [
                      { item: { name: { contains: query.search, mode: "insensitive" as const } } },
                      { item: { sku: { contains: query.search, mode: "insensitive" as const } } },
                  ],
              }
            : {}),
    };

    const rows = await prisma.rMWorkOrder.findMany({
        where,
        include: {
            item: {
                include: {
                    unit: true,
                    suppliers: {
                        where: { is_preferred: true },
                        include: { supplier: true },
                        take: 1,
                    },
                },
            },
        },
        orderBy: { id: "asc" },
    });

    const allItems = await mapWorkOrderCoverage(rows.flatMap((row) => (row.item ? [{ ...row, item: row.item }] : [])));
    const coverageFiltered =
        query.coverage === undefined
            ? allItems
            : allItems.filter((item) => item.coverage === query.coverage);
    const total = coverageFiltered.length;
    const items = coverageFiltered.slice((page - 1) * take, (page - 1) * take + take);

    return { items, total, page, take, query };
};

async function mapWorkOrderCoverage(
    rows: Array<{
        id: number;
        month: number;
        year: number;
        quantity: Prisma.Decimal;
        status: "DRAFT" | "APPROVED";
        item: {
            id: string;
            sku: string;
            type: "FG" | "RM";
            name: string;
            unit: { name: string } | null;
            suppliers: Array<{
                unit_price: Prisma.Decimal;
                // Link currency of unit_price (BR10).
                currency: "IDR" | "USD" | "CNY" | "EUR" | "JPY";
                min_buy: Prisma.Decimal | null;
                lead_time: number | null;
                supplier: {
                    slug: string;
                    code: string;
                    name: string;
                };
            }>;
        };
    }>,
): Promise<ResponseForecastRmWorkOrderListItemDTO[]> {
    if (rows.length === 0) return [];

    const coverageRows = await prisma.$queryRaw<WorkOrderCoverageRow[]>`
        SELECT
            a.work_order_id,
            COALESCE(SUM(
                CASE WHEN po.status = 'DRAFT'
                    THEN a.allocated_qty - a.cancelled_qty
                    ELSE 0
                END
            ), 0) AS draft_reserved_qty,
            COALESCE(SUM(
                CASE WHEN po.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
                    THEN a.allocated_qty - a.cancelled_qty
                    ELSE 0
                END
            ), 0) AS ordered_covered_qty
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id IN (${Prisma.join(rows.map((row) => row.id))})
          AND po.status <> 'CANCELLED'
        GROUP BY a.work_order_id
    `;
    const coverageMap = new Map(
        coverageRows.map((row) => [row.work_order_id, row]),
    );

    return rows.map((row) => {
        const coverage = coverageMap.get(row.id);
        const approvedQty = row.quantity.toNumber();
        const draftReservedQty = Number(coverage?.draft_reserved_qty ?? 0);
        const orderedCoveredQty = Number(coverage?.ordered_covered_qty ?? 0);
        const reservedQty = draftReservedQty + orderedCoveredQty;
        const remainingQty = Math.max(approvedQty - reservedQty, 0);
        const preferred = row.item.suppliers[0];

        return {
            work_order_id: row.id,
            item_id: row.item.id,
            sku: row.item.sku,
            name: row.item.name,
            item_type: row.item.type,
            uom: row.item.unit?.name ?? null,
            month: row.month,
            year: row.year,
            status: row.status,
            approved_qty: approvedQty,
            draft_reserved_qty: draftReservedQty,
            ordered_covered_qty: orderedCoveredQty,
            reserved_qty: reservedQty,
            remaining_qty: remainingQty,
            coverage:
                orderedCoveredQty >= approvedQty
                    ? "COVERED"
                    : draftReservedQty > 0
                      ? "RESERVED"
                      : "OPEN",
            preferred_supplier: preferred
                ? {
                      slug: preferred.supplier.slug,
                      code: preferred.supplier.code,
                      name: preferred.supplier.name,
                      currency: preferred.currency,
                      unit_price: preferred.unit_price.toNumber(),
                      min_buy: preferred.min_buy?.toNumber() ?? null,
                      lead_time: preferred.lead_time ?? null,
                  }
                : null,
        };
    });
}

const reportColumnLabel = (key: string, recommendation: boolean): string => {
    const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    if (key.includes(":")) { const [macro, year, month] = key.split(":"); return `${macro === "sales-history" ? "ACT" : macro === "open_po_monthly" ? "PO" : recommendation ? "NEED" : "FC"} ${months[Number(month)-1]} ${year}`; }
    const labels: Record<string, string> = { sku: "SKU", name: recommendation ? "Material / SKU" : "Nama", model_used: "Model", lead_time: "Lead Time", moq: "MOQ", mape: "MAPE", total_forecast: "Total Forecast", safety_stock: "Safety Stock", total_demand: "Total Demand", need_produce: recommendation ? "Need Produce" : "Need Purchase", recipe_safety_stock_avg: "Recipe Safety Stock", add_ss_ratio: "% Safety", total_need: "Total Need", recommendation: "Rekomendasi", recommendation_correction: "Koreksi Rekomendasi", workorder: "Workorder", current_stock: "Stok", net_stock: "Net Stock", current_stock_open_po: "Stok + Open PO", total_po: "Total PO", supplier_group: "Grup Supplier", source: "Sumber", total_need_two_months: "Total Need 2 Bulan", note: "Catatan", work_order_priority: "Priority" };
    return labels[key] ?? key;
};
export const reportRows = async (request: import("@erp/shared/forecast/rm/rm-forecast.schema").RequestForecastRmPrintReportDTO): Promise<import("@erp/shared/forecast/rm/rm-forecast.schema").ResponseForecastRmPrintReportDTO> => {
    const { ResponseForecastRmPrintReportSchema } = await import("@erp/shared/forecast/rm/rm-forecast.schema");
    const { singleValue, DEFAULT_RM_PLANNING_COLUMNS } = await import("./internal/rm-planning.report.shared.js");
    const { deriveOpenPoPeriods } = await import("@erp/shared/forecast/rm/open-po-periods");
    const query = await applyRecommendationSettings(prisma, { ...request.query, start_month: request.query?.start_month ?? request.query?.month, start_year: request.query?.start_year ?? request.query?.year });
    const recommendation = query.group !== undefined;
    return prisma.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        // N5: the one settings read of the report; the rows and the metadata below both use it.
        const settings = await tx.forecastSetting.findUnique({ where: { id: 1 } });
        const result = await getForecastRm(tx, query, { selected: request.scope === "SELECTED" ? request.selected_ids : undefined, maxRows: 50_000, safetySettings: toForecastSafetySettings(settings) });
        const now = new Date();
        const anchor = { year: query.start_year ?? now.getUTCFullYear(), month: query.start_month ?? now.getUTCMonth() + 1 };
        const periods = Array.from({ length: query.horizon ?? 4 }, (_, i) => { const date = new Date(Date.UTC(anchor.year, anchor.month - 1 + i, 1)); return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 }; });
        // The months the screen shows (display filter of Forecast FG), else the months of Forecast Settings.
        const historyMonths = query.sales_history_view ?? settings?.sales_history_months ?? 3;
        const history_periods = Array.from({ length: historyMonths }, (_, i) => { const date = new Date(Date.UTC(anchor.year, anchor.month - 1 - historyMonths + i, 1)); return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 }; });
        const po_periods = deriveOpenPoPeriods(result.items.map(row => row.open_po_monthly), anchor, query.po_months ?? 3);
        const keys = (request.columns ?? (recommendation ? DEFAULT_RM_PLANNING_COLUMNS : ["sku", "name", "sales-history", "forecast-values", "total_forecast", "safety_stock", "total_demand", "current_stock", "need_produce"])).flatMap(key => key === "forecast-values" ? periods.map(p => `forecast-values:${p.year}:${p.month}`) : key === "sales-history" ? history_periods.map(p => `sales-history:${p.year}:${p.month}`) : key === "open_po_monthly" ? po_periods.map(p => `open_po_monthly:${p.year}:${p.month}`) : [key]);
        if (!keys.length || new Set(keys).size !== keys.length) throw new BadRequestError("Pilih minimal satu kolom laporan tanpa duplikasi.");
        const available = new Set([...periods.map(p => `forecast-values:${p.year}:${p.month}`), ...history_periods.map(p => `sales-history:${p.year}:${p.month}`), ...po_periods.map(p => `open_po_monthly:${p.year}:${p.month}`)]);
        if (keys.some(key => key.includes(":") && !available.has(key))) throw new BadRequestError("Kolom periode tidak tersedia.");
        const needs = result.items.map(row => { const month = row.monthly_data.find(p => p.year === anchor.year && p.month === anchor.month); return recommendation ? row.need_produce : month ? (month.final_forecast ?? month.base_forecast) - row.current_stock : row.need_produce; });
        const showModel = !query.is_others && canShowForecastModel(settings);
        const rows = result.items.map((row, index) => Object.fromEntries(keys.map(key => {
            if (key === "model_used") {
                const model = showModel && (!recommendation || row.planning?.source === "RM_ENGINE")
                    ? resolveForecastModel(row.monthly_data)
                    : null;
                return [key, model];
            }
            if (key.includes(":")) {
                const [macro, year, month] = key.split(":"); const p = { year: Number(year), month: Number(month) };
                const value = macro === "sales-history" ? row.sales_history.find(m => m.year === p.year && m.month === p.month)?.actual_sales ?? null : macro === "open_po_monthly" ? row.open_po_monthly.find(m => m.year === p.year && m.month === p.month)?.quantity ?? 0 : recommendation ? row.planning?.monthly.find(m => m.year === p.year && m.month === p.month)?.effective_need ?? null : (() => { const m = row.monthly_data.find(m => m.year === p.year && m.month === p.month); return m?.final_forecast ?? m?.base_forecast ?? null; })();
                return [key, value];
            }
            if (key === "need_produce") { const value = needs[index] ?? 0; return [key, value > 0 ? `Pembelian ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(value))}` : value < 0 ? `Sisa ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(Math.abs(value)))}` : "0"]; }
            if (key === "workorder") return [key, row.work_order_status && row.work_order_quantity !== null ? `${row.work_order_status}: ${row.work_order_quantity}` : "—"];
            if (key === "safety_stock") return [key, row.planning?.safety_stock ?? row.safety_stock];
            if (key === "total_need") return [key, recommendation ? row.planning?.total_need ?? row.total_need : row.total_need];
            if (key === "recommendation") return [key, recommendation ? row.planning?.recommendation_quantity ?? row.recommendation_quantity : row.recommendation_quantity];
            if (key === "recommendation_correction") return [key, recommendation ? row.recommendation_correction?.quantity ?? "—" : "—"];
            return [key, singleValue(key, row)];
        })));
        return ResponseForecastRmPrintReportSchema.parse({ title: query.group === "FFO" ? "Rekomendasi FFO" : query.group === "FP_IMPORT" ? "Rekomendasi FP Import" : query.group === "FP_LOCAL" ? "Rekomendasi FP Local" : query.group === "TESTER" ? "Rekomendasi Kertas Tester" : "Master RM", columns: keys.map(key => ({ key, label: reportColumnLabel(key, recommendation) })), rows, total: rows.length, periods, history_periods, po_periods, group: query.group, visibility: query.visibility === "ALL" ? undefined : query.visibility, source_modes: [...new Set(result.items.flatMap(row => row.planning ? [row.planning.source] : []))], presentation: result.items.map((row,index) => ({ sku: row.sku, effective_horizon: recommendation ? row.planning?.effective_horizon ?? row.total_need_horizon_effective : row.total_need_horizon_effective, need_purchase_sign: (needs[index] ?? 0) > 0 ? "positive" : (needs[index] ?? 0) < 0 ? "negative" : "zero", forecast_cells: (() => {
            let cumulative = 0n;
            const hundredths = (value: number) => BigInt(value.toFixed(2).replace(".", ""));
            return periods.map((period,i) => {
                const need = row.planning?.monthly.find(m => m.year === period.year && m.month === period.month);
                if (need) cumulative += hundredths(need.effective_need);
                return { ...period, in_horizon: i < (recommendation ? row.planning?.effective_horizon ?? row.total_need_horizon_effective : row.total_need_horizon_effective), manual_override: need !== undefined && need.override_need !== null, allocation_shortage: need !== undefined && cumulative > hundredths(row.net_stock) };
            });
        })() })) });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
};
export const reportCsv = async (request: import("@erp/shared/forecast/rm/rm-forecast.schema").RequestForecastRmReportDTO): Promise<Buffer> => {
    const data = await reportRows(request);
    const escape = (value: import("@erp/shared/report/report.schema").ReportCellDTO) => { const raw = value === null ? "" : String(value); const text = typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@]/.test(raw) ? `'${raw}` : raw; return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; };
    return Buffer.from(`\uFEFF${[data.columns.map(c => escape(c.label)).join(","), ...data.rows.map(row => data.columns.map(c => escape(row[c.key] ?? null)).join(","))].join("\r\n")}\r\n`, "utf8");
};
