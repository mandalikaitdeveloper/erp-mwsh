import { GateApiError, type FetchLike, type GateApiClient } from "./api-client.js";

export type { FetchLike } from "./api-client.js";

/**
 * T24 (plan S12c-2 N14): `model_used`, `is_actionable`, `safety_stock_ratio`, and `add_ss_ratio` are the inputs of the MODEL M1 read of the BOM
 * (`recipe-bom.shared.ts` resolveModelSafety on both builds). A field the API row lacks is left out. The compare step never compares them.
 */
export type FgMonth = {
    month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null;
    model_used?: string | null; is_actionable?: boolean | null; safety_stock_ratio?: number | null; add_ss_ratio?: number | null;
};
export type FgResultRow = { sku: string; monthly: FgMonth[] };
export type RmMonth = { month: number; year: number; effective_need: number };
/**
 * `rm_slug` is the slug of the side A API row. Side A resolves it to the RM id (`src_type` RM, `src_id`), so an RM without
 * a barcode joins its `id:<uuid>` mapping row. The compare step never compares these three fields.
 */
export type RmResultRow = {
    sku: string; total_need: number | null; recommendation_quantity: number | null; monthly: RmMonth[];
    rm_slug?: string; src_type?: "RM"; src_id?: string | null;
    /**
     * Inputs of the value relations of the slice rules (T8), read from the same API row. `safety_stock`: planning safety stock;
     * `stock`: the paired FG stock of an anchor member (side A) or the current stock; `anchor_base` and `anchor_yield`: the
     * member Base before the whole-sheet rounding and the pieces per sheet (side A, anchor group members only).
     */
    safety_stock?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    /**
     * Q32: `anchor_stock` is the own stock of the row (`current_stock`: the KA stock, 250 in the dev analysis) and `paired_fg_stock`
     * is the stock of the paired FGs in sheets (3,772.43 there). `stock` keeps its meaning for the relations (the paired FG stock when it exists).
     */
    anchor_stock?: number; paired_fg_stock?: number;
    /** `total_need_horizon_effective` of the API row: the first months of the monthly list that `total_need` sums. Absent in an export made before T9 rerun 6. */
    total_horizon?: number;
    /** T24 r1: "Di QC" of a side A row (`in_qc_quantity`, GOOD and HOLD in QC); `main` subtracts it like open PO (rm-items ID4). Absent on side B and in older exports. */
    in_qc?: number;
};
/** `skipped_fg_forecast_mode`: the build refused the RM run because FG Forecast mode is active (code RM_RUN_FG_FORECAST_ACTIVE). */
export type RunState = "completed" | "skipped_fg_forecast_mode";
/** The run states are absent from an export made before Q1. */
export type ResultExport = {
    fg: FgResultRow[]; rm: RmResultRow[]; fg_run?: RunState; rm_run?: RunState;
    /** FG Forecast rows of the Others FGs (`GET /forecast?is_others=true`). The compare step never reads them; the rules of X2 to X4 do (T8). */
    fg_others?: FgResultRow[];
    /** T24: the forecast settings of the build, read after the runs (`GET /forecast/settings`). The relations read the mode and the safety window. */
    settings?: ForecastSettingsFacts;
};
export type ForecastSettingsFacts = { forecast_method: string; fg_forecast_active: boolean; safety_window_months: number };

/** The API code of the 409 that the RM run answers when FG Forecast mode is active (S3b rule). */
export const RM_RUN_FG_FORECAST_ACTIVE = "RM_RUN_FG_FORECAST_ACTIVE";

export type ResultOptions = {
    startMonth: number;
    startYear: number;
    horizon: number;
    take?: number;
    /** Wait between two polls, in milliseconds. */
    pollMs?: number;
    maxPolls?: number;
    /** Page cap of each list read (default 1000 pages, 200,000 rows at the default take). */
    maxPages?: number;
    sleep?: (ms: number) => Promise<void>;
};

type RunStatus = { jobId: string; state: "queued" | "active" | "completed" | "failed"; error?: string };
type Page<T> = { items: T[]; total: number };

