# CODE review (whole branch, CRUD + apply) r1, slice fe — forecast-buffer

- Reviewed commit: `e98a6003` (diff `b926b4b8..e98a6003` limited to apps/web; 27 files)
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Builder: claude:sonnet workers; orchestrator claude-code:claude-opus-5-5
- New loop: the earlier approval of the CRUD part (`c12ae776`) was reset by the user decision of 2026-11-03 to build the apply step on this branch.

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Implementasi frontend pada slice `fe` untuk modul RM forecast buffer (CRUD dan apply ke M1–Mn) memenuhi seluruh spesifikasi desain, kontrak `@erp/shared`, aturan arsitektur TanStack Start/React 19, pencegahan race condition, serta permission gating tanpa temuan open. Seluruh komponen UI terikat ke token semantik, nilai buffer dihitung di backend tanpa duplikasi/skip di client, dan cakupan unit test logika serta UI memverifikasi fungsionalitas secara lengkap.

Findings: none

Coverage:
- Files checked (27 files):
  - [`apps/web/src/features/forecast/rm/buffer.queries.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/buffer.queries.ts)
  - [`apps/web/src/features/forecast/rm/buffer.service.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/buffer.service.ts)
  - [`apps/web/src/features/forecast/rm/components/buffer-chip.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/buffer-chip.tsx)
  - [`apps/web/src/features/forecast/rm/components/buffer-picker-dialog.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/buffer-picker-dialog.tsx)
  - [`apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx)
  - [`apps/web/src/features/forecast/rm/components/index.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/index.tsx)
  - [`apps/web/src/features/forecast/rm/use.buffer.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/use.buffer.ts)
  - [`apps/web/src/features/forecast/settings/buffer-form.schema.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/buffer-form.schema.ts)
  - [`apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx)
  - [`apps/web/src/features/forecast/settings/components/buffer-form-dialog.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/buffer-form-dialog.tsx)
  - [`apps/web/src/features/forecast/settings/components/buffer-section.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/buffer-section.tsx)
  - [`apps/web/src/features/forecast/settings/components/settings-page.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/settings-page.tsx)
  - [`apps/web/src/features/forecast/settings/components/settings-sidebar.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/settings-sidebar.tsx)
  - [`apps/web/src/features/forecast/settings/conflict-details.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/conflict-details.ts)
  - [`apps/web/src/features/forecast/settings/use.settings.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/use.settings.ts)
  - [`apps/web/src/features/rbac/permission/permission-scopes.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/rbac/permission/permission-scopes.ts)
  - [`apps/web/src/test/forecast/rm/buffer.queries.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/buffer.queries.test.ts)
  - [`apps/web/src/test/forecast/rm/buffer.service.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/buffer.service.test.ts)
  - [`apps/web/src/test/forecast/rm/components/buffer-chip.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/components/buffer-chip.test.tsx)
  - [`apps/web/src/test/forecast/rm/components/forecast-month-cell.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/components/forecast-month-cell.test.tsx)
  - [`apps/web/src/test/forecast/rm/components/index.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/components/index.test.tsx)
  - [`apps/web/src/test/forecast/rm/use.buffer.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/use.buffer.test.tsx)
  - [`apps/web/src/test/forecast/settings/buffer-form.schema.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/settings/buffer-form.schema.test.ts)
  - [`apps/web/src/test/forecast/settings/components/buffer-form-dialog.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/settings/components/buffer-form-dialog.test.tsx)
  - [`apps/web/src/test/forecast/settings/components/buffer-section.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/settings/components/buffer-section.test.tsx)
  - [`apps/web/src/test/forecast/settings/use.settings.buffer.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/settings/use.settings.buffer.test.tsx)
  - [`apps/web/src/test/rbac/permission-scopes.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/rbac/permission-scopes.test.ts)
- Dokumen target dan spesifikasi:
  - [`docs/modules/forecast/buffer/README.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md)
  - [`docs/modules/forecast/buffer/apply.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/apply.md)
  - [`docs/modules/forecast/buffer/data.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md)
  - [`docs/modules/forecast/buffer/flow.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/flow.md)
  - [`docs/modules/forecast/buffer/api.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md)
  - [`docs/modules/forecast/buffer/ui.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md)
  - [`docs/plans/2026-11-03-forecast-buffer.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-03-forecast-buffer.md)
  - [`docs/plans/2026-11-04-forecast-buffer-apply.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-04-forecast-buffer-apply.md)
  - [`docs/reviews/2026-11-03-forecast-buffer-fe-security.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-03-forecast-buffer-fe-security.md)
  - [`docs/reviews/2026-11-04-forecast-buffer-apply-fe-security.md`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-04-forecast-buffer-apply-fe-security.md)
