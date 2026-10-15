# Plan review r1 — outlet inventory view

- Reviewed commit: `8d9734db`
- Reviewer: Codex CLI `codex exec -s read-only` (model: CLI default `gpt-6.1-sol`)
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Plan pada commit `8d9734db` memiliki dua risiko implementasi yang perlu diperbaiki. Risiko tersebut mencakup urutan hook React dan overflow agregasi stok.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-15-outlet-inventory-view.md:1676
  evidence: Instruksi menyatakan “If `trashed`: render…” lalu “Else call `useOutletStockDetail`”. Perubahan status outlet aktif → trash mengubah jumlah hook pada komponen yang sama. React dapat menghentikan render karena urutan hook berubah.
  fix: Panggil semua hook tanpa kondisi sebelum percabangan render. Gunakan `enabled && !trashed` untuk menonaktifkan query, atau pisahkan komponen konten stok.

- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-15-outlet-inventory-view.md:583
  evidence: SQL summary menggunakan `SUM(qty)::int`; detail mengulanginya pada baris 738. Dua FG dengan qty masing-masing 1.500.000.000 valid untuk kolom Prisma `Int`. Jumlah 3.000.000.000 melampaui PostgreSQL integer, sehingga kedua endpoint gagal meskipun setiap baris valid.
  fix: Hindari konversi hasil SUM ke integer 32-bit. Gunakan bigint dengan konversi number yang tervalidasi, atau tipe SQL lain yang sesuai. Tambahkan test agregat di atas 2.147.483.647.

Coverage: Spec penuh; plan penuh Task 1–15; AGENTS.md; CLAUDE.md; .claude/CLAUDE.md; workflow, product context, writing standard, kedua SOP, testing policy, dan DESIGN.md. Checklist backend/frontend review, security, type safety, dan RBAC. Kode terkait: model Outlet/FGStock, kontrak stok FG, route/service Outlet, pagination, query/hook/service Outlet, auth guard/store/permissions, debounce, MonthPicker, DataTable, detail Warehouse, apiFetch, serta setup/preload test.

Limitations: Review bersifat statis pada tahap PLAN. Implementasi baru belum tersedia. Test, gate, dan verifikasi browser tidak dijalankan sesuai instruksi.```

## Disposition

- **F1 — accepted.** A conditional hook call changes the hook order when an outlet moves to trash. Task 12 Step 3 now calls `useOutletStockDetail(slug, query, enabled && !trashed)` and the table-state hook before any branch.
- **F2 — accepted.** `fg_stocks.qty` is `Int` (int4); a sum of two valid rows can exceed int4. Task 3 and Task 4 now cast SUM to `bigint`, convert with `toSafeNumber` (throws above 2^53), and test a 3,000,000,000 total in summary and detail.