// Side A (`main`) names a row by `fg_code` / `rm_code`; side B (`staging`) by `sku` (ADR 0031 → Gate endpoints).
type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<FgMonth>> };
type RawRmRow = {
    sku?: string | null; rm_code?: string | null; rm_slug?: string | null; total_need?: number; recommendation_quantity?: number; current_stock?: number;
    in_qc_quantity?: number;
    total_need_horizon_effective?: number;
    planning?: {
        total_need?: number; recommendation_quantity?: number; safety_stock?: number; monthly?: Array<{ month: number; year: number; effective_need: number }>;
        anchor?: { paired_fg_stock?: number | null; yield_per_anchor_unit?: number | null; base_recommendation_quantity?: number | null } | null;
    };
};

const finite = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** The optional fields of an RM row that the slice rules read. A field the API row lacks is left out, never read as 0. */
function relationInputs(row: RawRmRow): Pick<RmResultRow, "safety_stock" | "stock" | "anchor_base" | "anchor_yield" | "anchor_stock" | "paired_fg_stock" | "total_horizon" | "in_qc"> {
    const anchor = row.planning?.anchor;
    const stock = finite(anchor?.paired_fg_stock) ? anchor.paired_fg_stock : row.current_stock;
    return {
        ...(finite(row.planning?.safety_stock) ? { safety_stock: row.planning.safety_stock } : {}),
        ...(finite(stock) ? { stock } : {}),
        ...(finite(row.current_stock) ? { anchor_stock: row.current_stock } : {}),
        ...(finite(row.total_need_horizon_effective) ? { total_horizon: row.total_need_horizon_effective } : {}),
        ...(finite(row.in_qc_quantity) ? { in_qc: row.in_qc_quantity } : {}),
        ...(finite(anchor?.paired_fg_stock) ? { paired_fg_stock: anchor.paired_fg_stock } : {}),
        ...(finite(anchor?.base_recommendation_quantity) ? { anchor_base: anchor.base_recommendation_quantity } : {}),
        ...(finite(anchor?.yield_per_anchor_unit) ? { anchor_yield: anchor.yield_per_anchor_unit } : {}),
    };
}

const DEFAULT_TAKE = 200;
const DEFAULT_POLL_MS = 2_000;
const DEFAULT_MAX_POLLS = 900;
const DEFAULT_MAX_PAGES = 1_000;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts one run through the build's API and waits for its status. Throws on `failed` or when the poll limit ends. */
async function runAndWait(client: GateApiClient, label: "FG" | "RM", runPath: string, body: unknown, options: ResultOptions): Promise<void> {
    const sleep = options.sleep ?? defaultSleep;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const started = await client.post<RunStatus>(runPath, body);
    for (let poll = 0; poll < maxPolls; poll += 1) {
        const status = await client.get<RunStatus>(`${runPath}/${encodeURIComponent(started.jobId)}`);
        if (status.state === "completed") return;
        if (status.state === "failed") throw new Error(`Run ${label} gagal: ${status.error ?? "tanpa pesan"}`);
        await sleep(options.pollMs ?? DEFAULT_POLL_MS);
    }
    throw new Error(`Run ${label} tidak selesai setelah ${maxPolls} kali cek`);
}

function toFgResult(row: RawFgRow): FgResultRow {
    return {
        sku: skuOf(row),
        monthly: (row.monthly_data ?? []).map((entry) => ({
            month: entry.month as number, year: entry.year as number,
            base_forecast: entry.base_forecast ?? null, gross_forecast: entry.gross_forecast ?? null, final_forecast: entry.final_forecast ?? null,
            ...m1ReadInputs(entry),
        })),
    };
}

/** T24: the MODEL M1 read inputs of one API month. A key the row lacks stays out; a present null stays null. */
function m1ReadInputs(entry: Partial<FgMonth>): Pick<FgMonth, "model_used" | "is_actionable" | "safety_stock_ratio" | "add_ss_ratio"> {
    return {
        ...(entry.model_used !== undefined ? { model_used: entry.model_used } : {}),
        ...(entry.is_actionable !== undefined ? { is_actionable: entry.is_actionable } : {}),
        ...(entry.safety_stock_ratio !== undefined ? { safety_stock_ratio: entry.safety_stock_ratio } : {}),
        ...(entry.add_ss_ratio !== undefined ? { add_ss_ratio: entry.add_ss_ratio } : {}),
    };
}

