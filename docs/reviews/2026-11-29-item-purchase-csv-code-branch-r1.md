# CODE review branch r1 — item purchase csv (S2B)

Reviewed SHA: cd5436573 (diff ac21ce24f..cd5436573 -- apps packages) · Reviewer: codex-cli 0.172.0, gpt-6-luna, effort medium, `-s read-only` · Date: 2026-11-29

The first whole-diff attempt answered BLOCKED: the reviewer could not finish the 5,511-line diff (no missing evidence). The round ran again in four parallel slices of the same SHA (L333): api code, api tests, contract, web.

## Slice api

```text
Verdict: APPROVED

Summary: [Certain] Tidak ditemukan temuan high atau medium pada kode produksi slice API. Status ini terbatas pada diff API yang diberikan; tes dan gate tidak dijalankan sesuai instruksi.

Findings:
- Tidak ada temuan.

Coverage:
- Idempotency: not found — ditinjau pada execute berulang, status Redis `SET NX`, ID job deterministik, dan upsert supplier berulang.
- Race conditions: not found — ditinjau urutan lock supplier → item, lock supplier saat Trash, pemeriksaan ulang aturan pada worker, dan pemetaan trigger deferred.
- N+1: not found — preview memakai query batch untuk item dan supplier; worker memakai statement batch; ekspor memakai include dan batch ID terpilih.
- A01 Access control / API1 / API5 / API7: not found — permission dan kepemilikan cache ditinjau; akses fragrance dicek pada preview dan worker. Tidak ada URL dari pengguna. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, CORS, atau security headers.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan token atau penyimpanan kredensial.
- A05 Injection: not found — SQL memakai tagged template; output CSV menangani karakter formula dan LF; input teks supplier memakai marker reversibel.
- A06 Insecure design / API6: not found — aturan pembelian diperiksa server-side; invariant supplier dilindungi trigger; execute berulang ditangani.
- A07 Authentication / API2: not found — tidak ada perubahan alur autentikasi.
- A08 Data integrity: not found — transaksi batch mencakup perubahan item dan supplier; update menaikkan versi; handler execute mencatat aktivitas.
- A09 Logging and alerting: not found — tidak tampak data sensitif baru pada log. Aturan alerting: n/a, tidak ada aturan repositori.
- A10 Exceptional conditions: not found — error bisnis memakai pesan tetap; kegagalan trigger deferred dipetakan melalui helper bersama.
- API3 Object properties: not found — supplier diekspor hanya jika dapat dibaca; respons memakai DTO.
- API4 Resource consumption: not found — impor membatasi ukuran dan jumlah baris; ekspor membatasi jumlah data; tidak tampak query per baris.
- API9 Inventory: not found — tidak ada perubahan route publik atau inventaris route.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga yang berubah.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. File tes berada pada slice terpisah; saya meninjau rujukan tes dalam dokumentasi dan bukti security yang tersedia. `team:whoami` gagal karena `origin/staging` tidak terjangkau; seluruh tindakan tetap read-only.```

## Slice apitest

```text
Verdict: REVISE  
Summary: **[Certain]** Tes covers preview batching, worker statement counts, import replay, and the documented lock races. Export coverage checks purchase data and round trips, but does not verify that queries stay batched as row count grows.

Findings:
- id: F1
  severity: medium
  rule: D09, T09
  path: apps/api/src/test/item/purchase/item-purchase-report.test.ts:279
  evidence: AC19–AC24 exercise exports, including a five-item round trip, but no export test compares query counts or batch shape for small and larger result sets. The testing policy requires an N+1 check for list and detail queries; the review request also names export as an N+1 scenario.
  fix: Add an export test that compares query count or batch shape for one and many items, including supplier data.

Coverage:  
### Coverage (owasp.md)
- Idempotency: found: `import.routes.test.ts` checks repeat and parallel execute behavior, including mode conflicts and one effect.
- Race conditions: found: `import.purchase-worker.test.ts` holds item and supplier locks; migration tests check the deferred preferred-row constraint.
- N+1: found: preview and worker query counts are tested; export batching is not tested (F1).
- A01 Access control / API1 / API5 / API7: found: import and report routes test 401/403 and owner scope; SSRF is n/a because this slice adds no outbound call; tenant scope is n/a under S09.
- A02 Misconfiguration / API8: not found: changed tests cover import size limits; no configuration or route inventory change is in this slice.
- A03 Supply chain: n/a: this slice adds no dependency.
- A04 Cryptography: n/a: this slice changes no secret handling or cryptographic behavior.
- A05 Injection: found: export tests cover formula markers and LF escaping; migration SQL tests check expected migration structure.
- A06 Insecure design / API6: found: tests cover purchase constraints, fragrance access, and supplier Trash races.
- A07 Authentication / API2: found: route tests cover missing and insufficient credentials; account login and refresh are out of scope.
- A08 Data integrity: found: tests cover activity logs, repeated execute, preferred-row constraints, and round trips.
- A09 Logging and alerting: found: import and report tests check activity logging; alerting is outside this slice.
- A10 Exceptional conditions: found: tests cover validation, unknown and trashed suppliers, stale versions, and import mode conflicts.
- API3 Object properties: found: tests check fixed supplier error messages and hidden supplier export fields.
- API4 Resource consumption: found: import upload and row-count caps are tested; export N+1 coverage is missing (F1).
- API9 Inventory: not found: this slice adds no route or integration endpoint.
- API10 Third-party APIs: n/a: this slice adds no third-party API call.

Limitations: I did not run tests or gates, as instructed. I reviewed the module docs and plan rows, plus the import preview, worker, route, migration, and report tests relevant to the requested scenarios. The review was limited to the apitest slice; frontend behavior and production implementation were outside this slice.```

