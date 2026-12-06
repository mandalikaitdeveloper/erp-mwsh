// Help texts of the "Safety Stock FC" column of Forecast FG (rm-model-safety T3, T6).

const RM_SAFETY_ACTIVE_TEXT =
    "Safety Stock RM = Safety Stock FC × resep BOM untuk FG dengan baris M1 Percentage. Saat FG Forecast aktif, FG Model biasa pada bulan pertama run dengan baris Safety Stock FC memakai bagian safety M1, yaitu Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0. Pada bulan lain, FG Model biasa memakai Safety Stock FC. Kasus lain memakai aturan yang sudah ada.";

const FORECAST_SAFETY_MODEL_DESCRIPTION =
    "Faktor Lead Time = √(Lead Time ÷ 30) bila lead time aktif di Pengaturan Forecast, selain itu 1. MAE = MAE engine; bila 0, |Forecast M1 engine − Sales M−1|. Model tidak memakai Window Safety Stock. % Safety manual tidak mengubah angka ini. Nilai disimpan saat run. Saat FG Forecast aktif, Forecast RM menghitung bagian safety M1 untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor. Bagian itu adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run. Tanpa baris Safety Stock FC, bagian ini 0. Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0. Bagian itu, dibulatkan ke unit FG, menjadi safety FG untuk Safety Stock bahan. Angkanya bisa berbeda dari kolom ini. Pada bulan lain, Forecast RM memakai angka kolom ini. Kasus lain memakai aturan yang sudah ada. FG Model tidak mendapat Safety Stock Toko dan Gudang.";

function forecastSafetyPercentageDescription(safetyWindowMonths: number | undefined): string {
    const window = safetyWindowMonths ?? "n";
    return `${window} = Window Safety Stock (Pengaturan Forecast). Forecast setelah stok = hasil run setelah stok awal, tanpa Safety Stock Toko dan Gudang. Bila horizon lebih pendek, rata-rata memakai bulan yang ada. Nilai disimpan saat run. Safety Stock Toko dan Gudang tidak ada di kolom ini: keduanya sudah di dalam bulan Forecast Percentage di dalam bulan penerapan. ${RM_SAFETY_ACTIVE_TEXT}`;
}

export function forecastSafetyHint(showPercentages: boolean, safetyWindowMonths: number | undefined) {
    return showPercentages
        ? {
            title: "Safety Stock FC (Percentage)",
            formula: `Safety Stock FC = rata-rata Forecast setelah stok M1–M${safetyWindowMonths ?? "n"} × %Safety FG ÷ 100`,
            description: forecastSafetyPercentageDescription(safetyWindowMonths),
        }
        : {
            title: "Safety Stock FC (Model)",
            formula: "Safety Stock FC = Z-value × MAE × Faktor Lead Time",
            description: FORECAST_SAFETY_MODEL_DESCRIPTION,
        };
}
