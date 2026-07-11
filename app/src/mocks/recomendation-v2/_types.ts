// Shared types for recomendation-v2 mock pipeline
// Field names match expected BE snake_case convention

export type Prioritas = "TINGGI" | "SEDANG" | "RENDAH";

export const PRIORITAS_CLS: Record<Prioritas, string> = {
    TINGGI: "bg-red-100 text-red-700 border-red-200",
    SEDANG: "bg-amber-100 text-amber-700 border-amber-200",
    RENDAH: "bg-green-100 text-green-700 border-green-200",
};

export type RecomFFO = {
    id: number;
    produk: string;
    stok_saat_ini: number;
    rekomendasi_produksi: number;
    prioritas: Prioritas;
    periode: string;
};

export type RecomFPInter = {
    id: number;
    produk: string;
    outlet: string;
    forecast: number;
    stok_gudang: number;
    rekomendasi: number;
    periode: string;
};

export type RecomFPLocal = {
    id: number;
    produk: string;
    outlet: string;
    forecast: number;
    stok_gudang: number;
    rekomendasi: number;
    periode: string;
};

export type RecomTester = {
    id: number;
    produk: string;
    distributor: string;
    forecast_tester: number;
    stok: number;
    rekomendasi: number;
    periode: string;
};