## Slice contract

```text
Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice kontrak dan migrasi yang ditinjau. Skema shared, migrasi, dan tes migrasi selaras dengan BR9 serta aturan D01, D13, H01, H06, dan H07.

Findings:
- none

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, dokumen modul dan plan, seluruh bagian diff slice kontrak, semua file slice yang berubah, serta tes migrasi. Memeriksa D01, D13, H01, H06, H07, checklist database, code review, security review, auth, frontend, dan kebijakan tes. Meninjau review track serta skenario integritas yang dicatat di bukti dan dokumen.

### Coverage (owasp.md)
- Idempotency: not found — bukti backend mencatat execute ulang tidak memulai job kedua; contract slice tidak menambah endpoint POST.
- Race conditions: not found — memeriksa trigger deferred dan tesnya; bukti backend mencatat lock order, race side panel/import, dan supplier Trash.
- N+1: not found — dokumen dan bukti backend mencatat query preview, worker, dan ekspor yang dibatch; tidak ada pola per-row pada contract slice.
- A01 Access control / API1 / API5 / API7: n/a — contract slice tidak mengubah route atau izin. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan autentikasi atau kriptografi.
- A05 Injection: not found — memeriksa marker teks CSV reversible pada kontrak; bukti backend mencatat escaping ekspor. Tidak ada SQL dinamis dari input.
- A06 Insecure design / API6: not found — invariant supplier didukung partial unique index dan trigger; tes menguji pelanggaran serta perpindahan preferred.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: not found — migrasi memilih baris tertua tanpa preferred, mempertahankan baris lain, dan trigger menegakkan invariant saat commit.
- A09 Logging and alerting: n/a — slice tidak mengubah logging; aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — trigger memakai SQLSTATE 23514 dan prefix constraint; tes memeriksa pemetaan pesan constraint.
- API3 Object properties: not found — field baru bersifat opsional untuk kompatibilitas parser lama; tes memeriksa field preview dan supplier.
- API4 Resource consumption: not found — batas kolom dan validasi nilai impor diperiksa; tidak ada endpoint atau beban query baru pada slice.
- API9 Inventory: n/a — tidak ada route baru.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau. Review ini terbatas pada slice yang ditentukan; perubahan implementasi track lain dinilai melalui dokumen review dan bukti yang tersedia.```

## Slice web

```text
Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice web di commit `cd5436573`. Kolom supplier, pesan validasi “Pilih satu supplier utama”, label laporan, dan perubahan boolean pada cetak cocok dengan kontrak serta dokumentasi yang diperiksa.

Findings:
- Tidak ada.

Coverage: [Certain] Saya membaca diff slice dalam bagian maksimal 150 baris, instruksi repo, dokumen modul yang relevan, baris plan FE, katalog aturan frontend, DESIGN.md, kebijakan pengujian, checklist code review, security review, dan frontend-auth. Saya memeriksa perubahan supplier, pratinjau impor, kolom laporan, cetak, dan tesnya. Kontrak shared mengandung `supplier_code`, kunci laporan baru, serta pesan validasi yang sesuai.

### Coverage (owasp.md)
- Idempotency: n/a untuk perubahan web; skenario pengulangan execute impor berada di luar slice.
- Race conditions: tidak ada jalur API baru di slice; urutan lock, deferred trigger, impor bersamaan dengan panel samping, dan Trash supplier perlu verifikasi backend.
- N+1: tidak ditemukan panggilan API per baris di web; jumlah query preview, worker, dan export berada di luar slice.
- A01 Access control / API1 / API5 / API7: tidak ada route, izin, scope, URL, atau redirect baru.
- A02 Misconfiguration / API8: tidak ada perubahan konfigurasi atau header.
- A03 Supply chain: tidak ada perubahan dependensi.
- A04 Cryptography: tidak ada perubahan token atau kriptografi.
- A05 Injection: nilai cetak tetap melalui renderer HTML; kode supplier dan pesan pratinjau dirender sebagai teks.
- A06 Insecure design / API6: tidak ada alur sensitif atau kewenangan baru di sisi web.
- A07 Authentication / API2: tidak ada perubahan autentikasi.
- A08 Data integrity: form menerapkan aturan supplier utama; shared contract juga menolak daftar supplier tanpa satu pilihan utama.
- A09 Logging and alerting: tidak ada perubahan logging atau alert.
- A10 Exceptional conditions: pesan error dirender sebagai teks; tidak ada stack trace baru.
- API3 Object properties: tidak ada perubahan properti wire oleh web.
- API4 Resource consumption: tidak ada panggilan atau daftar baru.
- API9 Inventory: tidak ada route baru.
- API10 Third-party APIs: tidak ada integrasi pihak ketiga baru.

Limitations: Saya tidak menjalankan tes, gate, atau browser sesuai instruksi. Verifikasi perilaku backend untuk idempotency, race, serta query count tidak termasuk slice web ini. Pemeriksaan git untuk membandingkan head bukti security sebelumnya dengan commit target gagal karena sandbox tidak mengizinkan pembuatan cache sementara; saya meninjau security-relevan pada diff slice yang diberikan.```

## Dispositions

- apitest F1 (medium, D09/T09, no export statement-count test): accepted. Fix dispatch to BE (test only): one and twenty items, ALL and SELECTED, with supplier data.
- Slices api, contract, web: APPROVED, no finding.
