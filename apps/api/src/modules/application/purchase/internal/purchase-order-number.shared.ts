import { Prisma } from "@prisma/client";
import { buildPurchaseOrderNumber, type PurchaseOrderNumberSeriesDTO } from "@erp/shared/purchase/po/po-number-series";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { env } from "../../../../config/env.js";
import { ConflictError } from "../../../../lib/errors.js";
import { derivePurchaseOrderCategory, type PurchaseOrderSupplierCategory } from "./purchase-order.shared.js";

/** BR5, BR6: an automatic sequence value runs from 1 to 999 (3 digits). */
const PURCHASE_ORDER_NUMBER_SEQUENCE_MAX = 999;

/**
 * BR2, BR7, BR8 (flow.md → Number series of a PO): the series of a PO from its supplier and the
 * deployment configuration. `IMPORT` is `POI` and `LOCAL` is `POL`, both in the general format;
 * `FRAGRANCE` is the configured fragrance prefix in the fragrance format. Null: a `FRAGRANCE` PO on a
 * deployment without a fragrance prefix. The prefix is read when a number is given (ASSUMPTION A3).
 */
export function purchaseOrderNumberSeries(supplier: PurchaseOrderSupplierCategory): PurchaseOrderNumberSeriesDTO | null {
    const category = derivePurchaseOrderCategory(supplier);
    if (category === "IMPORT") return { prefix: "POI", format: "GENERAL" };
    if (category === "LOCAL") return { prefix: "POL", format: "GENERAL" };
    const prefix = env.PURCHASE_FRAGRANCE_PO_PREFIX;
    return prefix === "" ? null : { prefix, format: "FRAGRANCE" };
}

/**
 * BR3, BR4: the sequence period of a series on a PO date, read by its UTC parts like a `DATE` column:
 * `YYYYMMDD` in the general format, `YYYY` in the fragrance format. The series key of the registry
 * is `<prefix>:<period>` (data.md → Number grammar).
 */
function purchaseOrderNumberPeriodKey(series: PurchaseOrderNumberSeriesDTO, poDate: Date): string {
    const day = poDate.toISOString().slice(0, 10);
    return series.format === "GENERAL" ? day.replaceAll("-", "") : day.slice(0, 4);
}

/** BR8 (api.md → Error cases): a `FRAGRANCE` PO needs a number, and the deployment has no fragrance prefix. */
const fragrancePrefixNotSetError = (): ConflictError =>
    new ConflictError("Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem.", PURCHASE_ORDER_ERROR_CODE.PURCHASE_FRAGRANCE_PREFIX_NOT_SET);

/** BR6 (api.md → Error cases): no free value from the last automatic value plus 1 to 999. */
const numberExhaustedError = (series: PurchaseOrderNumberSeriesDTO): ConflictError =>
    new ConflictError(
        series.format === "GENERAL"
            ? "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain."
            : "Urutan nomor PO fragrance tahun ini sudah habis (maksimal 999). Hubungi administrator sistem.",
        PURCHASE_ORDER_ERROR_CODE.PURCHASE_ORDER_NUMBER_EXHAUSTED,
    );

/**
 * api.md → Error cases: an automatic number that hits the registry guard. Only a direct SQL writer that
 * skips the sequence lock can cause it, so the 409 names no field; a retry takes the next value.
 */
export const automaticNumberTakenError = (): ConflictError =>
    new ConflictError("Nomor PO sudah dipakai", PURCHASE_ORDER_ERROR_CODE.PURCHASE_ORDER_NUMBER_TAKEN);

/**
 * flow.md → Allocation of an automatic number (BR5, BR6, D13, D14). Creates the sequence row of the
 * series when it is missing (`ON CONFLICT DO NOTHING`), locks it, then takes in one query the lowest
 * value from `last_value + 1` to 999 that no registry row of the series key holds, current or retired.
 * A legacy suffix number holds its base value, because the registry stores its series. The search runs
 * after the lock as its own statement, so it sees every number that a writer committed while this one
 * waited. The sequence row is the last row lock of the number write (data.md → Locks): the caller then
 * writes `po_number`, and the registry triggers check it. It changes no PO status. A 409 rolls back the
 * whole transaction of the caller, the sequence row included.
 */
export async function allocatePurchaseOrderNumber(
    tx: Prisma.TransactionClient,
    series: PurchaseOrderNumberSeriesDTO | null,
    poDate: Date,
): Promise<string> {
    if (series === null) throw fragrancePrefixNotSetError();
    const periodKey = purchaseOrderNumberPeriodKey(series, poDate);
    await tx.$executeRaw(Prisma.sql`
        INSERT INTO "purchase_order_number_sequences" (prefix, period_key, last_value, updated_at)
        VALUES (${series.prefix}, ${periodKey}, 0, NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (prefix, period_key) DO NOTHING
    `);
    const [locked] = await tx.$queryRaw<Array<{ last_value: number }>>(Prisma.sql`
        SELECT last_value
        FROM "purchase_order_number_sequences"
        WHERE prefix = ${series.prefix} AND period_key = ${periodKey}
        FOR UPDATE
    `);
    // The insert above makes the row exist; without it the update below fails (P2025), never a silent 0.
    const lastValue = locked?.last_value ?? 0;
    const [free] = await tx.$queryRaw<Array<{ value: number | null }>>(Prisma.sql`
        SELECT MIN(candidate)::int AS value
        FROM generate_series(${lastValue + 1}::int, ${PURCHASE_ORDER_NUMBER_SEQUENCE_MAX}::int) AS candidate
        WHERE NOT EXISTS (
            SELECT 1
            FROM "purchase_order_numbers" registry
            WHERE registry.series_key = ${`${series.prefix}:${periodKey}`}
              AND registry.series_value = candidate
        )
    `);
    const value = free?.value ?? null;
    if (value === null) throw numberExhaustedError(series);
    await tx.purchaseOrderNumberSequence.update({
        where: { prefix_period_key: { prefix: series.prefix, period_key: periodKey } },
        data: { last_value: value },
    });
    return buildPurchaseOrderNumber(series, poDate, value);
}
