# Code review r4 — stock condition, track FE

- Reviewed commit: `159eabb5`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] F7, F13, dan F14 tertutup secara statis pada commit 159eabb5. Dua temuan medium masih memerlukan perbaikan.

Findings:

- id: F15
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/reject.service.ts:20
  evidence: `PaginatedRejectFGSchema = z.object(...)` mendefinisikan schema response wire lokal. Kontrak §2 melarang wrapper schema list baru; F005 mewajibkan schema wire dari shared. Field `query` menerima record bebas, lalu baris 36 memaksanya menjadi `QueryRejectFGDTO`. Response dengan `query: { take: "salah" }` tetap diterima sebagai DTO tersebut.
  fix: Hapus schema wire lokal. Validasi envelope melalui mekanisme shared yang sesuai kontrak. Validasi `query` menggunakan `QueryRejectFGSchema` tanpa assertion DTO.

- id: F16
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/components/reject-detail.tsx:72
  evidence: Setiap konfirmasi pembalikan membuat `crypto.randomUUID()` baru. Jika server berhasil memposting tetapi response terputus, retry identik memakai key berbeda. Backend tidak menemukan replay dan menolak versi lama dengan `STALE_VERSION`. Dialog menampilkan kegagalan meskipun pembalikan pertama berhasil. Ini menggagalkan pemulihan retry pada ST-05 dan kontrak §4.
  fix: Pertahankan key dan payload pembalikan selama retry identik. Ganti key setelah sukses atau perubahan payload. Tambahkan test response terputus setelah posting berhasil.

Coverage: Membuka seluruh 49 file dalam diff, termasuk 14 file test dan evidence keamanan. Memeriksa spec penuh terbaru, kontrak §2/§3/§5/§6/§12/§13, plan S07/S08/S08R, Amendment A1, ledger FE 53–56, lima laporan builder, serta review r1–r3. Memeriksa shared schema, factory cache, route guard, sidebar, permission endpoint terkait, form primitives, dan guard pembalikan backend. Checklist kelima skill diterapkan. ST-12, ST-14, dan bagian FE ST-15 diperiksa secara statis. Header import RM memakai BARCODE; FG memakai CODE. Bridge FE telah diganti dengan key dari hook.

Limitations: Tidak ada file yang diubah. Tidak ada test atau gate yang dijalankan. Browser, responsive, keyboard, dan permission runtime belum diverifikasi; builder menundanya ke S09. Hasil test builder tidak diverifikasi ulang. Pemeriksaan backend terbatas pada dependensi yang mendukung review FE.
```

## Disposition (coordinator)

- F15 (medium) — Accepted in part. The local list-envelope parse built from the shared item schema stays: it follows the merged precedent `ListResultSchema` in `features/outlet/stock/stock.service.ts` (PR #107). The defect is accepted: `query` is a free record and the result is cast with `as`, so `query: { take: "salah" }` passes (F001 forbids forced casts). Fix: validate `query` with the shared `QueryRejectFGSchema` and drop the cast.
- F16 (medium) — Accepted. Verified at `reject-detail.tsx:72`: each confirm creates a new `crypto.randomUUID()`, so a retry after a lost response cannot replay and gets STALE_VERSION.
