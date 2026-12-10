import { Prisma } from "@prisma/client";

const ZERO = new Prisma.Decimal(0);
/** Final need scale (BR5): the anchor quantity scale, DECIMAL(24,8). The response also shows the equivalent FG at it. */
export const NEED_DECIMALS = 8;
/** Money scale of the loss values. */
const VALUE_DECIMALS = 2;
/** Unit price scale of `supplier_materials.unit_price`. */
const PRICE_DECIMALS = 4;

export type DiscontinueRecipeLine = {
    rm_id: string;
    quantity: Prisma.Decimal;
    use_size_calc: boolean;
    /** FG size; null when the FG has none. */
    fg_size: number | null;
    /** `stock_per_anchor_unit` when the RM is the ANCHOR item of an anchor group, else null. */
    stock_per_anchor_unit: Prisma.Decimal | null;
};

/**
 * BR2: effective recipe quantity per RM of one FG. A line counts quantity × (FG size when
 * `use_size_calc`, else 1) × (`stock_per_anchor_unit` for an anchor-group ANCHOR RM, else 1).
 * A size line of an FG without a size counts 0, as the General BOM does. Lines of one RM are summed.
 */
export const effectiveQuantityByRm = (lines: DiscontinueRecipeLine[]): Map<string, Prisma.Decimal> => {
    const result = new Map<string, Prisma.Decimal>();
    for (const line of lines) {
        const size = line.use_size_calc ? new Prisma.Decimal(line.fg_size ?? 0) : new Prisma.Decimal(1);
        const effective = line.quantity.mul(size).mul(line.stock_per_anchor_unit ?? 1);
        result.set(line.rm_id, (result.get(line.rm_id) ?? ZERO).add(effective));
    }
    return result;
};

export type AnchorNeeds = { valid: boolean; equivalentFg: Prisma.Decimal; needs: Map<string, Prisma.Decimal> };

/**
 * BR5: equivalent FG = anchor quantity ÷ effective quantity of the anchor RM; need per RM =
 * equivalent FG × its effective quantity. The need multiplies before it divides and rounds once.
 * The equivalent FG keeps full precision; only the response rounds it.
 * No anchor, or an anchor RM that is not a counted recipe RM with effective quantity > 0, is invalid.
 */
export const computeAnchorNeeds = (
    anchor: { rm_id: string; quantity: Prisma.Decimal } | null,
    effective: Map<string, Prisma.Decimal>,
): AnchorNeeds => {
    const anchorEffective = anchor ? effective.get(anchor.rm_id) : undefined;
    if (!anchor || !anchorEffective || anchorEffective.lte(0)) {
        return { valid: false, equivalentFg: ZERO, needs: new Map([...effective.keys()].map((rmId) => [rmId, ZERO])) };
    }
    const needs = new Map([...effective].map(([rmId, quantity]) => [
        rmId,
        anchor.quantity.mul(quantity).div(anchorEffective).toDecimalPlaces(NEED_DECIMALS, Prisma.Decimal.ROUND_HALF_UP),
    ]));
    return {
        valid: true,
        equivalentFg: anchor.quantity.div(anchorEffective),
        needs,
    };
};

export type DiscontinueLossValues = {
    stock: number;
    open_po: number;
    in_qc: number;
    need: number;
    need_to_buy: number;
    remaining: number;
    unit_price: number | null;
    remaining_value: number | null;
    purchase_value: number | null;
};

const value = (quantity: Prisma.Decimal, unitPrice: Prisma.Decimal | null): number | null =>
    unitPrice === null ? null : quantity.mul(unitPrice).toDecimalPlaces(VALUE_DECIMALS, Prisma.Decimal.ROUND_HALF_UP).toNumber();

/**
 * BR6, BR8: one loss row. Negative stock, Di QC, or Open PO counts as 0; a missing price gives null values (BR7).
 * Supply = stock + Di QC + Open PO (BR8, A3): the goods in QC become stock, so they also count in `remaining`.
 */
export const computeLossRow = (input: { stock: number; openPo: number; inQc: number; need: Prisma.Decimal; unitPrice: Prisma.Decimal | null }): DiscontinueLossValues => {
    const stock = Prisma.Decimal.max(0, input.stock);
    const openPo = Prisma.Decimal.max(0, input.openPo);
    const inQc = Prisma.Decimal.max(0, input.inQc);
    const needToBuy = Prisma.Decimal.max(0, input.need.sub(stock).sub(inQc).sub(openPo));
    const remaining = Prisma.Decimal.max(0, stock.add(inQc).sub(input.need));
    return {
        stock: stock.toNumber(),
        open_po: openPo.toNumber(),
        in_qc: inQc.toNumber(),
        need: input.need.toNumber(),
        need_to_buy: needToBuy.toNumber(),
        remaining: remaining.toNumber(),
        unit_price: input.unitPrice?.toNumber() ?? null,
        remaining_value: value(remaining, input.unitPrice),
        purchase_value: value(needToBuy, input.unitPrice),
    };
};

/** BR6 totals: the sum of the row values; a row without a price counts in `missing_prices`. */
export const sumLoss = (rows: DiscontinueLossValues[]): { remaining_value: number; purchase_value: number; missing_prices: number } => ({
    remaining_value: rows.reduce((total, row) => total.add(row.remaining_value ?? 0), ZERO).toNumber(),
    purchase_value: rows.reduce((total, row) => total.add(row.purchase_value ?? 0), ZERO).toNumber(),
    missing_prices: rows.filter((row) => row.unit_price === null).length,
});

/** Work Order quantity scale, DECIMAL(18,2). */
const WORK_ORDER_DECIMALS = 2;

/**
 * BR8: recommendation = max(0, total need − stock − Di QC − Open PO), rounded half-up to the Work Order scale.
 * Negative supply counts as 0.
 */
export const recommendationOf = (totalNeed: Prisma.Decimal, stock: number, inQc: number, openPo: number): Prisma.Decimal =>
    Prisma.Decimal.max(0, totalNeed.sub(Math.max(0, stock)).sub(Math.max(0, inQc)).sub(Math.max(0, openPo)))
        .toDecimalPlaces(WORK_ORDER_DECIMALS, Prisma.Decimal.ROUND_HALF_UP);

export type DiscontinueRates ={ usd_sell: Prisma.Decimal; cny_sell: Prisma.Decimal; eur_sell: Prisma.Decimal; jpy_sell: Prisma.Decimal | null };

/** BR7: the supplier unit price in IDR; a foreign currency without a valid snapshot has no price (N4). */
export const priceInIdr = (
    unitPrice: Prisma.Decimal,
    currency: "IDR" | "USD" | "CNY" | "EUR" | "JPY",
    rates: DiscontinueRates | null,
): Prisma.Decimal | null => {
    if (currency === "IDR") return unitPrice;
    if (!rates) return null;
    const rate = { USD: rates.usd_sell, CNY: rates.cny_sell, EUR: rates.eur_sell, JPY: rates.jpy_sell }[currency];
    return rate ? unitPrice.mul(rate).toDecimalPlaces(PRICE_DECIMALS, Prisma.Decimal.ROUND_HALF_UP) : null;
};