/** T24: the settings the relations read. A field of another type leaves the whole object out, so a relation that needs it refuses. */
function settingsFacts(raw: Partial<Record<keyof ForecastSettingsFacts, unknown>>): ForecastSettingsFacts | undefined {
    const { forecast_method: method, fg_forecast_active: active, safety_window_months: window } = raw;
    if (typeof method !== "string" || typeof active !== "boolean" || typeof window !== "number" || !Number.isInteger(window) || window < 1) return undefined;
    return { forecast_method: method, fg_forecast_active: active, safety_window_months: window };
}

/** Reads every page of a list. The page cap stops a wrong API answer with an endless `total` (as `maxPolls` does for a run). */
async function readAllPages<T>(client: GateApiClient, path: string, query: Record<string, string | number>, take: number, maxPages: number): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
        const result = await client.get<Page<T>>(path, { ...query, page, take });
        rows.push(...result.items);
        if (result.items.length === 0 || rows.length >= result.total) return rows;
    }
    throw new Error(`Daftar ${path} tidak selesai setelah ${maxPages} halaman`);
}

const bySku = <T extends { sku: string }>(rows: T[]): T[] => rows.sort((left, right) => (left.sku < right.sku ? -1 : left.sku > right.sku ? 1 : 0));

/** A NULL code (an RM without a barcode) reads as the empty SKU, as side A data does; a missing key still throws. */
function skuOf(row: { sku?: string | null; fg_code?: string | null; rm_code?: string | null }): string {
    const sku = row.sku ?? row.fg_code ?? row.rm_code;
    if (sku === undefined && row.sku === undefined && row.fg_code === undefined && row.rm_code === undefined) {
        throw new Error("Baris forecast tanpa sku, fg_code, atau rm_code");
    }
    return sku ?? "";
}

/**
 * Result part of the gate (BR20, user D1): starts the FG run and the RM run through the API of one clone build,
 * waits for each, then reads FG Forecast (`GET /forecast`) and BOM need plus RM Recommendation (`GET /forecast/rm`).
 * The runs are the only writes of the tool; they change only the clone.
 */
export async function exportResults(client: GateApiClient, options: ResultOptions): Promise<ResultExport> {
    const take = options.take ?? DEFAULT_TAKE;
    const period = { start_month: options.startMonth, start_year: options.startYear, horizon: options.horizon };

    await runAndWait(client, "FG", "/forecast/run", period, options);
    let rmRun: RunState = "completed";
    try {
        await runAndWait(client, "RM", "/forecast/rm/run", period, options);
    } catch (error) {
        // Only this refusal of the RM run is skipped; the build then serves the RM planning of the active FG mode.
        if (!(error instanceof GateApiError && error.status === 409 && error.code === RM_RUN_FG_FORECAST_ACTIVE)) throw error;
        rmRun = "skipped_fg_forecast_mode";
    }

    const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
    const fgRows = await readAllPages<RawFgRow>(client, "/forecast", period, take, maxPages);
    const othersRows = await readAllPages<RawFgRow>(client, "/forecast", { ...period, is_others: "true" }, take, maxPages);
    const rmRows = await readAllPages<RawRmRow>(client, "/forecast/rm", period, take, maxPages);
    const settings = settingsFacts(await client.get<Partial<Record<keyof ForecastSettingsFacts, unknown>>>("/forecast/settings"));

    return {
        fg_run: "completed", rm_run: rmRun,
        fg: bySku(fgRows.map(toFgResult)),
        fg_others: bySku(othersRows.map(toFgResult)),
        ...(settings ? { settings } : {}),
        rm: bySku(rmRows.map((row) => ({
            sku: skuOf(row),
            ...(typeof row.rm_slug === "string" && row.rm_slug !== "" ? { rm_slug: row.rm_slug } : {}),
            ...relationInputs(row),
            total_need: row.planning?.total_need ?? row.total_need ?? null,
            recommendation_quantity: row.planning?.recommendation_quantity ?? row.recommendation_quantity ?? null,
            monthly: (row.planning?.monthly ?? []).map((entry) => ({ month: entry.month, year: entry.year, effective_need: entry.effective_need })),
        }))),
    };
}
