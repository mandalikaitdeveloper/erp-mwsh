# CODE review r2 — track fe — forecast anchor groups

- Reviewed commit: `6dc91f6a593e610ad879af1c3d7f19d8922d77bf`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Builder: agy:gemini-3.8-flash-high

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Review SHA `6dc91f6a593e610ad879af1c3d7f19d8922d77bf` menemukan 3 medium dan 2 low. C2, C4–C12, dan C14 teratasi; C1/C3 masih menyisakan masalah, sedangkan regresi C13 belum diuji secara tepat.

Findings:
- id: C15
  severity: medium
  rule: FU01, DS-N01, DS-N02
  path: apps/web/src/features/forecast/settings/components/anchor-group-section.tsx:147
  evidence: Fix popover C11 menambah `<button>` native sebagai trigger. Aturan mewajibkan primitive `Button`; `PopoverTrigger asChild` tidak mengubah pelanggaran tersebut.
  fix: Gunakan `Button` dengan varian dan class yang sesuai. Pertahankan nama aksesibel trigger.

- id: C16
  severity: medium
  rule: FD04, FU04
  path: apps/web/src/features/forecast/settings/components/anchor-group-section.tsx:263
  evidence: `DataTable` tidak menerima `pageLength`, sehingga menawarkan 250/500 baris dari `data-table-pagination.tsx:26`. Pilihan diteruskan ke `setPageSize`, tetapi schema URL dan API membatasi `take <= 100`. Memilih 250/500 menghasilkan search tidak valid dan menggagalkan navigasi daftar.
  fix: Batasi `pageLength` ke nilai yang diterima kontrak, termasuk default 20. Tambahkan regresi pilihan ukuran halaman melalui schema URL sebenarnya.

- id: C13
  severity: medium
  rule: FQ01, FQ02; testing-policy — real state transitions
  path: apps/web/src/test/forecast/settings/components/anchor-group-form-dialog.test.tsx:266
  evidence: Tes langsung menetapkan `hookPending = true`, lalu menekan Batal yang disabled. Kode ronde 1 sudah menonaktifkan Batal, sehingga tes ini tetap lulus sebelum fix. Tes tidak memanggil jalur Escape/X yang dahulu melewati guard dan tidak menggunakan request tertunda.
  fix: Submit memakai promise tertunda, picu Escape serta tombol X, lalu pastikan dialog tetap terbuka. Setelah request selesai, pastikan penutupan hanya terjadi pada sesi asal.

- id: C1
  severity: low
  rule: FD04; ui.md — List loading mode
  path: apps/web/src/features/forecast/settings/use.settings.ts:97
  evidence: Spread `sharedHistorySearchFields.shape` menimpa `take` dari schema anchor. Field history memakai `.default(25)`; `.partial()` tetap mempertahankan default tersebut pada Zod terpasang. Deep link `?section=anchor` akhirnya memakai 25 baris, bukan 20 sesuai ui.md. Tes hook menggunakan search mock tanpa melewati hasil parse schema.
  fix: Hilangkan default history dari field URL bersama, lalu gunakan default per section. Uji hasil parse yang langsung dikonsumsi TableState.

- id: C3
  severity: low
  rule: FT03, FD03
  path: apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx:35
  evidence: Type guard hanya memvalidasi `message`, tetapi mengklaim `path` berupa string atau array. Body 409 `{ details: [{ path: 7, message: "Konflik" }] }` lolos guard, lalu `rawPath.match(...)` pada baris 138 melempar TypeError di dalam catch. Error asli tidak tampil.
  fix: Validasi tipe `path` beserta setiap segmennya. Untuk details tidak valid, tampilkan fallback root; tambahkan regresi malformed details.

Coverage: Seluruh 33 file track dibuka, termasuk 15 file tes dan security evidence; seluruh fix diff 1.919 baris dibaca. Diperiksa: AGENTS.md, CLAUDE.md, product context, README/api/ui/data/flow modul, plan lengkap termasuk T13–T15 dan ownership FE, rule catalog, DESIGN, testing policy, serta checklist code-review/security/auth. Endpoint lookup FE cocok route BE dan izin `forecast:rm:anchor-groups`. CRUD gating, AC10, presisi, invalidasi cache, paginasi, shared schema, effects, keys, a11y, tokens, ukuran komponen, dan explicit any diperiksa.

- Idempotency: n/a — request konfigurasi tidak memiliki `idempotency_key`.
- Race conditions: found — kekurangan regresi C13; guard pending tersedia.
- N+1: not found — service memakai satu request per operasi; exact-call assertions tersedia.
- A01 Access control / API1 / API5 / API7: not found pada FE; guard, controls, sidebar, dan lookup diperiksa. Tenant isolation n/a.
- A02 Misconfiguration / API8: n/a — transport dan konfigurasi tidak berubah.
- A03 Supply chain: n/a — dependency tidak berubah.
- A04 Cryptography: n/a — token dan kriptografi tidak berubah.
- A05 Injection: not found — data dirender melalui React; tidak ada HTML mentah baru.
- A06 Insecure design / API6: not found pada payload FE; nilai hasil perhitungan tidak dikirim sebagai otoritas.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: n/a untuk transaksi DB; invalidasi cache FE diperiksa.
- A09 Logging and alerting: n/a — logging tidak berubah.
- A10 Exceptional conditions: found — C3 dan C16.
- API3 Object properties: not found — DTO shared dan field request diperiksa.
- API4 Resource consumption: found — pilihan `take` melampaui kontrak, C16.
- API9 Inventory: lookup belum tercantum pada api.md; finalisasi dokumentasi milik T16.
- API10 Third-party APIs: n/a — tidak ada integrasi eksternal baru.

Limitations: Review statis; tes, gate, dan browser tidak dijalankan. Hasil verifikasi orchestrator diterima sebagai bukti yang diberikan. Route BE dibaca dari worktree terpisah; integrasi runtime setelah merge belum diverifikasi. `RTK.md` tidak tersedia.
## Dispositions

C15, C16, C13, C1, C3 accepted; fe fix dispatch.

## Fix result (fe, head 1e12712b84699ded3c3ed4244067d15e794bef6d)

C1 `69dd9716`; C16 `62ff53e7`; C3 `27a06423`; C13 `c45fda88`; C15 `1e12712b`. Orchestrator check: web typecheck no new error vs baseline; check:conventions 0.
