/**
 * Pure-math percentage forecast engine for Finish Goods (no Prisma, no HTTP).
 *
 * Gross demand is built from explicit Forecast Group roles: Main Bottles and
 * Vials each use their own pool of historical averages grown by the monthly
 * percentage, Atomizers receive the grown Main Bottle pool, and Singles grow
 * on their own. Opening stock is then allocated month by month to produce the
 * operational read projection. Both persisted forecast fields stay gross;
 * stock never feeds back
 * into a pool.
 */
import { getTrend, type ForecastTrend } from "../../../lib/planning/forecast.formula.utils.js";
import { allocateStock } from "../../../lib/planning/forecast.stock-allocation.utils.js";

export type PercentageRole = "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE";

export type PercentageSkipReason =
    | "GROWTH_NOT_CONFIGURED"
    | "NO_SALES_HISTORY"
    | "NO_FORECAST_ROLE"
    | "NO_POOL_SOURCE";

export type PercentageMember = {
    item_id: string;
    /** Stored group role. `null` means the role is not configured yet. */
    role: PercentageRole | null;
    /** Percentage points, e.g. 60 for 60%. */
    edar: number;
    /** Historical average over the configured window. */
    avg: number;
    opening_stock: number;
    /** Percentage points. */
    safety_percentage: number;
    z_value: number;
    lead_time: number | null;
};

export type PercentageGroup = {
    /** `null` marks an ungrouped FG, which behaves as Single. */
    group_id: string | null;
    members: PercentageMember[];
};

export type PercentagePeriod = { month: number; year: number };

export type PercentageEngineInput = {
    groups: PercentageGroup[];
    periods: PercentagePeriod[];
    /** Percentage points per period; `null` marks a missing growth record. */
    growth: Array<number | null>;
    safety_window_months: number;
};

export type PercentageForecastRow = {
    item_id: string;
    month: number;
    year: number;
    base_forecast: number;
    final_forecast: number;
    trend: ForecastTrend;
    is_actionable: boolean;
    need_produce: number;
};

export type PercentageSafetyRow = {
    item_id: string;
    month: number;
    year: number;
    avg_forecast: number;
    total_forecast: number;
    safety_stock_quantity: number;
};

export type PercentageEngineResult = {
    rows: PercentageForecastRow[];
    safety: PercentageSafetyRow[];
    skipped: Array<{ item_id: string; reason: PercentageSkipReason }>;
};

const effectiveRole = (
    groupId: string | null,
    role: PercentageRole | null,
): PercentageRole | null => (groupId === null ? "SINGLE" : role);

const leadingHorizon = (
    periods: PercentagePeriod[],
    growth: Array<number | null>,
): number => {
    let horizon = 0;
    for (let i = 0; i < periods.length; i++) {
        const value = growth[i];
        if (value === null || value === undefined || !Number.isFinite(value)) break;
        horizon++;
    }
    return horizon;
};

const startingValue = (role: PercentageRole, member: PercentageMember, poolMb: number, poolV: number): number => {
    switch (role) {
        case "MAIN_BOTTLE":
        case "ATOMIZER":
            return poolMb;
        case "VIAL":
            return poolV;
        case "SINGLE":
            return member.avg;
    }
};

