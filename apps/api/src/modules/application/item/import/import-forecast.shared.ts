import type { ItemImportRecord } from "./import.schema.js";

// S8 BR12: the forecast cells of an FG item import row. The preview and the worker apply the same row rules.
// The import sets the group, z value, lead time, and safety %; it never sets the role (no column).

export const FORECAST_DENIED_MESSAGE = "Tidak punya izin mengubah forecast.";
export const FORECAST_GROUP_UNKNOWN_MESSAGE = "Grup forecast tidak ditemukan.";
export const FORECAST_OTHER_GROUP_MESSAGE = "Item sudah berada di grup lain.";
export const FORECAST_NOT_ELIGIBLE_MESSAGE = "Hanya item FG berstatus ACTIVE yang dapat menjadi anggota grup.";

type FgRowForecastCells = {
    "FORECAST GROUP"?: string | undefined;
    "Z VALUE"?: number | undefined;
    "FORECAST LEAD TIME"?: number | undefined;
    SAFETY?: number | undefined;
};

/** The forecast part of a valid FG row; null when the row fills none of the four cells (the row then changes no forecast value). */
export const forecastOf = (data: FgRowForecastCells): ItemImportRecord["forecast"] => {
    const name = data["FORECAST GROUP"];
    const z = data["Z VALUE"];
    const lead = data["FORECAST LEAD TIME"];
    const safety = data.SAFETY;
    if (name === undefined && z === undefined && lead === undefined && safety === undefined) return null;
    return { group_name: name ?? null, group_id: null, z_value: z ?? null, lead_time: lead ?? null, safety_percentage: safety ?? null };
};

/**
 * The row error of the forecast cells, or null. `groupId` is the live group of the name (undefined = no such group);
 * `storedGroupId` is the group the stored item is in now (null = none, or a new item).
 */
export const forecastRowError = (input: {
    record: ItemImportRecord;
    hasAccess: boolean;
    groupId: string | undefined;
    storedGroupId: string | null;
}): string | null => {
    const forecast = input.record.forecast;
    if (!forecast) return null;
    if (!input.hasAccess) return FORECAST_DENIED_MESSAGE;
    if (forecast.group_name === null) return null;
    if (input.groupId === undefined) return FORECAST_GROUP_UNKNOWN_MESSAGE;
    if (input.storedGroupId !== null && input.storedGroupId !== input.groupId) return FORECAST_OTHER_GROUP_MESSAGE;
    if (input.storedGroupId !== input.groupId && input.record.status !== "ACTIVE") return FORECAST_NOT_ELIGIBLE_MESSAGE;
    return null;
};
