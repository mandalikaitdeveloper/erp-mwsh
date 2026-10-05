/**
 * `fg.json` stores EDAR, ACUAN and Safety as legacy fractions (0.6 = 60%).
 * Flam stores percentage points (0–200). Convert once at the seed boundary so
 * the rest of the app never sees the fraction scale.
 */
import { FORECAST_ELIGIBLE_FG_STATUSES } from "../../src/modules/application/forecast/internal/forecast.types.shared.js";

const round2 = (value: number): number => Math.round(value * 100) / 100;

export const toPercentagePoints = (value: number): number => round2(value * 100);

export const toNullablePercentagePoints = (
    value: number | null,
): number | null => (value === null ? null : toPercentagePoints(value));

/**
 * Non-forecast-eligible FGs receive no forecast, so their EDAR must be 0 to
 * keep each eligible role's EDAR totalling 100%.
 */
export const resolveSeedEdar = (value: number, status: string): number =>
    (FORECAST_ELIGIBLE_FG_STATUSES as readonly string[]).includes(status)
        ? toPercentagePoints(value)
        : 0;