export function runPercentageEngine(
    input: PercentageEngineInput,
): PercentageEngineResult {
    const { groups, periods, growth, safety_window_months } = input;
    const rows: PercentageForecastRow[] = [];
    const safetyRows: PercentageSafetyRow[] = [];
    const skipped: PercentageEngineResult["skipped"] = [];

    const horizon = leadingHorizon(periods, growth);
    if (horizon === 0) {
        for (const group of groups) {
            for (const member of group.members) {
                skipped.push({ item_id: member.item_id, reason: "GROWTH_NOT_CONFIGURED" });
            }
        }
        return { rows, safety: safetyRows, skipped };
    }

    const window = Math.max(1, Math.floor(safety_window_months));

    for (const group of groups) {
        const members = group.members.map((member) => ({
            member,
            role: effectiveRole(group.group_id, member.role),
        }));

        const mains = members.filter((entry) => entry.role === "MAIN_BOTTLE");
        const vials = members.filter((entry) => entry.role === "VIAL");
        const poolMbStart = mains.reduce((sum, entry) => sum + entry.member.avg, 0);
        const poolVStart = vials.reduce((sum, entry) => sum + entry.member.avg, 0);
        const hasMain = mains.length > 0;

        // Decide once per member whether it participates at all.
        const active: Array<{ member: PercentageMember; role: PercentageRole }> = [];
        for (const entry of members) {
            const { member, role } = entry;
            if (role === null) {
                skipped.push({ item_id: member.item_id, reason: "NO_FORECAST_ROLE" });
                continue;
            }
            if (role === "SINGLE" && member.avg <= 0) {
                skipped.push({ item_id: member.item_id, reason: "NO_SALES_HISTORY" });
                continue;
            }
            if ((role === "MAIN_BOTTLE" || role === "VIAL") && startingValue(role, member, poolMbStart, poolVStart) <= 0) {
                skipped.push({ item_id: member.item_id, reason: "NO_SALES_HISTORY" });
                continue;
            }
            if (role === "ATOMIZER") {
                if (!hasMain) {
                    skipped.push({ item_id: member.item_id, reason: "NO_POOL_SOURCE" });
                    continue;
                }
                if (poolMbStart <= 0) {
                    skipped.push({ item_id: member.item_id, reason: "NO_SALES_HISTORY" });
                    continue;
                }
            }
            active.push({ member, role });
        }

        // Gross series per active member, chained on gross pools only.
        const grossByItem = new Map<string, number[]>();
        let poolMb = poolMbStart;
        let poolV = poolVStart;
        const singleValue = new Map(active.filter((e) => e.role === "SINGLE").map((e) => [e.member.item_id, e.member.avg]));
        for (let i = 0; i < horizon; i++) {
            const factor = 1 + Number(growth[i]) / 100;
            poolMb *= factor;
            poolV *= factor;
            for (const entry of active) {
                const { member, role } = entry;
                let gross: number;
                switch (role) {
                    case "MAIN_BOTTLE":
                        gross = (poolMb * member.edar) / 100;
                        break;
                    case "VIAL":
                        gross = (poolV * member.edar) / 100;
                        break;
                    case "ATOMIZER":
                        gross = poolMb;
                        break;
                    case "SINGLE": {
                        const next = (singleValue.get(member.item_id) ?? member.avg) * factor;
                        singleValue.set(member.item_id, next);
                        gross = next;
                        break;
                    }
                }
                const series = grossByItem.get(member.item_id) ?? [];
                series.push(gross);
                grossByItem.set(member.item_id, series);
            }
        }

        for (const entry of active) {
            const { member } = entry;
            const series = grossByItem.get(member.item_id) ?? [];
            const allocation = allocateStock(
                series,
                member.opening_stock,
                periods.slice(0, horizon),
            );

            for (let i = 0; i < horizon; i++) {
                const period = periods[i]!;
                const gross = series[i]!;
                const previous = i === 0 ? member.avg : series[i - 1]!;
                const isActionable = i === 0;
                rows.push({
                    item_id: member.item_id,
                    month: period.month,
                    year: period.year,
                    base_forecast: gross,
                    // Persisted value is gross; operational allocation is
                    // projected at read time, matching the legacy GET path.
                    final_forecast: gross,
                    trend: getTrend(gross, previous),
                    is_actionable: isActionable,
                    need_produce: isActionable ? allocation.needProduce : 0,
                });

                // FC Safety averages gross demand: opening stock covers demand, not the safety buffer.
                const tail = series.slice(i, i + window);
                const totalForecast = tail.reduce((sum, value) => sum + value, 0);
                const avgForecast = totalForecast / tail.length;
                safetyRows.push({
                    item_id: member.item_id,
                    month: period.month,
                    year: period.year,
                    avg_forecast: avgForecast,
                    total_forecast: totalForecast,
                    safety_stock_quantity: (avgForecast * member.safety_percentage) / 100,
                });
            }
        }
    }

    return { rows, safety: safetyRows, skipped };
}
