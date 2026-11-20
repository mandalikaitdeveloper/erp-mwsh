// Teks ringkas berbahasa sehari-hari untuk panel dokumentasi. Detail teknis tetap di file OpenAPI;
// test memastikan setiap parameter, status error, dan endpoint di OpenAPI punya teks di sini.

export const ENDPOINT_PURPOSE: Record<string, string> = {
    listCatalogFinishedGoods: "Daftar produk jadi (finished goods): kode, nama, kategori, ukuran, status.",
    listCatalogFinishedGoodsPage: "Daftar produk jadi per halaman dengan filter kategori, ukuran, status, dan gender. Pakai untuk tampilan katalog.",
    listCatalogFinishedGoodsFilterOptions: "Pilihan filter untuk daftar produk jadi per halaman: kategori, ukuran, status, dan gender.",
    listCatalogOutlets: "Daftar outlet/toko: kode, nama, tipe, alamat, koordinat.",
    listWarehouses: "Daftar gudang per halaman: slug, nama, tipe, alamat, koordinat. Filter dengan tipe, atau cari menurut nama.",
    listForecastGroups: "Daftar grup forecast per halaman, lengkap dengan FG anggotanya (kode, nama, role, status). Urutan mengikuti penjualan bulan lalu. Cari menurut nama grup, kode FG, atau nama FG.",
    listOutlets: "Daftar outlet aktif per halaman, lengkap dengan gudang aktif yang memasoknya. Semua filter berlaku bersamaan.",
    getOutlet: "Satu outlet aktif menurut code, termasuk gudang aktif yang memasoknya.",
    getWarehouse: "Satu gudang menurut slug, termasuk outlet yang dipasok gudang itu.",
    getOutletStock: "Stok finished goods saat ini di satu outlet. Isi fg_codes untuk cek produk tertentu.",
    postStockDocument: "Kirim satu dokumen stok FG di outlet: penjualan, refund, transfer, penerimaan, opname, atau saldo awal.",
    listPurchaseOrders: "Daftar PO terbuka (ORDERED, PARTIALLY_RECEIVED) dari jenis PO yang dicentang: supplier, baris RM, dan qty sisa.",
    getPurchaseOrder: "Satu PO menurut nomor PO, termasuk yang sudah RECEIVED atau CANCELLED. Pakai untuk PO yang hilang dari daftar.",
};

export const PARAM_HINTS: Record<string, { use: string; example: string }> = {
    take: { use: "Jumlah record per halaman. Batas maksimum berbeda per endpoint; lihat kolom batasan.", example: "take=50" },
    cursor: { use: "Ambil halaman berikutnya. Isi dengan next_cursor dari response sebelumnya.", example: "cursor=JTdC..." },
    updated_since: { use: "Ambil record yang berubah sejak waktu ini saja (incremental sync).", example: "updated_since=2026-10-01T00:00:00Z" },
    codes: { use: "Ambil kode tertentu saja, dipisah koma.", example: "codes=FG-001,FG-002" },
    search: { use: "Cari berdasarkan kode atau nama.", example: "search=tuberose" },
    code: { use: "Code outlet di path URL. URL-encode karakter khusus.", example: "/outlets/KMG/stock" },
    fg_codes: { use: "Cek produk tertentu, dipisah koma. Semua produk yang diminta muncul, termasuk qty 0. Jangan kirim bersama take atau cursor.", example: "fg_codes=FG-001,FG-002" },
    po_number: { use: "Nomor PO di path URL. URL-encode karakter khusus.", example: "/purchase-orders/PO-202611-0142" },
    page: { use: "Nomor halaman, mulai dari 1. Halaman di luar data memberi items kosong dan total yang sama.", example: "page=2" },
    category_slug: { use: "Tampilkan produk dari satu kategori saja. Ambil slug dari filter-options.", example: "category_slug=eau-de-parfum" },
    size: { use: "Tampilkan produk dengan ukuran tertentu, dalam angka. Ambil nilainya dari filter-options.", example: "size=30" },
    status: { use: "Tampilkan produk dengan status tertentu. Tanpa nilai ini, semua status muncul.", example: "status=ACTIVE" },
    gender: { use: "Tampilkan produk untuk gender tertentu: WOMEN, MEN, atau UNISEX.", example: "gender=UNISEX" },
    type: { use: "Tampilkan gudang dengan tipe tertentu: FINISH_GOODS atau RAW_MATERIAL. Gudang dengan dua tipe muncul di keduanya.", example: "type=FINISH_GOODS" },
    sortBy: { use: "Kolom pengurut daftar gudang: name, created_at, atau updated_at. Bawaan: updated_at.", example: "sortBy=name" },
    sortOrder: { use: "Arah urutan: asc (naik) atau desc (turun). Bawaan: desc.", example: "sortOrder=asc" },
    slug: { use: "Slug gudang di path URL. Ambil dari daftar gudang.", example: "/warehouses/gudang-pusat" },
};

export type ErrorGuideRow = { statuses: string[]; meaning: string; action: string };

export const ERROR_GUIDE: ErrorGuideRow[] = [
    { statuses: ["401"], meaning: "API key salah, sudah dicabut, atau kedaluwarsa.", action: "Cek nilai ERP_API_KEY di server. Bila perlu, buat key baru." },
    { statuses: ["403"], meaning: "Client ditangguhkan, atau tidak punya izin (scope) untuk endpoint ini.", action: "Hubungi admin ERP untuk mengaktifkan client atau menambah scope." },
    { statuses: ["404"], meaning: "Code outlet tidak ada atau sudah dihapus, nomor PO tidak ada atau di luar jenis PO client, atau slug gudang tidak ada atau sudah dihapus.", action: "Outlet: cari di katalog dengan slug yang Anda simpan, lalu pakai code terbaru. PO: anggap PO tidak bisa dibaca lagi oleh client ini. Gudang: ambil ulang daftar gudang, lalu pakai slug yang ada." },
    { statuses: ["400", "422"], meaning: "Parameter tidak valid, terlalu panjang, atau code FG tidak dikenal.", action: "Perbaiki parameter. Pada 422, details menunjukkan field yang salah." },
    { statuses: ["429"], meaning: "Terlalu banyak request.", action: "Tunggu sesuai header Retry-After (detik), lalu ulangi." },
    { statuses: ["503"], meaning: "ERP sedang sibuk karena koneksi database penuh.", action: "Tunggu sesuai header Retry-After (detik), lalu ulangi request." },
];

export const SYNC_SCHEDULE = [
    { when: "Pertama kali", title: "Full sync", detail: "Ambil semua halaman tanpa updated_since. Simpan semua record." },
    { when: "Tiap 5 menit", title: "Incremental sync", detail: "Ambil record yang berubah saja. Pakai updated_since = watermark − 5 menit." },
    { when: "Tiap malam", title: "Full sync + rekonsiliasi", detail: "Ambil ulang semua record. Nonaktifkan record lokal yang tidak muncul lagi." },
] as const;