- Domain & Apply Specifics:
  - Buffer read path & double-apply check: frontend membaca `final_forecast`, `buffer_quantity`, dan `buffer_percentage` langsung dari respons DTO backend tanpa menghitung ulang perkalian atau penambahan buffer. Popover menghitung nilai base breakdown `finalFc - bufferQty` hanya untuk display teks tanpa mengirim data kembali ke server.
  - FG Forecast active check: [`index.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/index.tsx#L219) menyembunyikan `<BufferChip />` saat `fgForecastActive` bernilai `true`. Month cell marker `B +{pct}%` dan tooltip breakdown hanya dirender saat `buffer_quantity > 0`.
  - Snapshot & Finalized periods: frontend menampilkan data bulanan sesuai payload DTO tanpa manipulasi status lokal.
  - Sorting & Filter: sorting `need_produce` didelegasikan penuh ke query URL dan backend sorting; frontend tidak melakukan sort in-memory (FU06).
- Integrity Classes:
  - Idempotency (S11, T08, FS10): skenario double submit dicegah via `isPending` / `isSaving` state yang menonaktifkan kontrol submit pada [`BufferFormDialog`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/buffer-form-dialog.tsx#L630-L710) dan [`BufferPickerDialog`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/buffer-picker-dialog.tsx#L215-L257); `sessionRef` mencegah race resolution dialog; request DTO tidak memerlukan `idempotency_key` karena bukan mutasi dokumen stok/kas; duplikasi create dijaga partial unique index dan `name_key` di backend (409).
  - Race conditions (D12–D14, T07): skenario deactive "Tanpa buffer" dengan cache stale dicegah di [`BufferPickerDialog`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/buffer-picker-dialog.tsx#L183-L198) lewat `refetchActive()` sebelum mutasi; jika `freshId !== activeId`, mutasi dibatalkan dan memicu toast peringatan; penanganan 409 memicu refetch ganda active dan choices; skenario toggle switch bersamaan dicegah via `pendingToggleId !== null` yang menonaktifkan seluruh switch di tabel [`BufferSection`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/buffer-section.tsx#L816).
  - N+1 (D09, T09, FD06, FQ07): tidak ada pemanggilan API per baris tabel; query choices dibatasi eksplisit `take: 100` (cap BR6); assertion eksak panggilan `apiFetch` diverifikasi di [`buffer.service.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/rm/buffer.service.test.ts#L15-L60).
- Rules & Design System:
  - FA01–FA09, FT01–FT09, FD01–FD10, FF01–FF08, FU01–FU08, FS01–FS11, FQ01–FQ07.
  - DS-C01–C07 (token semantik: `bg-info/10`, `border-info/25`, `text-info`, `text-primary`, `bg-muted`, `border-border`), DS-T01–T03 (Poppins, `tabular-nums` untuk perbandingan angka), DS-N01–N05 (primitif shadcn/ui tanpa elemen interaktif native mentah).
- OWASP Coverage (owasp.md):
  - Idempotency: n/a: skema request `RequestRmForecastBufferSchema` tidak memerlukan `idempotency_key`; pencegahan double submit form via `isPending` dan unique constraint DB (409).
  - Race conditions: not found: diperiksa pada `BufferPickerDialog` (pencegahan deactive stale activeId dan refetch 409) serta `BufferSection` (`pendingToggleId !== null` untuk penguncian switch).
  - N+1: not found: diperiksa pada `buffer.service.ts` dan `buffer.queries.ts`; tidak ada fetch per row; query choices dibatasi `take: 100`.
  - A01 Access control / API1 / API5 / API7: not found: diperiksa tiga lapis otorisasi UI (route guard `forecast:read`, sidebar guard `forecast:read`, `<Can perm={PERMISSIONS.forecastRm.buffer}>` untuk mutasi), badge fallback read-only pada `BufferChip`, dan registrasi scope `forecast-rm-buffer`. Isolasi tenant: n/a (S09).
  - A02 Misconfiguration / API8: n/a: tidak ada perubahan env, CORS, atau security header.
  - A03 Supply chain: n/a: tidak ada penambahan dependensi pihak ketiga.
  - A04 Cryptography: n/a: tidak ada manipulasi cryptographic primitives; token access/refresh dikelola in-memory dan httpOnly cookie.
  - A05 Injection: not found: tidak ada `dangerouslySetInnerHTML`; nama dan persentase buffer dirender sebagai text node React.
  - A06 Insecure design / API6: not found: validasi persentase (0.01–999.99, maks 2 desimal) dan nama (1–100 karakter) di `buffer-form.schema.ts` sinkron dengan kontrak shared.
  - A07 Authentication / API2: n/a: tidak ada perubahan pada alur autentikasi.
  - A08 Data integrity: not found: tidak ada computed client authority field yang dikirim ke backend; data input diformat secara typed melalui `toBufferRequest`.
  - A09 Logging and alerting: n/a: tidak ada client-side logging (`console.*`); notifikasi menggunakan Jotai atoms.
  - A10 Exceptional conditions: not found: error 400/422 dipetakan via `handleApiFormError`, 409 detail dipetakan ke field atau root toast melalui `isConflictDetailsBody`.
  - API3 Object properties: not found: payload mutasi dibatasi ketat hanya pada field `{ name, percentage, is_active }`.
  - API4 Resource consumption: not found: query `choices` dibatasi `take: 100`; pagination tabel buffer default `take: 20`.
  - API9 Inventory: not found: scope permissions terdaftar di `permission-scopes.ts` dan navigasi di `settings-sidebar.tsx`.
  - API10 Third-party APIs: n/a: tidak ada integrasi third-party API.

Limitations:
- Review dijalankan secara statis menggunakan file-view tools tanpa eksekusi command shell sesuai aturan no-shell.
- Verifikasi visual browser langsung dan Playwright E2E tidak dijalankan dalam review ini karena membutuhkan persetujuan user dan server aktif (merujuk pada bukti ledger plan commit e98a6003: web logic 2121 pass, web ui 1344 pass, gates, build, check:security, dan strict parity semuanya exit 0).


## Dispositions

No findings.
