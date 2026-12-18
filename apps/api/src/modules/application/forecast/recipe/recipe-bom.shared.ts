import { Prisma } from "@prisma/client";
import type { ForecastReadDb } from "../internal/forecast.db.shared.js";
import type { ForecastRow } from "../internal/forecast.mapper.utils.js";
import {
  loadForecastSafetySettings,
  type ForecastSafetySettings,
} from "../internal/forecast.safety-scope.shared.js";
import { FORECAST_ELIGIBLE_FG_STATUSES } from "../internal/forecast.types.shared.js";
import { bomDecimalToNumber } from "../../../../lib/planning/recipe-bom.utils.js";
import type { BomFgProjection, BomProjectionMonth } from "../../../../lib/planning/recipe-bom.utils.js";

export type BomPeriod = { start_month: number; start_year: number; horizon: number };

export type BomFgProjectionEntry = {
  size: number | null;
  projection: BomFgProjection;
  /** Source and window of `projection.safety_stock` on this read; the screens build their help text from it. */
  safety: Pick<BomSafetyMode, "source" | "windowMonths">;
  /**
   * Only for an FG in `pairedGrossFgIds` (paired-fg-stock PS4a): the gross forecast clamped at 0, from the same
   * projection as `projection.forecast`, so both carry the same safety addition and share `projection.safety_stock`.
   */
  grossForecast?: BomProjectionMonth[];
};

/** Source of the BOM safety line, chosen by `forecast_settings.fg_forecast_active`. */
export type BomSafetyMode = {
  /** FORECAST: FC Safety of Forecast FG, or the Model safety of `resolveModelSafety`. AVG_SALES: mean issuance of `windowMonths` × FG safety percentage. */
  source: "FORECAST" | "AVG_SALES";
  windowMonths: number;
};

/** The BOM safety mode follows from the settings read of the safety context (flow → One safety context). */
export const deriveBomSafetyMode = (settings: Pick<ForecastSafetySettings, "fgForecastActive" | "safetyWindowMonths">): BomSafetyMode => ({
  source: settings.fgForecastActive ? "FORECAST" : "AVG_SALES",
  windowMonths: settings.safetyWindowMonths,
});

export const loadBomSafetyMode = async (db: Pick<ForecastReadDb, "forecastSetting">): Promise<BomSafetyMode> =>
  deriveBomSafetyMode(await loadForecastSafetySettings(db));

// BOM and RM planning count the same FG statuses as Forecast FG. NEW_LAUNCHING stays out until Prodev.
export const BOM_ELIGIBLE_FG_STATUSES = FORECAST_ELIGIBLE_FG_STATUSES;

export type FcSafetyRow = { safety_stock_quantity: Prisma.Decimal; safety_stock_ratio: Prisma.Decimal; additional_ratio: Prisma.Decimal };

/**
 * D07: S and the M1 read need up to 38 significant digits for the column ranges (Base, Final, and % sistem
 * Decimal(18, 2), % manual Decimal(7, 2)). The global Prisma.Decimal keeps 20 and rounds
 * 9,007,199,254,740,991.499954 to …991.5. This clone keeps every digit; the global setting stays.
 */
const PreciseDecimal = Prisma.Decimal.clone({ precision: 40 });

/**
 * rm-model-safety BR2–BR4 for a Model M1 row. On the first month of its run, the safety part
 * S = max(0, Base M1 × (% sistem + % manual) ÷ 100) leaves M1 and becomes the safety line. A later
 * month keeps M1 and takes the Safety FC. No `fg_safety_stocks` row gives S = 0 and a line of 0.
 * S stays a Decimal (D07); the line rounds half up as its own step and passes the BOM guard (BR11)
 * before any number conversion.
 */
export const resolveModelSafety = (m1Row: ForecastRow, safetyRow: FcSafetyRow | undefined): { m1Read: number; safetyLine: number } => {
  const zero = new PreciseDecimal(0);
  const safetyPart = m1Row.is_actionable && safetyRow
    ? PreciseDecimal.max(zero, new PreciseDecimal(m1Row.base_forecast).mul(new PreciseDecimal(safetyRow.safety_stock_ratio).add(safetyRow.additional_ratio)).div(100))
    : zero;
  const line = m1Row.is_actionable ? safetyPart : new PreciseDecimal(safetyRow?.safety_stock_quantity ?? zero);
  const safetyLine = bomDecimalToNumber(line.toDecimalPlaces(0, PreciseDecimal.ROUND_HALF_UP));
  const m1Read = PreciseDecimal.max(zero, new PreciseDecimal(m1Row.final_forecast).sub(safetyPart)).toNumber();
  return { m1Read, safetyLine };
};
