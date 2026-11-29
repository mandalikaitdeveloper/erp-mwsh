# PLAN review r1 — item purchase csv (S2B)

Reviewed SHA: 1d9497982 · Reviewer: codex-cli 0.172.0, gpt-6-luna, effort high, `-s read-only` · Author: claude:opus-5-5 · Date: 2026-11-29

```text
Verdict: REVISE  
Summary: Ada lima temuan medium pada aturan migrasi, round-trip CSV, penguncian supplier, konsistensi kontrak, dan verifikasi visual. Pemetaan AC1–AC28 dan BR1–BR16 ke task verification tercantum, dan urutan frontend menunggu contract lock.

Findings:
- id: F1
  severity: medium
  rule: D01
  path: docs/plans/2026-11-29-item-purchase-csv.md:33
  evidence: T4 meminta migration folder “hand-written” tanpa perubahan `schema.prisma`. D01 dan workflow `backend-database` mensyaratkan migrasi dibuat melalui `prisma migrate dev`.
  fix: Tetapkan cara membuat migrasi SQL kustom yang mengikuti D01, lalu cantumkan perintahnya pada T4.
- id: F2
  severity: medium
  rule: H01
  path: docs/modules/item/purchase-csv/README.md:126
  evidence: AC24 mensyaratkan deskripsi berawalan LF kembali tanpa perubahan. Schema saat ini mendekode marker lalu menjalankan `.trim()` di `import.schema.ts:24`, termasuk pada `DESCRIPTION` di baris 53; itu menghapus LF. T4 tidak menetapkan perubahan semantik tersebut, sedangkan T10 tidak memiliki file contract.
  fix: Tetapkan dan uji perilaku round-trip deskripsi di T4, atau ubah AC24 agar sesuai perilaku trim yang disetujui.
- id: F3
  severity: medium
  rule: D14
  path: docs/plans/2026-11-29-item-purchase-csv.md:61
  evidence: N9 mengandalkan `FOR KEY SHARE` untuk melindungi status supplier. Supplier dapat masuk Trash melalui pembaruan `deleted_at` di `supplier.service.ts:193-195`; pembaruan non-key itu tidak diserialisasi oleh lock tersebut. Worker dapat menautkan supplier yang berubah menjadi Trash setelah resolusi kode.
  fix: Lindungi pemeriksaan status dengan lock yang bersaing dengan perubahan `deleted_at`, baca ulang status setelah lock, dan tambahkan tes race untuk supplier yang masuk Trash.
- id: F4
  severity: medium
  rule: H06
  path: docs/modules/item/purchase-csv/api.md:62
  evidence: API docs mendefinisikan `supplier_code: string | null`, sementara N2 di plan menyebut field preview opsional. Tipe untuk `ResponseItemSupplierSchema` juga tidak menjelaskan apakah field baru wajib atau opsional. Kontrak dan perilaku frontend jadi tidak tegas.
  fix: Nyatakan optionalitas kedua field secara konsisten di module docs, contract task, dan aturan tampilan untuk nilai yang tidak tersedia.
- id: F5
  severity: medium
  rule: feature-plan L331
  path: docs/plans/2026-11-29-item-purchase-csv.md:41
  evidence: T12 mengubah column picker dan tampilan print, tetapi verification hanya mencantumkan tes logic dan UI. Tidak ada pemeriksaan visual untuk tampilan print atau picker.
  fix: Tambahkan verifikasi visual untuk column picker dan print pada T12.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; module docs README.md, ui.md, api.md, data.md, flow.md; plan lengkap; kode yang dirujuk N1–N12; rule catalogs backend dan frontend, `docs/DESIGN.md`, testing policy, workflow §6, serta checklist `feature-plan`. Pemetaan AC/BR dan lokasi test terhadap script package diperiksa.

### Coverage (owasp.md)
- Idempotency: n/a: import item bukan POST stok, uang, atau dokumen; pengulangan execute memakai status Redis `SET NX` yang direncanakan di N8.
- Race conditions: found: lock item dan trigger invariant direncanakan; F3 mencatat race status Trash supplier yang belum tertangani.
- N+1: not found: plan menetapkan query supplier dan item terbatas per preview serta jumlah statement tetap per batch.
- A01 Access control / API1 / API5 / API7: not found: plan mempertahankan permission route dan pemeriksaan owner cache; tidak menambah URL fetch atau scope tenant.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi security, CORS, atau header.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan token, password, secret, atau operasi kriptografi.
- A05 Injection: found: escaping formula dan print direncanakan; F2 menemukan ketidakcocokan round-trip LF.
- A06 Insecure design / API6: found: AB1–AB7 dan aturan server-side dicakup; F3 mencatat race status supplier.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi.
- A08 Data integrity: found: trigger invariant, transaksi, activity log, dan versi item direncanakan; race F3 masih terbuka.
- A09 Logging and alerting: not found: BR14 merencanakan activity log; katalog tidak menetapkan aturan alerting.
- A10 Exceptional conditions: not found: plan memetakan pelanggaran trigger dan error batch ke alur error yang ada.
- API3 Object properties: not found: kontrak membatasi row schema dan field otoritatif tetap dihitung server.
- API4 Resource consumption: not found: batas file, baris, report, batch, dan timeout disebut di dokumen.
- API9 Inventory: n/a: tidak ada endpoint baru; Postman diperbarui untuk endpoint yang berubah.
- API10 Third-party APIs: n/a: perubahan tidak mengonsumsi API pihak ketiga.

Limitations: `team:whoami` tidak dapat memverifikasi posisi karena `origin/staging` tidak terjangkau. Tidak ada tes atau gate yang dijalankan, sesuai instruksi.```

## Dispositions (fix commit 5f0c04ea6)

- F1 (D01): accepted. T4 now names the D01 path through `orchestrator` O4: `migrate dev --create-only --name item_supplier_one_preferred` by the main session; the hand-made folder only when the non-interactive session refuses it (L072).
- F2 (H01): accepted. The import trims every text cell (`import.schema.ts:24`) and the form trims too, so no writer stores a leading LF. AC24 now expects the trimmed value; BR12 is unchanged. Recorded in README → Clarifications.
- F3 (D14): accepted. `FOR KEY SHARE` does not wait for the soft delete `UPDATE … SET deleted_at` (`supplier.service.ts:193-195`). The worker locks suppliers `FOR SHARE` and reads `deleted_at`, `is_fragrance`, `currency` in the locked statement (N9, flow.md); race test in T9. The S2 writer `resolveItemSuppliers` (`item-supplier.shared.ts:225-231`) has the same race; T7 fixes it (N13) with a race test.
- F4 (H06): accepted. Both `supplier_code` fields are optional in the contract (L212); the API always sends them; the web shows "—" for the preview value when absent or null (api.md, N2, N3).
- F5 (L331): accepted. T12 adds a visual check of the column picker and the print window.
