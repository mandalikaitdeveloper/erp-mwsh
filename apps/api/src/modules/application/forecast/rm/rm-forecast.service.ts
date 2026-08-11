import prisma from "../../../../config/prisma.js";
import type {
    RequestForecastRmDTO,
    QueryForecastRmDTO,
    ResponseForecastRmDTO,
    ResponseForecastRmRunDTO,
    ResponseForecastRmResetDTO,
    ResponseForecastRmCountDTO,
    ResponseForecastRmMutationDTO,
    ResponseForecastRmWorkOrderDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { PaginatedResponse } from "../../../../types/index.js";
import { runRmForecast } from "./internal/rm-forecast.run.shared.js";
import {
    getForecastRm,
    getForecastRmDetail,
} from "./internal/rm-forecast.read.shared.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    finalizeForecastRmPeriod,
    upsertTotalNeedHorizonRm,
} from "./internal/rm-forecast.mutation.shared.js";
import {
    deleteForecastRmByPeriod,
    resetForecastRmByRm,
    bulkResetForecastRm,
} from "./internal/rm-forecast.reset.shared.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError } from "../../../../lib/prisma-errors.js";

const DEFAULT_FORECAST_HORIZON = 4;

export const run = async (
    body: Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>,
    actorEmail: string,
): Promise<ResponseForecastRmRunDTO> => runRmForecast(prisma, body, actorEmail);

export const get = async (
    query: QueryForecastRmDTO,
): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> =>
    getForecastRm(prisma, query);

export const detail = async (
    rm_slug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastRmDTO> =>
    getForecastRmDetail(prisma, rm_slug, month, year, horizon);

export const updateManual = async (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
        Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    updateManualRmForecast(prisma, body, actorEmail);

export const upsertSafetyRatio = async (
    body: Required<
        Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">
    >,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    updateSafetyRatioRm(prisma, body, actorEmail);

export const finalize = async (
    data: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> =>
    finalizeForecastRmPeriod(prisma, data, actorEmail);

export const deleteByPeriod = async (
    data: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    deleteForecastRmByPeriod(prisma, data, actorEmail);

export const resetByRm = async (
    rm_slug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    resetForecastRmByRm(prisma, rm_slug, month, year, actorEmail);

export const bulkReset = async (
    rm_slugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    bulkResetForecastRm(prisma, rm_slugs, month, year, actorEmail);

export const upsertTotalNeedHorizon = async (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "total_need_horizon">>,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    upsertTotalNeedHorizonRm(prisma, body, actorEmail);

type WorkOrderKey = { rm_slug: string; month: number; year: number };
type WorkOrderSaveInput = WorkOrderKey & { work_order_quantity: number };

const findWorkOrderRm = async (rm_slug: string): Promise<{ id: string }> => {
    const rm = await prisma.rawMaterial.findFirst({
        where: { slug: rm_slug, deleted_at: null, is_others: false },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan");
    return rm;
};

const mapWorkOrder = (row: { status: "DRAFT" | "APPROVED"; quantity: { toNumber(): number } }): ResponseForecastRmWorkOrderDTO => ({
    status: row.status,
    quantity: row.quantity.toNumber(),
});

export const saveWorkOrder = async (
    body: WorkOrderSaveInput,
    actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    const rm = await findWorkOrderRm(body.rm_slug);
    const [row] = await prisma.$queryRaw<
        Array<{ status: "DRAFT" | "APPROVED"; quantity: { toNumber(): number } }>
    >`
        INSERT INTO "rm_work_orders" (
            rm_id, month, year, quantity, status, created_by, updated_by, created_at, updated_at
        ) VALUES (
            ${rm.id}, ${body.month}, ${body.year}, ${body.work_order_quantity},
            'DRAFT'::"RMWorkOrderStatus", ${actorEmail}, ${actorEmail}, now(), now()
        )
        ON CONFLICT (rm_id, month, year) DO UPDATE SET
            quantity = EXCLUDED.quantity,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()
        WHERE "rm_work_orders".status = 'DRAFT'
        RETURNING status, quantity
    `;
    if (!row) {
        throw new BadRequestError("Workorder APPROVED harus direset sebelum diubah");
    }
    return mapWorkOrder(row);
};

export const approveWorkOrder = async (
    body: WorkOrderKey,
    actorEmail: string,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    const rm = await findWorkOrderRm(body.rm_slug);
    const row = await prisma.rMWorkOrder.update({
        where: { rm_id_month_year: { rm_id: rm.id, month: body.month, year: body.year } },
        data: { status: "APPROVED", approved_by: actorEmail, approved_at: new Date(), updated_by: actorEmail },
    }).catch((err: unknown) => {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Workorder tidak ditemukan");
        throw err;
    });
    return mapWorkOrder(row);
};

export const resetWorkOrder = async (
    rm_slug: string,
    month: number,
    year: number,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    const rm = await findWorkOrderRm(rm_slug);
    const row = await prisma.rMWorkOrder.delete({
        where: { rm_id_month_year: { rm_id: rm.id, month, year } },
    }).catch((err: unknown) => {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Workorder tidak ditemukan");
        throw err;
    });
    return mapWorkOrder(row);
};
