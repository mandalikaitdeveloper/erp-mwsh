# Spec review r1 — outlet inventory view

- Reviewed commit: `125a4b67`
- Reviewer: Codex CLI `codex exec -s read-only` (model: CLI default, log reports `gpt-6.1-sol`)
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Ada dua celah requirement yang perlu diperjelas sebelum penyusunan plan. Review mencakup commit `125a4b67`.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/specs/2026-10-15-outlet-inventory-view-design.md:232
  evidence: Spec hanya menetapkan permission item “Stok Outlet”. Grup induk masih memakai daftar izin lama di `apps/web/src/components/layout/sidebar.config.ts`. Fungsi `filterSidebarItems` memeriksa izin induk sebelum anak pada baris 710. Pengguna dengan `outlet:stock:read` saja tidak melihat menu tersebut.
  fix: Wajibkan penambahan `PERMISSIONS.outlet.stockRead` pada permission grup “Toko / Outlet”, sesuai checklist RBAC B. Uji sidebar lengkap dengan pengguna yang hanya memiliki izin tersebut.

- id: F2
  severity: medium
  path: docs/superpowers/specs/2026-10-15-outlet-inventory-view-design.md:245
  evidence: Detail memakai endpoint berbeda menurut izin. Endpoint stok menolak outlet yang dihapus (§5.3). Namun, `apps/api/src/modules/application/outlet/outlet.service.ts:128` mengambil outlet tanpa filter `deleted_at`. Untuk slug outlet yang dihapus, pengguna `outlet:read` mendapat data, sedangkan pengguna `outlet:stock:read` mendapat 404. Perilaku halaman dengan kedua izin belum ditentukan.
  fix: Tetapkan perilaku outlet yang dihapus untuk setiap kombinasi izin. Tentukan penanganan ketika endpoint informasi berhasil tetapi endpoint stok mengembalikan 404. Tambahkan skenario verifikasinya tanpa mengubah perilaku endpoint lama secara tersirat.

Coverage: Spec lengkap §1–10; AGENTS.md; CLAUDE.md; .claude/CLAUDE.md; workflow; product context; prompt review; writing standard; kedua SOP; testing policy; DESIGN.md. Checklist tujuh skill yang diminta diterapkan pada kontrak, SQL, RBAC, dan rancangan FE. Kode terkait yang diperiksa mencakup model Prisma, stok FG as-of, route/service outlet, boundary helpers, query/service/hook outlet, permission guard, sidebar, serta detail warehouse.

Limitations: Implementasi fitur belum tersedia pada tahap SPEC. Test, gate, dan browser tidak dijalankan sesuai instruksi. Plan tidak diperlukan pada tahap ini.```

## Disposition

- **F1 — accepted.** Verified at `apps/web/src/components/layout/sidebar.config.ts:87-93` (group `perm` array) and `filterSidebarItems` parent check. Spec §6.2 now requires `stockRead` on the parent group. §7 adds the sidebar test for a stock-only user.
- **F2 — accepted.** Verified at `apps/api/src/modules/application/outlet/outlet.service.ts:128` (`findFirst({ where: { slug } })`, no `deleted_at` filter). Spec §6.3 now defines a permission × trash matrix, uses `prefetchQuery` for stock, and disables the stock query for a trashed outlet. The existing endpoint does not change. §7 adds logic and visual checks.
