// Teks ringkas berbahasa sehari-hari untuk panel dokumentasi. Detail teknis tetap di file OpenAPI;
// test memastikan setiap parameter, status error, dan endpoint di OpenAPI punya teks di sini.

export const ENDPOINT_PURPOSE: Record<string, string> = {
    listCatalogFinishedGoods: "Daftar produk jadi (finished goods): kode, nama, kategori, ukuran, status.",
    listCatalogFinishedGoodsPage: "Daftar produk jadi per halaman dengan total dan filter: untuk layar dengan nomor halaman, bukan untuk sinkronisasi.",
    listCatalogFinishedGoodsFilterOptions: "Pilihan filter untuk daftar produk jadi per halaman: kategori, ukuran, status, dan gender.",
    listCatalogOutlets: "Daftar outlet/toko: kode, nama, tipe, alamat, koordinat.",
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
    page: { use: "Nomor halaman, mulai dari 1. Halaman di luar data memberi items kosong dengan total yang sama.", example: "page=2" },
    category_slug: { use: "Saring produk menurut slug kategori dari filter-options.", example: "category_slug=eau-de-parfum" },
    size: { use: "Saring produk menurut ukuran dalam angka, dari filter-options.", example: "size=100" },
    status: { use: "Saring produk menurut status. Tanpa nilai ini semua status ikut.", example: "status=ACTIVE" },
    gender: { use: "Saring produk menurut target gender: WOMEN, MEN, atau UNISEX.", example: "gender=UNISEX" },
    code: { use: "Code outlet di path URL. URL-encode karakter khusus.", example: "/outlets/KMG/stock" },
    fg_codes: { use: "Cek produk tertentu, dipisah koma. Semua produk yang diminta muncul, termasuk qty 0. Jangan kirim bersama take atau cursor.", example: "fg_codes=FG-001,FG-002" },
    po_number: { use: "Nomor PO di path URL. URL-encode karakter khusus.", example: "/purchase-orders/PO-202611-0142" },
};

export type ErrorGuideRow = { statuses: string[]; meaning: string; action: string };

export const ERROR_GUIDE: ErrorGuideRow[] = [
    { statuses: ["401"], meaning: "API key salah, sudah dicabut, atau kedaluwarsa.", action: "Cek nilai ERP_API_KEY di server. Bila perlu, buat key baru." },
    { statuses: ["403"], meaning: "Client ditangguhkan, atau tidak punya izin (scope) untuk endpoint ini.", action: "Hubungi admin ERP untuk mengaktifkan client atau menambah scope." },
    { statuses: ["404"], meaning: "Code outlet tidak ada atau sudah dihapus, atau nomor PO tidak ada atau di luar jenis PO client.", action: "Outlet: cari di katalog dengan slug yang Anda simpan, lalu pakai code terbaru. PO: anggap PO tidak bisa dibaca lagi oleh client ini." },
    { statuses: ["400", "422"], meaning: "Parameter tidak valid, terlalu panjang, atau code FG tidak dikenal.", action: "Perbaiki parameter. Pada 422, details menunjukkan field yang salah." },
    { statuses: ["429"], meaning: "Terlalu banyak request.", action: "Tunggu sesuai header Retry-After (detik), lalu ulangi." },
    { statuses: ["503"], meaning: "ERP sedang sibuk karena koneksi database penuh.", action: "Tunggu sesuai header Retry-After (detik), lalu ulangi request." },
];

export const SYNC_SCHEDULE = [
    { when: "Pertama kali", title: "Full sync", detail: "Ambil semua halaman tanpa updated_since. Simpan semua record." },
    { when: "Tiap 5 menit", title: "Incremental sync", detail: "Ambil record yang berubah saja. Pakai updated_since = watermark − 5 menit." },
    { when: "Tiap malam", title: "Full sync + rekonsiliasi", detail: "Ambil ulang semua record. Nonaktifkan record lokal yang tidak muncul lagi." },
] as const;
