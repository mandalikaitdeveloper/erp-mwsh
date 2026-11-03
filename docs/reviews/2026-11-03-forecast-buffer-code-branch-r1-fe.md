# CODE review (whole branch) r1, slice fe — forecast-buffer

- Reviewed commit: `c12ae776` (diff `b926b4b8..c12ae776` limited to apps/web; 25 files)
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Builder: claude:sonnet workers; orchestrator claude-code:claude-opus-5-5

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Implementasi frontend pada slice `fe` untuk modul RM forecast buffer telah memenuhi seluruh spesifikasi desain, kontrak `@erp/shared`, aturan arsitektur TanStack Start/React 19, serta penanganan concurrency dan permission gating tanpa temuan open. Kode terstruktur bersih dengan pemisahan query/service/hook/komponen yang tepat dan cakupan unit test logika serta UI yang komprehensif.

Findings: none

Coverage:
- Files checked:
  - `apps/web/src/features/forecast/rm/buffer.queries.ts`
  - `apps/web/src/features/forecast/rm/buffer.service.ts`
  - `apps/web/src/features/forecast/rm/components/buffer-chip.tsx`
  - `apps/web/src/features/forecast/rm/components/buffer-picker-dialog.tsx`
  - `apps/web/src/features/forecast/rm/components/index.tsx`
  - `apps/web/src/features/forecast/rm/use.buffer.ts`
  - `apps/web/src/features/forecast/settings/buffer-form.schema.ts`
  - `apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx`
  - `apps/web/src/features/forecast/settings/components/buffer-form-dialog.tsx`
  - `apps/web/src/features/forecast/settings/components/buffer-section.tsx`
  - `apps/web/src/features/forecast/settings/components/settings-page.tsx`
  - `apps/web/src/features/forecast/settings/components/settings-sidebar.tsx`
  - `apps/web/src/features/forecast/settings/conflict-details.ts`
  - `apps/web/src/features/forecast/settings/use.settings.ts`
  - `apps/web/src/features/rbac/permission/permission-scopes.ts`
  - `apps/web/src/test/forecast/rm/buffer.queries.test.ts`
  - `apps/web/src/test/forecast/rm/buffer.service.test.ts`
  - `apps/web/src/test/forecast/rm/components/buffer-chip.test.tsx`
  - `apps/web/src/test/forecast/rm/components/index.test.tsx`
  - `apps/web/src/test/forecast/rm/use.buffer.test.tsx`
  - `apps/web/src/test/forecast/settings/buffer-form.schema.test.ts`
  - `apps/web/src/test/forecast/settings/components/buffer-form-dialog.test.tsx`
  - `apps/web/src/test/forecast/settings/components/buffer-section.test.tsx`
  - `apps/web/src/test/forecast/settings/use.settings.buffer.test.tsx`
  - `apps/web/src/test/rbac/permission-scopes.test.ts`
  - Dokumen pendukung: `docs/modules/forecast/buffer/` (README, ui.md, api.md, flow.md, data.md), `docs/plans/2026-11-03-forecast-buffer.md`, `docs/testing/forecast-buffer-fe-uit.md`, dan `docs/reviews/2026-11-03-forecast-buffer-fe-security.md`.
- Integrity Classes:
  - Idempotency (S11, T08, FS10): Skenario double submit pada `BufferFormDialog` dicegah dengan state `isPending` yang menonaktifkan tombol submit; skema request `RequestRmForecastBufferSchema` tidak memerlukan `idempotency_key` karena bukan mutasi stok/dokumen inventaris; duplikasi create dilindungi unique key constraint `name_key` (409) di backend.
  - Race conditions (D12–D14, T07): Skenario deaktivasi "Tanpa buffer" saat user lain mengaktifkan buffer berbeda dicegah di `BufferPickerDialog` dengan membaca `fresh = await refetchActive()` sebelum PATCH; jika id berbeda, UI menampilkan toast peringatan dan membatalkan mutasi. Skenario toggle bersamaan di `BufferSection` dicegah dengan menonaktifkan seluruh switch baris saat `pendingToggleId !== null`, serta switch me-revert status jika PATCH gagal 409.
  - N+1 (D09, T09, FD06, FQ07): Skenario load list atau dialog tidak memanggil endpoint per baris; query `choices` memuat satu kali dengan `take: 100` (cap BR6); `buffer.service.test.ts` menguji panggilan `apiFetch` persis satu kali per fungsi service.
