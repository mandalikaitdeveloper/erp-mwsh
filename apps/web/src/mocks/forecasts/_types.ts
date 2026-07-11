// Shared types for forecasts mock pipeline
// Field names match expected BE snake_case convention

export type ForecastOther = {
    id: number;
    produk: string;
    bulan: string;
    tahun: string;
    qty_forecast: number;
    qty_aktual: number;
    created_at: string;
};

export type ForecastPercentage = {
    id: number;
    produk: string;
    target_pct: number;
    aktual_pct: number;
    periode: string;
    created_at: string;
};

export const BULAN_OPTIONS = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
] as const;

export type Bulan = (typeof BULAN_OPTIONS)[number];

export function computeSelisih(forecast: number, aktual: number): number {
    return aktual - forecast;
}

export function computeAkurasi(forecast: number, aktual: number): number {
    if (forecast === 0) return 0;
    return Math.min(100, Math.max(0, Math.round((1 - Math.abs(aktual - forecast) / forecast) * 100)));
}

export function computeSelisihPct(target: number, aktual: number): number {
    return Math.round((aktual - target) * 100) / 100;
}