- Rules & Design system:
  - FA01–FA09, FT01–FT09, FD01–FD10, FF01–FF08, FU01–FU08, FS01–FS11, FQ01–FQ07.
  - DS-C01–C07 (token semantik), DS-T01–T03 (tabular-nums), DS-N01–N05 (primitif shadcn/ui tanpa kontrol HTML native mentah).
  - Tiga lapisan permission UI (FS01): route guard `forecast:read`, `<Can perm={PERMISSIONS.forecastRm.buffer}>` pada aksi edit/switch/tambah/hapus, dan navigasi sidebar `forecast:read`.
- OWASP Coverage (owasp.md):
  - Idempotency: n/a: skema request `RequestRmForecastBufferSchema` tidak memerlukan `idempotency_key`; duplikasi create ditangani oleh unique index `name_key` (409).
  - Race conditions: not found: diperiksa pada `BufferPickerDialog` (pencegahan deaktivasi stale buffer dan refetch 409) dan `BufferSection` (`pendingToggleId !== null` untuk switch locking).
  - N+1: not found: diperiksa pada `buffer.service.ts` dan `buffer.queries.ts`; tidak ada query per baris dalam loop; `buffer.service.test.ts` memverifikasi assertion panggilan eksak.
  - A01 Access control / API1 / API5 / API7: not found: diperiksa pembungkusan `<Can perm={PERMISSIONS.forecastRm.buffer}>` pada elemen interaktif, route guard pada settings, dan registrasi scope `forecast-rm-buffer`. Isolasi tenant: n/a (S09).
  - A02 Misconfiguration / API8: n/a: tidak ada perubahan env, header keamanan, atau konfigurasi CORS di slice ini.
  - A03 Supply chain: n/a: tidak ada perubahan package dependencies monorepo.
  - A04 Cryptography: n/a: tidak ada logika kriptografi yang disentuh; token tetap in-memory / httpOnly.
  - A05 Injection: not found: tidak ada `dangerouslySetInnerHTML`; nama buffer dirender aman sebagai text node React.
  - A06 Insecure design / API6: not found: validasi desimal dan batas persentase di `buffer-form.schema.ts` selaras dengan batas kontrak DB/shared.
  - A07 Authentication / API2: n/a: tidak ada perubahan alur autentikasi.
  - A08 Data integrity: not found: tidak ada field otoritatif client yang dikirim; data input dikonversi secara typed lewat `toBufferRequest`.
  - A09 Logging and alerting: n/a: tidak ada client-side logging; notifikasi menggunakan atom Jotai (`notificationAtom`, `errorAtom`).
  - A10 Exceptional conditions: not found: penanganan 400/422 via `handleApiFormError`, 409 detail conflict dipetakan ke field atau toast root tanpa mengekspos stack trace.
  - API3 Object properties: not found: payload request dibatasi ketat hanya pada field `name`, `percentage`, `is_active`.
  - API4 Resource consumption: not found: query `choices` dibatasi `take: 100` (cap BR6); query tabel buffer dibatasi default 20 per halaman.
  - API9 Inventory: not found: scope permissions terdaftar di `permission-scopes.ts` dan item navigasi di `settings-sidebar.tsx`.
  - API10 Third-party APIs: n/a: tidak ada integrasi third-party API.

Limitations:
- Review dilakukan secara statis menggunakan file-view tools tanpa eksekusi command/shell sesuai batasan mandat reviewer independen (no-shell rule).
- Verifikasi visual browser / E2E Playwright tidak dijalankan karena membutuhkan konfirmasi user serta lingkungan server lokal yang berjalan (merujuk pada bukti ledger plan commit c12ae776: web logic 2121 pass, web ui 1339 pass, build exit 0).


## Dispositions

No findings.
